// Starts the content-generation flow: records the material, then queues it.
//
// The material row is the system of record. The queue message only carries
// IDs, so if a message is lost the material still shows where it stopped.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import { TOPICS, PlatformSchema, generateTopic, type GenerateJob, type MaterialJob } from '../contracts'
import type { Db } from '../db/client'
import { MaterialRepository, recordWorkflowRun, writeAuditLog } from '../db/repositories'
import type { HttpResult } from '../http'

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

export const GenerateRequestSchema = z.discriminatedUnion('sourceType', [
  z.object({ sourceType: z.literal('url'), url: httpUrl, ...common }),
  z.object({
    sourceType: z.literal('text'),
    title: z.string().trim().min(1).max(200),
    text: z.string().trim().min(MIN_TEXT_LENGTH).max(MAX_TEXT_LENGTH),
    ...common,
  }),
])

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>

export interface StartDeps {
  enqueue: (event: { topic: string; data: MaterialJob | GenerateJob }) => Promise<void>
  firecrawlConfigured: boolean
  traceId: string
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

  if (input.campaignId) {
    const campaign = await db.get('SELECT id FROM campaigns WHERE workspace_id = $1 AND id = $2', [
      session.workspaceId,
      input.campaignId,
    ])
    if (!campaign) return { status: 404, body: { error: 'Campaign not found' } }
  }

  const material = await db.transaction(async (tx) => {
    const repo = new MaterialRepository(tx)
    const created =
      input.sourceType === 'url'
        ? await repo.create({
            workspaceId: session.workspaceId,
            ownerUserId: session.userId,
            campaignId: input.campaignId ?? null,
            sourceType: 'url',
            sourceUrl: input.url,
            metadata: { requestedPlatforms: platforms },
          })
        : await repo.create({
            workspaceId: session.workspaceId,
            ownerUserId: session.userId,
            campaignId: input.campaignId ?? null,
            sourceType: 'text',
            title: input.title,
            rawText: input.text,
            metadata: { requestedPlatforms: platforms },
          })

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
      message: input.sourceType === 'url' ? 'Queued for import' : 'Queued for generation',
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
  })

  const base = { workspaceId: session.workspaceId, userId: session.userId, materialId: material.id }
  try {
    if (input.sourceType === 'url') {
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

  return { status: 202, body: { materialId: material.id, status: input.sourceType === 'url' ? 'pending' : 'ready' } }
}
