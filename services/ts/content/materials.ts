// Source library: list materials, move them between campaigns, and retry a
// failed import or generation.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import { TOPICS, PlatformSchema, generateTopic, type GenerateJob, type GenerationPlatform, type MaterialJob } from '../contracts'
import type { Db, Queryable, SqlParam } from '../db/client'
import { recordWorkflowRun, writeAuditLog } from '../db/repositories'
import type { HttpResult } from '../http'
import { FLOW_NAME, canEditContent } from './ingest'

export const PAGE_SIZE = 25
const SOURCE_TYPES = ['url', 'text', 'pdf', 'youtube', 'image', 'video'] as const
const STATUSES = ['pending', 'processing', 'ready', 'failed'] as const
/** Source types the import worker handles; pasted text needs no import. */
const IMPORTABLE = new Set(['url', 'pdf', 'youtube'])

const campaignRef = z.string().regex(/^cmp_[0-9a-f]{20}$/, 'Unknown campaign')

export const ListMaterialsSchema = z.object({
  sourceType: z.enum(SOURCE_TYPES).optional(),
  status: z.enum(STATUSES).optional(),
  // A campaign id, or "none" for sources not in any campaign.
  campaign: z.union([z.literal('none'), campaignRef]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})

export const UpdateMaterialSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    campaignId: campaignRef.nullable().optional(),
  })
  .strict()
  .refine((v) => v.title !== undefined || v.campaignId !== undefined, 'Nothing to update')

const isMaterialId = (id: unknown): id is string => typeof id === 'string' && /^mat_[0-9a-f]{20}$/.test(id)
const notFound: HttpResult = { status: 404, body: { error: 'Material not found' } }
const invalid = (error: z.ZodError): HttpResult => ({
  status: 400,
  body: { error: 'Invalid request', issues: error.issues.map((i) => ({ path: i.path, message: i.message })) },
})

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (c) => `\\${c}`)

export async function listMaterials(db: Queryable, session: SessionContext, query: unknown): Promise<HttpResult> {
  const parsed = ListMaterialsSchema.safeParse(query)
  if (!parsed.success) return invalid(parsed.error)
  const f = parsed.data

  const clauses = ['m.workspace_id = $1']
  const params: SqlParam[] = [session.workspaceId]
  const add = (sql: string, value: SqlParam) => {
    params.push(value)
    clauses.push(sql.replace('?', `$${params.length}`))
  }
  if (f.sourceType) add('m.source_type = ?', f.sourceType)
  if (f.status) add('m.status = ?', f.status)
  if (f.campaign === 'none') clauses.push('m.campaign_id IS NULL')
  else if (f.campaign) add('m.campaign_id = ?', f.campaign)
  if (f.search) {
    params.push(`%${escapeLike(f.search)}%`)
    const p = `$${params.length}`
    clauses.push(`(m.title ILIKE ${p} OR m.source_url ILIKE ${p} OR coalesce(m.extracted_text, m.raw_text, '') ILIKE ${p})`)
  }
  const where = clauses.join(' AND ')

  const [total, materials] = await Promise.all([
    db.get<{ n: number }>(`SELECT count(*)::int AS n FROM materials m WHERE ${where}`, params),
    db.query(
      `SELECT m.id, m.source_type, m.title, m.source_url, m.status, m.error_message, m.campaign_id,
              c.title AS campaign_title, m.created_at, m.updated_at,
              (SELECT count(*)::int FROM drafts d WHERE d.workspace_id = m.workspace_id AND d.material_id = m.id) AS draft_count,
              (SELECT count(*)::int FROM drafts d WHERE d.workspace_id = m.workspace_id AND d.material_id = m.id
                  AND d.approval_status = 'awaiting_approval' AND d.generation_status = 'generated') AS awaiting_approval_count
         FROM materials m
         LEFT JOIN campaigns c ON c.workspace_id = m.workspace_id AND c.id = m.campaign_id
        WHERE ${where}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ${PAGE_SIZE} OFFSET ${(f.page - 1) * PAGE_SIZE}`,
      params,
    ),
  ])
  return { status: 200, body: { materials, total: total?.n ?? 0, page: f.page, pageSize: PAGE_SIZE } }
}

/** Renames a material or moves it (and the drafts made from it) to another campaign. */
export async function updateMaterial(db: Db, session: SessionContext, id: unknown, body: unknown): Promise<HttpResult> {
  if (!canEditContent(session.role)) return { status: 403, body: { error: 'Your role cannot change content' } }
  if (!isMaterialId(id)) return notFound
  const parsed = UpdateMaterialSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  const patch = parsed.data

  return db.transaction(async (tx) => {
    const current = await tx.get<{ campaign_id: string | null }>(
      'SELECT campaign_id FROM materials WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [session.workspaceId, id],
    )
    if (!current) return notFound
    if (patch.campaignId) {
      const campaign = await tx.get('SELECT id FROM campaigns WHERE workspace_id = $1 AND id = $2', [session.workspaceId, patch.campaignId])
      if (!campaign) return { status: 404, body: { error: 'Campaign not found' } }
    }

    const material = await tx.get(
      `UPDATE materials
          SET title = coalesce($3, title),
              campaign_id = CASE WHEN $4::boolean THEN $5 ELSE campaign_id END,
              updated_at = now()
        WHERE workspace_id = $1 AND id = $2
        RETURNING id, title, campaign_id, updated_at`,
      [session.workspaceId, id, patch.title ?? null, patch.campaignId !== undefined, patch.campaignId ?? null],
    )
    if (patch.campaignId !== undefined && patch.campaignId !== current.campaign_id) {
      // Drafts are filed under their material's campaign.
      await tx.execute('UPDATE drafts SET campaign_id = $3, updated_at = now() WHERE workspace_id = $1 AND material_id = $2', [
        session.workspaceId,
        id,
        patch.campaignId,
      ])
    }
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'material.updated',
      resourceType: 'material',
      resourceId: id,
      details: {
        fields: Object.keys(patch),
        ...(patch.campaignId !== undefined ? { fromCampaign: current.campaign_id, toCampaign: patch.campaignId } : {}),
      },
    })
    return { status: 200, body: { material } }
  })
}

export interface RetryDeps {
  enqueue: (event: { topic: string; data: MaterialJob | GenerateJob }) => Promise<void>
  traceId: string
}

/**
 * Retries what failed for a material: its import, or the drafts that failed
 * or never arrived. The workers reclaim failed rows, so nothing is duplicated.
 */
export async function retryMaterial(db: Db, session: SessionContext, id: unknown, deps: RetryDeps): Promise<HttpResult> {
  if (!canEditContent(session.role)) return { status: 403, body: { error: 'Your role cannot change content' } }
  if (!isMaterialId(id)) return notFound

  const material = await db.get<{ source_type: string; status: string; requested: unknown }>(
    `SELECT source_type, status, metadata -> 'requestedPlatforms' AS requested
       FROM materials WHERE workspace_id = $1 AND id = $2`,
    [session.workspaceId, id],
  )
  if (!material) return notFound
  const requested = z.array(PlatformSchema).safeParse(material.requested)
  const platforms: GenerationPlatform[] = requested.success && requested.data.length ? [...new Set(requested.data)] : ['linkedin', 'x']
  const base = { workspaceId: session.workspaceId, userId: session.userId, materialId: id }

  if (material.status === 'failed') {
    if (!IMPORTABLE.has(material.source_type)) return { status: 409, body: { error: 'This source cannot be imported again.' } }
    await audit(db, session, id, 'import', platforms, deps.traceId)
    await deps.enqueue({ topic: TOPICS.materialIngest, data: { ...base, platforms } })
    return { status: 202, body: { retried: 'import', platforms } }
  }
  if (material.status !== 'ready') {
    return { status: 409, body: { error: 'This source is still being imported.' } }
  }

  const drafts = await db.query<{ platform: string; generation_status: string }>(
    'SELECT platform, generation_status FROM drafts WHERE workspace_id = $1 AND material_id = $2',
    [session.workspaceId, id],
  )
  const retry = platforms.filter((p) => {
    const d = drafts.find((x) => x.platform === p)
    return !d || d.generation_status === 'failed'
  })
  if (!retry.length) return { status: 409, body: { error: 'Nothing to retry: every draft was generated or is being written.' } }

  await audit(db, session, id, 'generation', retry, deps.traceId)
  for (const platform of retry) {
    await deps.enqueue({ topic: generateTopic(platform), data: { ...base, platform } })
  }
  return { status: 202, body: { retried: 'generation', platforms: retry } }
}

async function audit(db: Db, session: SessionContext, id: string, what: 'import' | 'generation', platforms: string[], traceId: string) {
  await db.transaction(async (tx) => {
    await recordWorkflowRun(tx, {
      workspaceId: session.workspaceId,
      traceId,
      flowName: FLOW_NAME,
      stepName: 'MaterialRetry',
      resourceType: 'material',
      resourceId: id,
      status: 'queued',
      progressPct: 0,
      message: what === 'import' ? 'Import queued again' : `Generation queued again for ${platforms.join(', ')}`,
    })
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: `material.retry.${what}`,
      resourceType: 'material',
      resourceId: id,
      details: { platforms },
    })
  })
}
