// Starts the content-generation flow: records the material, then queues it.
//
// The material row is the system of record. The queue message only carries
// IDs, so if a message is lost the material still shows where it stopped.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import { TOPICS, PlatformSchema, generateTopic, type GenerateJob, type MaterialJob } from '../contracts'
import type { Db } from '../db/client'
import { MaterialRepository, MediaAssetRepository, recordWorkflowRun, writeAuditLog } from '../db/repositories'
import type { HttpResult } from '../http'
import {
  UploadRejectedError,
  buildStorageKey,
  sha256Hex,
  validateUpload,
  type MediaStorageProvider,
} from '../storage/provider'

export const FLOW_NAME = 'content-generation'
export const MAX_TEXT_LENGTH = 100_000
export const MIN_TEXT_LENGTH = 50

const httpUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
    } catch {
      return false
    }
  }, 'Enter a full http(s) address')

const common = {
  campaignId: z.string().min(1).max(64).optional(),
  platforms: z.array(PlatformSchema).min(1).max(2).default(['linkedin', 'x']),
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'])
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

/**
 * The 11-character video id from any common YouTube link (watch, youtu.be,
 * shorts, live, embed), or null for anything else, including playlists and
 * channels.
 */
export function parseYouTubeVideoId(value: string): string | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase()
  let id: string | null | undefined
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1]
  } else if (YOUTUBE_HOSTS.has(host)) {
    const [, first, second] = url.pathname.split('/')
    if (first === 'watch') id = url.searchParams.get('v')
    else if (first === 'shorts' || first === 'live' || first === 'embed' || first === 'v') id = second
  }
  return id && VIDEO_ID.test(id) ? id : null
}

export const youTubeWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`

// Base64 of the largest PDF we could accept (the size limit itself is checked
// on the decoded bytes, against MAX_PDF_UPLOAD_MB).
const MAX_BASE64_LENGTH = Math.ceil((200 * 1024 * 1024) / 3) * 4

export const GenerateRequestSchema = z.discriminatedUnion('sourceType', [
  z.object({ sourceType: z.literal('url'), url: httpUrl, ...common }),
  z.object({
    sourceType: z.literal('text'),
    title: z.string().trim().min(1).max(200),
    text: z.string().trim().min(MIN_TEXT_LENGTH).max(MAX_TEXT_LENGTH),
    ...common,
  }),
  z.object({
    sourceType: z.literal('youtube'),
    url: z.string().trim().max(2048).refine((v) => parseYouTubeVideoId(v) !== null, 'Enter a link to a single YouTube video'),
    ...common,
  }),
  z.object({
    sourceType: z.literal('pdf'),
    title: z.string().trim().max(200).optional(),
    fileName: z.string().trim().min(1).max(255),
    contentBase64: z
      .string()
      .min(1, 'Choose a PDF file')
      .max(MAX_BASE64_LENGTH, 'The file is too large')
      .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'The file data is not valid base64'),
    ...common,
  }),
])

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>

export interface StartDeps {
  enqueue: (event: { topic: string; data: MaterialJob | GenerateJob }) => Promise<void>
  firecrawlConfigured: boolean
  traceId: string
  /** Needed for file sources (PDF). */
  storage?: MediaStorageProvider
  limits?: Parameters<typeof validateUpload>[2]
}

/** A display title from an uploaded file name: no folders, no extension. */
export function titleFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? ''
  return base.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[_]+/g, ' ').trim().slice(0, 200) || 'Untitled PDF'
}

interface StoredFile {
  data: Buffer
  key: string
  bytes: number
  sha256: string
  mimeType: string
  fileName: string
}

export function canEditContent(role: SessionContext['role']): boolean {
  return role !== 'viewer'
}

export async function startGeneration(
  db: Db,
  session: SessionContext,
  body: unknown,
  deps: StartDeps,
): Promise<HttpResult> {
  if (!canEditContent(session.role)) return { status: 403, body: { error: 'Your role cannot create content' } }

  const parsed = GenerateRequestSchema.safeParse(body)
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid request', issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) } }
  }
  const input = parsed.data
  const platforms = [...new Set(input.platforms)]

  if (input.sourceType === 'url' && !deps.firecrawlConfigured) {
    return { status: 503, body: { error: 'URL import is not configured. Set FIRECRAWL_API_KEY, or paste the text instead.' } }
  }

  // Validate and store an uploaded file before touching the database, so a bad
  // file never leaves a material behind.
  let file: StoredFile | null = null
  if (input.sourceType === 'pdf') {
    if (!deps.storage) return { status: 503, body: { error: 'File uploads are not configured on the server.' } }
    const data = Buffer.from(input.contentBase64, 'base64')
    let detected
    try {
      detected = validateUpload(data, 'pdf', deps.limits)
    } catch (err) {
      if (err instanceof UploadRejectedError) {
        return { status: err.code === 'too_large' ? 413 : 400, body: { error: err.message, issues: [{ path: ['file'], message: err.message }] } }
      }
      throw err
    }
    const fileName = (input.fileName.split(/[\\/]/).pop() ?? 'upload.pdf').slice(0, 255)
    file = { data, key: buildStorageKey(session.workspaceId, 'originals', detected.extension), bytes: data.length, sha256: sha256Hex(data), mimeType: detected.mimeType, fileName }
  }

  if (input.campaignId) {
    const campaign = await db.get('SELECT id FROM campaigns WHERE workspace_id = $1 AND id = $2', [
      session.workspaceId,
      input.campaignId,
    ])
    if (!campaign) return { status: 404, body: { error: 'Campaign not found' } }
  }

  if (file) {
    await deps.storage!.putObject(file.key, file.data, file.mimeType)
  }

  const needsImport = input.sourceType !== 'text'
  const material = await db.transaction(async (tx) => {
    const repo = new MaterialRepository(tx)
    const base = { workspaceId: session.workspaceId, ownerUserId: session.userId, campaignId: input.campaignId ?? null }
    let created
    if (input.sourceType === 'url') {
      created = await repo.create({ ...base, sourceType: 'url', sourceUrl: input.url, metadata: { requestedPlatforms: platforms } })
    } else if (input.sourceType === 'youtube') {
      const videoId = parseYouTubeVideoId(input.url)!
      created = await repo.create({
        ...base,
        sourceType: 'youtube',
        sourceUrl: youTubeWatchUrl(videoId),
        metadata: { requestedPlatforms: platforms, youtube: { videoId } },
      })
    } else if (input.sourceType === 'text') {
      created = await repo.create({ ...base, sourceType: 'text', title: input.title, rawText: input.text, metadata: { requestedPlatforms: platforms } })
    } else {
      const stored = file!
      created = await repo.create({
        ...base,
        sourceType: 'pdf',
        title: input.title || titleFromFileName(stored.fileName),
        metadata: { requestedPlatforms: platforms },
      })
      // The original file is kept as an immutable media asset of the material.
      const asset = await new MediaAssetRepository(tx).create({
        ...base,
        materialId: created.id,
        kind: 'document',
        isOriginal: true,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        byteSize: stored.bytes,
        storageProvider: deps.storage!.providerName,
        storageKey: stored.key,
        sha256: stored.sha256,
      })
      await tx.execute(
        `UPDATE materials SET metadata = metadata || $3::jsonb WHERE workspace_id = $1 AND id = $2`,
        [session.workspaceId, created.id, JSON.stringify({ file: { mediaAssetId: asset.id, storageKey: stored.key, fileName: stored.fileName, bytes: stored.bytes } })],
      )
    }

    // Pasted text needs no extraction step: it is ready as soon as it is saved.
    if (input.sourceType === 'text') {
      await tx.execute(
        `UPDATE materials SET extracted_text = raw_text, status = 'ready', updated_at = now()
         WHERE workspace_id = $1 AND id = $2`,
        [session.workspaceId, created.id],
      )
    }

    await recordWorkflowRun(tx, {
      workspaceId: session.workspaceId,
      traceId: deps.traceId,
      flowName: FLOW_NAME,
      stepName: 'ContentGenerate',
      resourceType: 'material',
      resourceId: created.id,
      status: 'queued',
      progressPct: 0,
      message: needsImport ? 'Queued for import' : 'Queued for generation',
    })
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'content.generate.requested',
      resourceType: 'material',
      resourceId: created.id,
      details: { sourceType: input.sourceType, platforms, campaignId: input.campaignId ?? null },
    })
    return created
  }).catch(async (err) => {
    // Do not leave an orphaned upload behind when the database write fails.
    if (file) await deps.storage!.deleteObject(file.key).catch(() => {})
    throw err
  })

  const base = { workspaceId: session.workspaceId, userId: session.userId, materialId: material.id }
  try {
    if (needsImport) {
      await deps.enqueue({ topic: TOPICS.materialIngest, data: { ...base, platforms } })
    } else {
      for (const platform of platforms) {
        await deps.enqueue({ topic: generateTopic(platform), data: { ...base, platform } })
      }
    }
  } catch (err) {
    await db.execute(
      `UPDATE materials SET status = 'failed', error_message = $3, updated_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [session.workspaceId, material.id, 'Could not queue processing. Please try again.'],
    )
    throw err
  }

  return { status: 202, body: { materialId: material.id, status: needsImport ? 'pending' : 'ready' } }
}
