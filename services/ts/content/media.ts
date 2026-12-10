// Media library: image uploads, alt text, campaign filing, ordering,
// archiving and deletion. Originals are never modified; edits (crops,
// exports) will be stored as derivative assets in the visual studio phase.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import type { Db, Queryable, SqlParam } from '../db/client'
import { MediaAssetRepository, writeAuditLog, type MediaAssetRecord } from '../db/repositories'
import type { HttpResult } from '../http'
import { MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE, imageSize } from '../storage/image-size'
import {
  UploadRejectedError,
  buildStorageKey,
  sha256Hex,
  validateUpload,
  type MediaStorageProvider,
} from '../storage/provider'
import { canEditContent } from './ingest'

const campaignRef = z.string().regex(/^cmp_[0-9a-f]{20}$/, 'Unknown campaign')
const MAX_BASE64_LENGTH = Math.ceil((200 * 1024 * 1024) / 3) * 4
export const MAX_ALT_TEXT = 1_000
/** Above this, the API returns a URL or refuses instead of base64 (local storage only serves through the API). */
const MAX_INLINE_BYTES = 30 * 1024 * 1024

export const UploadImageSchema = z
  .object({
    fileName: z.string().trim().min(1).max(255),
    contentBase64: z
      .string()
      .min(1, 'Choose an image')
      .max(MAX_BASE64_LENGTH, 'The file is too large')
      .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'The file data is not valid base64'),
    altText: z.string().trim().max(MAX_ALT_TEXT).optional(),
    campaignId: campaignRef.optional(),
  })
  .strict()

export const ListMediaSchema = z.object({
  campaign: z.union([z.literal('none'), campaignRef]).optional(),
  status: z.enum(['active', 'archived']).default('active'),
  search: z.string().trim().max(100).optional(),
})

export const UpdateMediaSchema = z
  .object({
    altText: z.string().trim().max(MAX_ALT_TEXT).optional(),
    campaignId: campaignRef.nullable().optional(),
    status: z.enum(['active', 'archived']).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')

export const ReorderMediaSchema = z
  .object({ ids: z.array(z.string().regex(/^med_[0-9a-f]{20}$/)).min(1).max(500) })
  .strict()
  .refine((v) => new Set(v.ids).size === v.ids.length, 'Each image may appear once')

export interface MediaDeps {
  storage?: MediaStorageProvider
  limits?: Parameters<typeof validateUpload>[2]
}

const isMediaId = (id: unknown): id is string => typeof id === 'string' && /^med_[0-9a-f]{20}$/.test(id)
const notFound: HttpResult = { status: 404, body: { error: 'Image not found' } }
const forbidden: HttpResult = { status: 403, body: { error: 'Your role cannot change media' } }
const noStorage: HttpResult = { status: 503, body: { error: 'Media storage is not configured on the server.' } }
const invalid = (error: z.ZodError): HttpResult => ({
  status: 400,
  body: { error: 'Invalid request', issues: error.issues.map((i) => ({ path: i.path, message: i.message })) },
})
const fileIssue = (status: number, message: string): HttpResult => ({
  status,
  body: { error: message, issues: [{ path: ['file'], message }] },
})

/** The fields the studio needs; storage keys stay on the server. */
export function publicAsset(a: MediaAssetRecord) {
  return {
    id: a.id,
    campaign_id: a.campaign_id,
    file_name: a.file_name,
    mime_type: a.mime_type,
    byte_size: a.byte_size,
    width: a.width,
    height: a.height,
    alt_text: a.alt_text,
    is_ai_generated: a.is_ai_generated,
    sort_order: a.sort_order,
    status: a.status,
    created_at: a.created_at,
    updated_at: a.updated_at,
  }
}

const baseName = (fileName: string) => (fileName.split(/[\\/]/).pop() ?? 'image').slice(0, 255) || 'image'

export async function uploadImage(db: Db, session: SessionContext, body: unknown, deps: MediaDeps): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  const parsed = UploadImageSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  if (!deps.storage) return noStorage
  const input = parsed.data

  const data = Buffer.from(input.contentBase64, 'base64')
  let detected
  try {
    detected = validateUpload(data, 'image', deps.limits)
  } catch (err) {
    if (err instanceof UploadRejectedError) return fileIssue(err.code === 'too_large' ? 413 : 400, err.message)
    throw err
  }
  const size = imageSize(data, detected.mimeType)
  if (!size) return fileIssue(400, 'The image could not be read. It may be damaged.')
  if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE || size.width * size.height > MAX_IMAGE_PIXELS) {
    return fileIssue(400, `The image is ${size.width}×${size.height} pixels. The largest supported side is ${MAX_IMAGE_SIDE.toLocaleString('en')} pixels.`)
  }

  if (input.campaignId) {
    const campaign = await db.get('SELECT id FROM campaigns WHERE workspace_id = $1 AND id = $2', [session.workspaceId, input.campaignId])
    if (!campaign) return { status: 404, body: { error: 'Campaign not found' } }
  }

  // The same picture uploaded twice is one asset.
  const sha256 = sha256Hex(data)
  const existing = await db.get<MediaAssetRecord>(
    `SELECT * FROM media_assets
      WHERE workspace_id = $1 AND sha256 = $2 AND kind = 'image' AND is_original AND status <> 'deleted'
      ORDER BY created_at LIMIT 1`,
    [session.workspaceId, sha256],
  )
  if (existing) return { status: 200, body: { asset: publicAsset(existing), duplicate: true } }

  const storage = deps.storage
  const key = buildStorageKey(session.workspaceId, 'originals', detected.extension)
  await storage.putObject(key, data, detected.mimeType)
  try {
    const asset = await db.transaction(async (tx) => {
      // New images go to the end of the library's order.
      const last = await tx.get<{ n: number | null }>(
        "SELECT max(sort_order) AS n FROM media_assets WHERE workspace_id = $1 AND status <> 'deleted'",
        [session.workspaceId],
      )
      const created = await new MediaAssetRepository(tx).create({
        workspaceId: session.workspaceId,
        ownerUserId: session.userId,
        campaignId: input.campaignId ?? null,
        kind: 'image',
        isOriginal: true,
        fileName: baseName(input.fileName),
        mimeType: detected.mimeType,
        byteSize: data.length,
        width: size.width,
        height: size.height,
        storageProvider: storage.providerName,
        storageKey: key,
        sha256,
        altText: input.altText ?? '',
        sortOrder: (last?.n ?? -1) + 1,
      })
      await writeAuditLog(tx, {
        workspaceId: session.workspaceId,
        userId: session.userId,
        action: 'media.uploaded',
        resourceType: 'media_asset',
        resourceId: created.id,
        details: { mimeType: detected.mimeType, bytes: data.length, width: size.width, height: size.height },
      })
      return created
    })
    return { status: 201, body: { asset: publicAsset(asset), duplicate: false } }
  } catch (err) {
    await storage.deleteObject(key).catch(() => {})
    throw err
  }
}

export async function listMedia(db: Queryable, session: SessionContext, query: unknown): Promise<HttpResult> {
  const parsed = ListMediaSchema.safeParse(query)
  if (!parsed.success) return invalid(parsed.error)
  const f = parsed.data
  const clauses = ["workspace_id = $1", "kind = 'image'", 'status = $2']
  const params: SqlParam[] = [session.workspaceId, f.status]
  if (f.campaign === 'none') clauses.push('campaign_id IS NULL')
  else if (f.campaign) {
    params.push(f.campaign)
    clauses.push(`campaign_id = $${params.length}`)
  }
  if (f.search) {
    params.push(`%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    clauses.push(`(file_name ILIKE $${params.length} OR alt_text ILIKE $${params.length})`)
  }
  const rows = await db.query<MediaAssetRecord>(
    `SELECT * FROM media_assets WHERE ${clauses.join(' AND ')} ORDER BY sort_order ASC, created_at ASC LIMIT 500`,
    params,
  )
  return { status: 200, body: { assets: rows.map(publicAsset) } }
}

export async function updateMedia(db: Db, session: SessionContext, id: unknown, body: unknown): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  if (!isMediaId(id)) return notFound
  const parsed = UpdateMediaSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  const patch = parsed.data

  return db.transaction(async (tx) => {
    const current = await tx.get<MediaAssetRecord>(
      "SELECT * FROM media_assets WHERE workspace_id = $1 AND id = $2 AND status <> 'deleted' FOR UPDATE",
      [session.workspaceId, id],
    )
    if (!current) return notFound
    if (patch.campaignId) {
      const campaign = await tx.get('SELECT id FROM campaigns WHERE workspace_id = $1 AND id = $2', [session.workspaceId, patch.campaignId])
      if (!campaign) return { status: 404, body: { error: 'Campaign not found' } }
    }
    const asset = await new MediaAssetRepository(tx).updateMetadata(session.workspaceId, id, patch)
    if (!asset) return notFound
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: patch.status && patch.status !== current.status ? `media.${patch.status === 'archived' ? 'archived' : 'restored'}` : 'media.updated',
      resourceType: 'media_asset',
      resourceId: id,
      details: { fields: Object.keys(patch) },
    })
    return { status: 200, body: { asset: publicAsset(asset) } }
  })
}

/** Sets the library order. Ids from another workspace are not touched. */
export async function reorderMedia(db: Db, session: SessionContext, body: unknown): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  const parsed = ReorderMediaSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  const { ids } = parsed.data
  return db.transaction(async (tx) => {
    const owned = await tx.query<{ id: string }>(
      "SELECT id FROM media_assets WHERE workspace_id = $1 AND id = ANY($2::text[]) AND status <> 'deleted'",
      [session.workspaceId, ids],
    )
    if (owned.length !== ids.length) return notFound
    await new MediaAssetRepository(tx).reorder(session.workspaceId, ids)
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'media.reordered',
      resourceType: 'media_asset',
      details: { count: ids.length },
    })
    return { status: 200, body: { reordered: ids.length } }
  })
}

/**
 * Deletes an image: the row is kept as 'deleted' for the audit trail and the
 * stored file is removed. Images used by a draft cannot be deleted.
 */
export async function deleteMedia(db: Db, session: SessionContext, id: unknown, deps: MediaDeps): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  if (!isMediaId(id)) return notFound
  if (!deps.storage) return noStorage
  const storage = deps.storage

  const key = await db.transaction(async (tx) => {
    const asset = await tx.get<MediaAssetRecord>(
      "SELECT * FROM media_assets WHERE workspace_id = $1 AND id = $2 AND status <> 'deleted' FOR UPDATE",
      [session.workspaceId, id],
    )
    if (!asset) return notFound
    const used = await tx.get<{ n: number }>(
      'SELECT count(*)::int AS n FROM drafts WHERE workspace_id = $1 AND media_asset_ids ? $2',
      [session.workspaceId, id],
    )
    if (used && used.n > 0) return { status: 409, body: { error: 'This image is used by a draft. Remove it from the draft first, or archive it.' } } as HttpResult
    await tx.execute("UPDATE media_assets SET status = 'deleted', updated_at = now() WHERE workspace_id = $1 AND id = $2", [
      session.workspaceId,
      id,
    ])
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'media.deleted',
      resourceType: 'media_asset',
      resourceId: id,
      details: { fileName: asset.file_name, sha256: asset.sha256 },
    })
    return asset.storage_key
  })
  if (typeof key !== 'string') return key
  // After the commit: a failed delete leaves an orphaned file, never a row without its file.
  await storage.deleteObject(key).catch(() => {})
  return { status: 200, body: { deleted: true } }
}

/**
 * How the studio's server gets an image's bytes: a URL it may redirect to
 * (R2/S3), or the bytes inline (local storage). The engine cannot return
 * binary bodies with a content type (ADR-010), so the BFF serves them.
 */
export async function getMediaContent(db: Queryable, session: SessionContext, id: unknown, deps: MediaDeps): Promise<HttpResult> {
  if (!isMediaId(id)) return notFound
  if (!deps.storage) return noStorage
  const asset = await db.get<MediaAssetRecord>(
    "SELECT * FROM media_assets WHERE workspace_id = $1 AND id = $2 AND status <> 'deleted'",
    [session.workspaceId, id],
  )
  if (!asset) return notFound
  const meta = { mimeType: asset.mime_type, fileName: asset.file_name, sha256: asset.sha256 }
  const url = await deps.storage.getAccessibleUrl(asset.storage_key, 900)
  if (url) return { status: 200, body: { ...meta, url } }
  if (asset.byte_size > MAX_INLINE_BYTES) return { status: 413, body: { error: 'This file is too large to preview from local storage.' } }
  const data = await deps.storage.getObject(asset.storage_key)
  return { status: 200, body: { ...meta, contentBase64: data.toString('base64') } }
}
