// Campaign library: create, list, read, update and delete campaigns.
//
// A campaign groups materials and the drafts made from them. Deleting one
// keeps its materials and drafts (their campaign_id becomes NULL), so no
// content is lost with it.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import type { Db, Queryable } from '../db/client'
import { CampaignRepository, writeAuditLog, type CampaignRecord } from '../db/repositories'
import type { HttpResult } from '../http'
import { canEditContent } from './ingest'

export const CAMPAIGN_STATUSES = ['draft', 'active', 'completed', 'archived'] as const
export const CAMPAIGN_PLATFORMS = ['linkedin', 'x', 'facebook', 'instagram'] as const

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
  }, 'Not a real date')

const fields = {
  title: z.string().trim().min(1, 'Give the campaign a title').max(200),
  description: z.string().trim().max(5000),
  category: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9][a-z0-9 _-]*$/, 'Use letters, numbers, spaces, - or _'),
  objectives: z.array(z.string().trim().min(1).max(300)).max(10),
  targetPlatforms: z.array(z.enum(CAMPAIGN_PLATFORMS)).max(CAMPAIGN_PLATFORMS.length),
  status: z.enum(CAMPAIGN_STATUSES),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
}

const datesInOrder = (v: { startDate?: string | null; endDate?: string | null }) =>
  !v.startDate || !v.endDate || v.endDate >= v.startDate
const DATE_ORDER = { message: 'The end date must be on or after the start date', path: ['endDate'] }

export const CreateCampaignSchema = z
  .object({
    title: fields.title,
    description: fields.description.default(''),
    category: fields.category.default('general'),
    objectives: fields.objectives.default([]),
    targetPlatforms: fields.targetPlatforms.default([]),
    status: fields.status.default('draft'),
    startDate: fields.startDate.default(null),
    endDate: fields.endDate.default(null),
  })
  .strict()
  .refine(datesInOrder, DATE_ORDER)

export const UpdateCampaignSchema = z
  .object({
    title: fields.title,
    description: fields.description,
    category: fields.category,
    objectives: fields.objectives,
    targetPlatforms: fields.targetPlatforms,
    status: fields.status,
    startDate: fields.startDate,
    endDate: fields.endDate,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')

export const ListCampaignsSchema = z.object({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  category: z.string().trim().toLowerCase().max(50).optional(),
  search: z.string().trim().max(100).optional(),
})

export interface CampaignSummary extends CampaignRecord {
  material_count: number
  draft_count: number
  awaiting_approval_count: number
}

const invalid = (error: z.ZodError): HttpResult => ({
  status: 400,
  body: { error: 'Invalid request', issues: error.issues.map((i) => ({ path: i.path, message: i.message })) },
})
const notFound: HttpResult = { status: 404, body: { error: 'Campaign not found' } }
const forbidden: HttpResult = { status: 403, body: { error: 'Your role cannot change campaigns' } }

/** Query strings may repeat a key; only the first value is used. */
export function firstValues(query: Record<string, string | string[] | undefined> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(query ?? {})) {
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined && first !== '') out[key] = first
  }
  return out
}

export function isCampaignId(id: unknown): id is string {
  return typeof id === 'string' && /^cmp_[0-9a-f]{20}$/.test(id)
}

const SUMMARY_COLUMNS = `
  c.*,
  (SELECT count(*)::int FROM materials m WHERE m.workspace_id = c.workspace_id AND m.campaign_id = c.id) AS material_count,
  (SELECT count(*)::int FROM drafts d WHERE d.workspace_id = c.workspace_id AND d.campaign_id = c.id) AS draft_count,
  (SELECT count(*)::int FROM drafts d WHERE d.workspace_id = c.workspace_id AND d.campaign_id = c.id
      AND d.approval_status = 'awaiting_approval') AS awaiting_approval_count`

export async function listCampaigns(db: Queryable, session: SessionContext, query: unknown): Promise<HttpResult> {
  const parsed = ListCampaignsSchema.safeParse(query)
  if (!parsed.success) return invalid(parsed.error)
  const ids = (await new CampaignRepository(db).list(session.workspaceId, parsed.data)).map((c) => c.id)
  const campaigns = ids.length
    ? await db.query<CampaignSummary>(
        `SELECT ${SUMMARY_COLUMNS} FROM campaigns c
          WHERE c.workspace_id = $1 AND c.id = ANY($2::text[])
          ORDER BY c.updated_at DESC`,
        [session.workspaceId, ids],
      )
    : []
  const categories = await db.query<{ category: string }>(
    'SELECT DISTINCT category FROM campaigns WHERE workspace_id = $1 ORDER BY category',
    [session.workspaceId],
  )
  return { status: 200, body: { campaigns, categories: categories.map((c) => c.category) } }
}

export async function getCampaign(db: Queryable, session: SessionContext, id: unknown): Promise<HttpResult> {
  if (!isCampaignId(id)) return notFound
  const campaign = await db.get<CampaignSummary>(
    `SELECT ${SUMMARY_COLUMNS} FROM campaigns c WHERE c.workspace_id = $1 AND c.id = $2`,
    [session.workspaceId, id],
  )
  if (!campaign) return notFound
  const [materials, drafts] = await Promise.all([
    db.query(
      `SELECT id, source_type, title, source_url, status, error_message, created_at
         FROM materials WHERE workspace_id = $1 AND campaign_id = $2
        ORDER BY created_at DESC LIMIT 200`,
      [session.workspaceId, id],
    ),
    db.query(
      `SELECT id, material_id, platform, title, left(body, 280) AS preview, approval_status, generation_status, updated_at
         FROM drafts WHERE workspace_id = $1 AND campaign_id = $2
        ORDER BY updated_at DESC LIMIT 200`,
      [session.workspaceId, id],
    ),
  ])
  return { status: 200, body: { campaign, materials, drafts } }
}

export async function createCampaign(db: Db, session: SessionContext, body: unknown): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  const parsed = CreateCampaignSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  const input = parsed.data
  const campaign = await db.transaction(async (tx) => {
    const created = await new CampaignRepository(tx).create({
      workspaceId: session.workspaceId,
      ownerUserId: session.userId,
      ...input,
      targetPlatforms: [...new Set(input.targetPlatforms)],
    })
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'campaign.created',
      resourceType: 'campaign',
      resourceId: created.id,
      details: { title: created.title, status: created.status },
    })
    return created
  })
  return { status: 201, body: { campaign } }
}

export async function updateCampaign(
  db: Db,
  session: SessionContext,
  id: unknown,
  body: unknown,
): Promise<HttpResult> {
  if (!canEditContent(session.role)) return forbidden
  if (!isCampaignId(id)) return notFound
  const parsed = UpdateCampaignSchema.safeParse(body)
  if (!parsed.success) return invalid(parsed.error)
  const patch = parsed.data

  return db.transaction(async (tx) => {
    const repo = new CampaignRepository(tx)
    // Lock the row so a concurrent update cannot slip between the check and the write.
    const current = await tx.get<CampaignRecord>(
      'SELECT * FROM campaigns WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [session.workspaceId, id],
    )
    if (!current) return notFound
    // Check the order against the stored date when only one side changes.
    const merged = {
      startDate: patch.startDate !== undefined ? patch.startDate : current.start_date,
      endDate: patch.endDate !== undefined ? patch.endDate : current.end_date,
    }
    if (!datesInOrder(merged)) {
      return { status: 400, body: { error: 'Invalid request', issues: [{ path: DATE_ORDER.path, message: DATE_ORDER.message }] } }
    }

    const campaign = await repo.update(session.workspaceId, id, {
      ...patch,
      targetPlatforms: patch.targetPlatforms && [...new Set(patch.targetPlatforms)],
    })
    if (!campaign) return notFound
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: patch.status && patch.status !== current.status ? `campaign.status.${patch.status}` : 'campaign.updated',
      resourceType: 'campaign',
      resourceId: id,
      details: { fields: Object.keys(patch) },
    })
    return { status: 200, body: { campaign } }
  })
}

/** Only owners and admins delete; editors archive instead. */
export async function deleteCampaign(db: Db, session: SessionContext, id: unknown): Promise<HttpResult> {
  if (session.role !== 'owner' && session.role !== 'admin') {
    return { status: 403, body: { error: 'Only the workspace owner or an admin can delete campaigns. Archive it instead.' } }
  }
  if (!isCampaignId(id)) return notFound
  return db.transaction(async (tx) => {
    const campaign = await tx.get<{ title: string }>(
      'DELETE FROM campaigns WHERE workspace_id = $1 AND id = $2 RETURNING title',
      [session.workspaceId, id],
    )
    if (!campaign) return notFound
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: 'campaign.deleted',
      resourceType: 'campaign',
      resourceId: id,
      details: { title: campaign.title },
    })
    return { status: 200, body: { deleted: true } }
  })
}
