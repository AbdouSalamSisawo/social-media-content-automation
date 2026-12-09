import { afterAll, describe, expect, it, vi } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { TOPICS } from '../../services/ts/contracts'
import { startGeneration } from '../../services/ts/content/ingest'
import { getMaterialProgress } from '../../services/ts/content/status'
import { syncDraftToTypefully } from '../../services/ts/content/typefully-sync'
import { CampaignRepository, createId } from '../../services/ts/db/repositories'
import { TypefullyClient } from '../../services/ts/integrations/typefully'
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

function deps(overrides: Partial<Parameters<typeof startGeneration>[3]> = {}) {
  return { enqueue: vi.fn(async () => {}), firecrawlConfigured: true, traceId: 'trace-1', ...overrides }
}

const ARTICLE = 'A long enough piece of source text about the product launch, with real details in it.'

describe('startGeneration', () => {
  it('records a URL material and queues it for import with IDs only', async () => {
    const s = await session()
    const d = deps()
    const res = await startGeneration(db, s, { sourceType: 'url', url: 'https://example.com/post' }, d)

    expect(res.status).toBe(202)
    const { materialId } = res.body as { materialId: string }
    expect(d.enqueue).toHaveBeenCalledWith({
      topic: TOPICS.materialIngest,
      data: { workspaceId: s.workspaceId, userId: s.userId, materialId, platforms: ['linkedin', 'x'] },
    })
    const progress = await getMaterialProgress(db, s.workspaceId, materialId)
    expect(progress?.material).toMatchObject({
      status: 'pending',
      source_type: 'url',
      source_url: 'https://example.com/post',
      requested_platforms: ['linkedin', 'x'],
    })
    expect(progress?.runs).toHaveLength(1)
    expect(progress?.runs[0]).toMatchObject({ status: 'queued' })
  })

  it('marks pasted text ready and queues generation directly', async () => {
    const s = await session()
    const d = deps({ firecrawlConfigured: false })
    const res = await startGeneration(db, s, { sourceType: 'text', title: 'Launch', text: ARTICLE, platforms: ['x', 'x'] }, d)

    expect(res.status).toBe(202)
    const { materialId } = res.body as { materialId: string }
    // One message per platform: iii delivers each message to a single subscriber.
    expect(d.enqueue).toHaveBeenCalledTimes(1)
    expect(d.enqueue).toHaveBeenCalledWith({
      topic: TOPICS.generate.x,
      data: { workspaceId: s.workspaceId, userId: s.userId, materialId, platform: 'x' },
    })

    const both = deps()
    await startGeneration(db, s, { sourceType: 'text', title: 'Launch', text: ARTICLE }, both)
    expect(vi.mocked(both.enqueue).mock.calls.map((call) => call[0].topic)).toEqual([
      TOPICS.generate.linkedin,
      TOPICS.generate.x,
    ])
    const progress = await getMaterialProgress(db, s.workspaceId, materialId)
    expect(progress?.material).toMatchObject({ status: 'ready', text_length: ARTICLE.length })
  })

  it('rejects bad input before writing anything', async () => {
    const s = await session()
    const d = deps()
    const cases: unknown[] = [
      { sourceType: 'url', url: 'ftp://example.com/file' },
      { sourceType: 'url', url: 'https://user:pass@example.com/' },
      { sourceType: 'url', url: 'not a url' },
      { sourceType: 'text', title: 'Short', text: 'too short' },
      { sourceType: 'text', title: 'Bad platform', text: ARTICLE, platforms: ['myspace'] },
      { sourceType: 'pdf' },
      null,
    ]
    for (const body of cases) {
      expect((await startGeneration(db, s, body, d)).status).toBe(400)
    }
    expect(d.enqueue).not.toHaveBeenCalled()
    expect(await db.get('SELECT count(*)::int AS n FROM materials WHERE workspace_id = $1', [s.workspaceId])).toEqual({ n: 0 })
  })

  it('refuses viewers, unconfigured URL import, and campaigns from another workspace', async () => {
    const viewer = await session('viewer')
    expect((await startGeneration(db, viewer, { sourceType: 'text', title: 'T', text: ARTICLE }, deps())).status).toBe(403)

    const s = await session()
    const noFirecrawl = await startGeneration(db, s, { sourceType: 'url', url: 'https://example.com' }, deps({ firecrawlConfigured: false }))
    expect(noFirecrawl.status).toBe(503)

    const other = await session()
    const foreign = await new CampaignRepository(db).create({ workspaceId: other.workspaceId, ownerUserId: other.userId, title: 'Theirs' })
    const res = await startGeneration(db, s, { sourceType: 'text', title: 'T', text: ARTICLE, campaignId: foreign.id }, deps())
    expect(res.status).toBe(404)
  })

  it('marks the material failed when it cannot be queued', async () => {
    const s = await session()
    const d = deps({ enqueue: vi.fn(async () => Promise.reject(new Error('engine down'))) })
    await expect(startGeneration(db, s, { sourceType: 'text', title: 'T', text: ARTICLE }, d)).rejects.toThrow('engine down')
    const row = await db.get<{ status: string; error_message: string }>(
      'SELECT status, error_message FROM materials WHERE workspace_id = $1',
      [s.workspaceId],
    )
    expect(row).toMatchObject({ status: 'failed', error_message: expect.stringContaining('Could not queue') })
  })
})

describe('getMaterialProgress', () => {
  it('does not show one workspace another workspace’s material', async () => {
    const a = await session()
    const b = await session()
    const res = await startGeneration(db, a, { sourceType: 'text', title: 'T', text: ARTICLE }, deps())
    const { materialId } = res.body as { materialId: string }
    expect(await getMaterialProgress(db, a.workspaceId, materialId)).not.toBeNull()
    expect(await getMaterialProgress(db, b.workspaceId, materialId)).toBeNull()
  })
})

async function generatedDraft(s: SessionContext, platform: 'x' | 'linkedin', generationStatus = 'generated') {
  const id = createId('drf')
  await db.execute(
    `INSERT INTO drafts (id, workspace_id, owner_user_id, platform, title, body, thread, generation_status, approval_status)
     VALUES ($1, $2, $3, $4, 'Launch', $5, $6, $7, 'awaiting_approval')`,
    [
      id,
      s.workspaceId,
      s.userId,
      platform,
      platform === 'x' ? 'one\n\ntwo' : 'A LinkedIn post',
      JSON.stringify(platform === 'x' ? [{ text: 'one' }, { text: 'two' }] : []),
      generationStatus,
    ],
  )
  return id
}

const typefullyRef = async (s: SessionContext, id: string) =>
  (await db.get<{ ref: Record<string, unknown> | null }>(
    `SELECT provider_refs -> 'typefully' AS ref FROM drafts WHERE workspace_id = $1 AND id = $2`,
    [s.workspaceId, id],
  ))?.ref

describe('syncDraftToTypefully', () => {
  it('creates one unscheduled Typefully draft even if the message is delivered twice', async () => {
    const s = await session()
    const draftId = await generatedDraft(s, 'x')
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 55, status: 'draft', private_url: 'https://t/55' }), { status: 201 }))
    const client = new TypefullyClient({ apiKey: 'k', socialSetId: '1', fetchImpl: fetchImpl as unknown as typeof fetch })

    const job = { workspaceId: s.workspaceId, draftId }
    expect(await syncDraftToTypefully(db, job, client, 't')).toBe('synced')
    expect(await syncDraftToTypefully(db, job, client, 't')).toBe('skipped')

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const sent = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(sent.platforms.x.posts).toEqual([{ text: 'one' }, { text: 'two' }])
    expect(sent).not.toHaveProperty('publish_at')
    expect(await typefullyRef(s, draftId)).toMatchObject({ status: 'synced', draft_id: 55, private_url: 'https://t/55' })
  })

  it('records a failure without retrying a request that may have succeeded', async () => {
    const s = await session()
    const draftId = await generatedDraft(s, 'linkedin')
    const client = new TypefullyClient({
      apiKey: 'k',
      socialSetId: '1',
      fetchImpl: (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch,
    })
    expect(await syncDraftToTypefully(db, { workspaceId: s.workspaceId, draftId }, client, 't')).toBe('failed')
    expect(await typefullyRef(s, draftId)).toMatchObject({ status: 'failed', safe_to_retry: false })
  })

  it('skips drafts that are not generated, and works without Typefully configured', async () => {
    const s = await session()
    const pending = await generatedDraft(s, 'x', 'generating')
    const fetchImpl = vi.fn()
    const client = new TypefullyClient({ apiKey: 'k', socialSetId: '1', fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(await syncDraftToTypefully(db, { workspaceId: s.workspaceId, draftId: pending }, client, 't')).toBe('skipped')
    expect(fetchImpl).not.toHaveBeenCalled()

    const ready = await generatedDraft(s, 'x')
    expect(await syncDraftToTypefully(db, { workspaceId: s.workspaceId, draftId: ready }, null, 't')).toBe('not_configured')
    expect(await typefullyRef(s, ready)).toBeNull()
  })

  it('cannot touch a draft in another workspace', async () => {
    const a = await session()
    const b = await session()
    const draftId = await generatedDraft(a, 'x')
    const fetchImpl = vi.fn()
    const client = new TypefullyClient({ apiKey: 'k', socialSetId: '1', fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(await syncDraftToTypefully(db, { workspaceId: b.workspaceId, draftId }, client, 't')).toBe('skipped')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
