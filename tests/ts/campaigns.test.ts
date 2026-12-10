import { afterAll, describe, expect, it } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import {
  createCampaign,
  deleteCampaign,
  firstValues,
  getCampaign,
  listCampaigns,
  updateCampaign,
  type CampaignSummary,
} from '../../services/ts/content/campaigns'
import { MaterialRepository } from '../../services/ts/db/repositories'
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

type Created = { campaign: CampaignSummary }

async function create(s: SessionContext, body: Record<string, unknown> = {}) {
  const res = await createCampaign(db, s, { title: 'Spring launch', ...body })
  expect(res.status).toBe(201)
  return (res.body as Created).campaign
}

const issuePaths = (body: unknown) => (body as { issues: Array<{ path: unknown[] }> }).issues.map((i) => i.path.join('.'))

describe('createCampaign', () => {
  it('applies defaults, de-duplicates platforms and audits the change', async () => {
    const s = await session()
    const campaign = await create(s, { targetPlatforms: ['x', 'linkedin', 'x'], category: '  Product Launch ' })
    expect(campaign).toMatchObject({
      title: 'Spring launch',
      description: '',
      category: 'product launch',
      status: 'draft',
      objectives: [],
      target_platforms: ['x', 'linkedin'],
      start_date: null,
    })
    const audit = await db.get('SELECT action FROM audit_logs WHERE resource_id = $1', [campaign.id])
    expect(audit).toEqual({ action: 'campaign.created' })
  })

  it('returns dates as the calendar day that was entered, whatever the server time zone', async () => {
    const s = await session()
    const campaign = await create(s, { startDate: '2026-12-01', endDate: '2026-12-31' })
    expect(campaign.start_date).toBe('2026-12-01')
    expect(campaign.end_date).toBe('2026-12-31')
  })

  it('rejects bad input field by field', async () => {
    const s = await session()
    const res = await createCampaign(db, s, {
      title: ' ',
      targetPlatforms: ['tiktok'],
      startDate: '2026-02-30',
      status: 'live',
      unknownField: true,
    })
    expect(res.status).toBe(400)
    expect(issuePaths(res.body)).toEqual(expect.arrayContaining(['title', 'targetPlatforms.0', 'startDate', 'status']))

    const order = await createCampaign(db, s, { title: 'T', startDate: '2026-12-10', endDate: '2026-12-09' })
    expect(order.status).toBe(400)
    expect(issuePaths(order.body)).toEqual(['endDate'])
  })

  it('refuses viewers', async () => {
    const res = await createCampaign(db, await session('viewer'), { title: 'Nope' })
    expect(res.status).toBe(403)
  })
})

describe('listCampaigns and getCampaign', () => {
  it('filters, counts content, and lists categories', async () => {
    const s = await session()
    const launch = await create(s, { title: 'Launch week', category: 'launch', status: 'active' })
    await create(s, { title: 'Hiring push', description: 'Engineering roles', category: 'hiring' })
    await new MaterialRepository(db).create({
      workspaceId: s.workspaceId,
      ownerUserId: s.userId,
      campaignId: launch.id,
      sourceType: 'text',
      title: 'Notes',
      rawText: 'x'.repeat(60),
    })

    const all = await listCampaigns(db, s, {})
    const body = all.body as { campaigns: CampaignSummary[]; categories: string[] }
    expect(body.campaigns.map((c) => c.title)).toEqual(['Hiring push', 'Launch week'])
    expect(body.categories).toEqual(['hiring', 'launch'])
    expect(body.campaigns.find((c) => c.id === launch.id)).toMatchObject({ material_count: 1, draft_count: 0 })

    const active = (await listCampaigns(db, s, { status: 'active' })).body as { campaigns: CampaignSummary[] }
    expect(active.campaigns.map((c) => c.id)).toEqual([launch.id])
    const searched = (await listCampaigns(db, s, { search: 'engineering' })).body as { campaigns: CampaignSummary[] }
    expect(searched.campaigns.map((c) => c.title)).toEqual(['Hiring push'])
    // LIKE wildcards in the search are literal.
    const wildcard = (await listCampaigns(db, s, { search: '%' })).body as { campaigns: CampaignSummary[] }
    expect(wildcard.campaigns).toEqual([])
    expect((await listCampaigns(db, s, { status: 'bogus' })).status).toBe(400)

    const detail = await getCampaign(db, s, launch.id)
    expect(detail.status).toBe(200)
    expect((detail.body as { materials: unknown[] }).materials).toHaveLength(1)
  })

  it('never shows another workspace its campaigns', async () => {
    const mine = await session()
    const theirs = await session()
    const campaign = await create(mine)
    expect((await getCampaign(db, theirs, campaign.id)).status).toBe(404)
    expect(((await listCampaigns(db, theirs, {})).body as { campaigns: unknown[] }).campaigns).toEqual([])
    expect((await updateCampaign(db, theirs, campaign.id, { title: 'Hijacked' })).status).toBe(404)
    expect((await deleteCampaign(db, theirs, campaign.id)).status).toBe(404)
    expect((await getCampaign(db, mine, campaign.id)).status).toBe(200)
  })

  it('treats malformed ids as not found without querying', async () => {
    const s = await session()
    for (const id of [undefined, '', "cmp_' OR 1=1 --", 'mat_00000000000000000000']) {
      expect((await getCampaign(db, s, id)).status).toBe(404)
    }
  })
})

describe('updateCampaign', () => {
  it('changes only the fields sent and audits status changes', async () => {
    const s = await session()
    const campaign = await create(s, { description: 'Keep me', startDate: '2026-12-01' })
    const res = await updateCampaign(db, s, campaign.id, { status: 'archived', objectives: ['Grow reach'] })
    expect(res.status).toBe(200)
    expect((res.body as Created).campaign).toMatchObject({
      status: 'archived',
      description: 'Keep me',
      objectives: ['Grow reach'],
      start_date: '2026-12-01',
    })
    const audit = await db.get(
      "SELECT action FROM audit_logs WHERE resource_id = $1 AND action <> 'campaign.created'",
      [campaign.id],
    )
    expect(audit).toEqual({ action: 'campaign.status.archived' })
  })

  it('checks a new end date against the stored start date', async () => {
    const s = await session()
    const campaign = await create(s, { startDate: '2026-12-10' })
    const res = await updateCampaign(db, s, campaign.id, { endDate: '2026-12-01' })
    expect(res.status).toBe(400)
    expect(issuePaths(res.body)).toEqual(['endDate'])
    expect((await updateCampaign(db, s, campaign.id, { startDate: null, endDate: '2026-12-01' })).status).toBe(200)
  })

  it('rejects an empty patch and unknown fields', async () => {
    const s = await session()
    const campaign = await create(s)
    expect((await updateCampaign(db, s, campaign.id, {})).status).toBe(400)
    expect((await updateCampaign(db, s, campaign.id, { workspace_id: 'ws_other' })).status).toBe(400)
  })
})

describe('deleteCampaign', () => {
  it('keeps the materials, unassigned', async () => {
    const s = await session()
    const campaign = await create(s)
    const material = await new MaterialRepository(db).create({
      workspaceId: s.workspaceId,
      ownerUserId: s.userId,
      campaignId: campaign.id,
      sourceType: 'text',
      rawText: 'x'.repeat(60),
    })
    expect((await deleteCampaign(db, s, campaign.id)).status).toBe(200)
    expect((await getCampaign(db, s, campaign.id)).status).toBe(404)
    const kept = await new MaterialRepository(db).getById(s.workspaceId, material.id)
    expect(kept).toMatchObject({ campaign_id: null, workspace_id: s.workspaceId })
    expect((await deleteCampaign(db, s, campaign.id)).status).toBe(404)
  })

  it('is limited to owners and admins', async () => {
    const owner = await session()
    const campaign = await create(owner)
    const editor = { ...owner, role: 'editor' as const }
    expect((await deleteCampaign(db, editor, campaign.id)).status).toBe(403)
    expect((await updateCampaign(db, editor, campaign.id, { status: 'archived' })).status).toBe(200)
  })
})

it('firstValues keeps the first value of repeated query keys and drops empty ones', () => {
  expect(firstValues({ status: ['active', 'draft'], search: '', category: 'launch' })).toEqual({
    status: 'active',
    category: 'launch',
  })
  expect(firstValues(undefined)).toEqual({})
})
