import { afterAll, describe, expect, it, vi } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { TOPICS } from '../../services/ts/contracts'
import { PAGE_SIZE, listMaterials, retryMaterial, updateMaterial } from '../../services/ts/content/materials'
import { CampaignRepository, MaterialRepository, createId } from '../../services/ts/db/repositories'
import { createOwner, testDb } from './helpers'

const db = testDb()
afterAll(() => db.close())

async function session(role: SessionContext['role'] = 'owner'): Promise<SessionContext> {
  const owner = await createOwner(db)
  return {
    sessionId: 'ses_test',
    userId: owner.userId,
    workspaceId: owner.workspaceId,
    email: owner.email,
    name: 'Test Owner',
    role,
    timezone: 'Asia/Kuala_Lumpur',
  }
}

async function material(
  s: SessionContext,
  opts: { type?: 'url' | 'text' | 'pdf' | 'youtube'; status?: string; title?: string; campaignId?: string | null; text?: string; platforms?: string[] } = {},
) {
  const m = await new MaterialRepository(db).create({
    workspaceId: s.workspaceId,
    ownerUserId: s.userId,
    campaignId: opts.campaignId ?? null,
    sourceType: opts.type ?? 'text',
    title: opts.title ?? 'Notes',
    rawText: opts.text ?? 'x'.repeat(60),
    metadata: { requestedPlatforms: opts.platforms ?? ['linkedin', 'x'] },
  })
  if (opts.status) await db.execute('UPDATE materials SET status = $2 WHERE id = $1', [m.id, opts.status])
  return m.id
}

async function draftFor(s: SessionContext, materialId: string, platform: 'x' | 'linkedin', generation = 'generated', campaignId: string | null = null) {
  await db.execute(
    `INSERT INTO drafts (id, workspace_id, owner_user_id, campaign_id, material_id, platform, generation_status, approval_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'awaiting_approval')`,
    [createId('drf'), s.workspaceId, s.userId, campaignId, materialId, platform, generation],
  )
}

type ListBody = { materials: Array<{ id: string; title: string; campaign_title: string | null; draft_count: number; awaiting_approval_count: number }>; total: number; page: number }

describe('listMaterials', () => {
  it('filters by type, status, campaign and search, with counts and campaign titles', async () => {
    const s = await session()
    const campaign = await new CampaignRepository(db).create({ workspaceId: s.workspaceId, ownerUserId: s.userId, title: 'Launch' })
    const pdf = await material(s, { type: 'pdf', status: 'ready', title: 'Board deck', campaignId: campaign.id })
    const failed = await material(s, { type: 'url', status: 'failed', title: 'Broken link' })
    await material(s, { title: 'Meeting notes', text: 'We discussed the 100% uptime target at length today.' })
    await draftFor(s, pdf, 'linkedin')

    const list = async (q: Record<string, string> = {}) => (await listMaterials(db, s, q)).body as ListBody
    expect((await list()).total).toBe(3)
    expect((await list({ sourceType: 'pdf' })).materials).toMatchObject([
      { id: pdf, campaign_title: 'Launch', draft_count: 1, awaiting_approval_count: 1 },
    ])
    expect((await list({ status: 'failed' })).materials.map((m) => m.id)).toEqual([failed])
    expect((await list({ campaign: campaign.id })).materials.map((m) => m.id)).toEqual([pdf])
    expect((await list({ campaign: 'none' })).total).toBe(2)
    // Search covers the text, and LIKE wildcards are literal.
    expect((await list({ search: '100%' })).materials.map((m) => m.title)).toEqual(['Meeting notes'])
    expect((await list({ search: '_' })).total).toBe(0)
  })

  it('pages results and rejects bad filters', async () => {
    const s = await session()
    for (let i = 0; i < PAGE_SIZE + 2; i++) await material(s, { title: `Note ${i}` })
    const first = (await listMaterials(db, s, {})).body as ListBody
    const second = (await listMaterials(db, s, { page: '2' })).body as ListBody
    expect(first.materials).toHaveLength(PAGE_SIZE)
    expect(second.materials).toHaveLength(2)
    expect(first.total).toBe(PAGE_SIZE + 2)
    expect(new Set([...first.materials, ...second.materials].map((m) => m.id)).size).toBe(PAGE_SIZE + 2)

    for (const q of [{ status: 'done' }, { sourceType: 'doc' }, { campaign: "x' OR 1=1" }, { page: '0' }]) {
      expect((await listMaterials(db, s, q)).status).toBe(400)
    }
  })

  it('only lists the caller’s workspace', async () => {
    const a = await session()
    const b = await session()
    await material(a)
    expect(((await listMaterials(db, b, {})).body as ListBody).total).toBe(0)
  })
})

describe('updateMaterial', () => {
  it('moves a source and its drafts to another campaign, and out again', async () => {
    const s = await session()
    const repo = new CampaignRepository(db)
    const from = await repo.create({ workspaceId: s.workspaceId, ownerUserId: s.userId, title: 'From' })
    const to = await repo.create({ workspaceId: s.workspaceId, ownerUserId: s.userId, title: 'To' })
    const id = await material(s, { campaignId: from.id })
    await draftFor(s, id, 'x', 'generated', from.id)

    const moved = await updateMaterial(db, s, id, { campaignId: to.id })
    expect(moved.status).toBe(200)
    expect(await db.get('SELECT campaign_id FROM drafts WHERE material_id = $1', [id])).toEqual({ campaign_id: to.id })

    expect((await updateMaterial(db, s, id, { campaignId: null, title: 'Renamed' })).status).toBe(200)
    expect(await db.get('SELECT title, campaign_id FROM materials WHERE id = $1', [id])).toEqual({ title: 'Renamed', campaign_id: null })
    expect(await db.get('SELECT campaign_id FROM drafts WHERE material_id = $1', [id])).toEqual({ campaign_id: null })

    const audit = await db.get<{ details: Record<string, unknown> }>(
      "SELECT details FROM audit_logs WHERE resource_id = $1 AND action = 'material.updated' ORDER BY created_at LIMIT 1",
      [id],
    )
    expect(audit?.details).toMatchObject({ fromCampaign: from.id, toCampaign: to.id })
  })

  it('renaming alone keeps the campaign', async () => {
    const s = await session()
    const campaign = await new CampaignRepository(db).create({ workspaceId: s.workspaceId, ownerUserId: s.userId, title: 'Keep' })
    const id = await material(s, { campaignId: campaign.id })
    await updateMaterial(db, s, id, { title: 'New name' })
    expect(await db.get('SELECT campaign_id FROM materials WHERE id = $1', [id])).toEqual({ campaign_id: campaign.id })
  })

  it('refuses another workspace’s campaign, viewers, and empty patches', async () => {
    const s = await session()
    const other = await session()
    const theirs = await new CampaignRepository(db).create({ workspaceId: other.workspaceId, ownerUserId: other.userId, title: 'Theirs' })
    const id = await material(s)
    expect((await updateMaterial(db, s, id, { campaignId: theirs.id })).status).toBe(404)
    expect((await updateMaterial(db, other, id, { title: 'Hijack' })).status).toBe(404)
    expect((await updateMaterial(db, { ...s, role: 'viewer' }, id, { title: 'x' })).status).toBe(403)
    expect((await updateMaterial(db, s, id, {})).status).toBe(400)
  })
})

describe('retryMaterial', () => {
  const deps = () => ({ enqueue: vi.fn(async (_event: { topic: string; data: unknown }) => {}), traceId: 'trace-retry' })

  it('queues a failed import again with the requested platforms', async () => {
    const s = await session()
    const id = await material(s, { type: 'youtube', status: 'failed', platforms: ['x'] })
    const d = deps()
    const res = await retryMaterial(db, s, id, d)
    expect(res).toMatchObject({ status: 202, body: { retried: 'import', platforms: ['x'] } })
    expect(d.enqueue).toHaveBeenCalledWith({
      topic: TOPICS.materialIngest,
      data: { workspaceId: s.workspaceId, userId: s.userId, materialId: id, platforms: ['x'] },
    })
    const run = await db.get('SELECT step_name, status, message FROM workflow_runs WHERE resource_id = $1', [id])
    expect(run).toEqual({ step_name: 'MaterialRetry', status: 'queued', message: 'Import queued again' })
  })

  it('queues only the drafts that failed or never arrived', async () => {
    const s = await session()
    const id = await material(s, { status: 'ready' })
    await draftFor(s, id, 'linkedin', 'generated')
    await draftFor(s, id, 'x', 'failed')
    const d = deps()
    expect(await retryMaterial(db, s, id, d)).toMatchObject({ status: 202, body: { retried: 'generation', platforms: ['x'] } })
    expect(vi.mocked(d.enqueue).mock.calls.map((c) => c[0].topic)).toEqual([TOPICS.generate.x])

    const missing = await material(s, { status: 'ready', platforms: ['linkedin'] })
    const d2 = deps()
    expect(await retryMaterial(db, s, missing, d2)).toMatchObject({ status: 202, body: { platforms: ['linkedin'] } })
  })

  it('has nothing to retry while work is in progress or done', async () => {
    const s = await session()
    const processing = await material(s, { type: 'url', status: 'processing' })
    expect((await retryMaterial(db, s, processing, deps())).status).toBe(409)

    const done = await material(s, { status: 'ready', platforms: ['x'] })
    await draftFor(s, done, 'x', 'generating')
    expect((await retryMaterial(db, s, done, deps())).status).toBe(409)

    const text = await material(s, { type: 'text', status: 'failed' })
    expect((await retryMaterial(db, s, text, deps())).status).toBe(409)
  })

  it('is limited to the workspace and to editors', async () => {
    const s = await session()
    const other = await session()
    const id = await material(s, { type: 'url', status: 'failed' })
    expect((await retryMaterial(db, other, id, deps())).status).toBe(404)
    expect((await retryMaterial(db, { ...s, role: 'viewer' }, id, deps())).status).toBe(403)
  })
})
