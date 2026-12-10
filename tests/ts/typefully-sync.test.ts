import { afterAll, describe, expect, it, vi } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { TOPICS } from '../../services/ts/contracts'
import { reviewDraft } from '../../services/ts/content/drafts'
import { syncApprovedDraft } from '../../services/ts/content/typefully-sync'
import { createId } from '../../services/ts/db/repositories'
import { TypefullyClient } from '../../services/ts/integrations/typefully'
import { createOwner, memoryStorage, testDb } from './helpers'

const db = testDb()
afterAll(() => db.close())

async function session(): Promise<SessionContext> {
  const owner = await createOwner(db)
  return {
    sessionId: 'ses_test',
    userId: owner.userId,
    workspaceId: owner.workspaceId,
    email: owner.email,
    name: 'Test Owner',
    role: 'owner',
    timezone: 'UTC',
  }
}

/** A generated draft, approved at revision 1 unless told otherwise. */
async function draft(s: SessionContext, platform: 'x' | 'linkedin', opts: { status?: string; generation?: string; media?: string[] } = {}) {
  const id = createId('drf')
  await db.execute(
    `INSERT INTO drafts (id, workspace_id, owner_user_id, platform, title, body, thread, generation_status, approval_status, media_asset_ids)
     VALUES ($1, $2, $3, $4, 'Launch', $5, $6, $7, $8, $9)`,
    [
      id,
      s.workspaceId,
      s.userId,
      platform,
      platform === 'x' ? 'one\n\ntwo' : 'A LinkedIn post',
      JSON.stringify(platform === 'x' ? [{ text: 'one' }, { text: 'two' }] : []),
      opts.generation ?? 'generated',
      opts.status ?? 'approved',
      JSON.stringify(opts.media ?? []),
    ],
  )
  return id
}

async function image(s: SessionContext, storage: ReturnType<typeof memoryStorage>, altText = 'A chart') {
  const id = createId('med')
  const key = `media/${s.workspaceId}/originals/${id}.png`
  await storage.putObject(key, Buffer.from(`png bytes of ${id}`), 'image/png')
  await db.execute(
    `INSERT INTO media_assets (id, workspace_id, owner_user_id, kind, file_name, mime_type, byte_size,
                               storage_provider, storage_key, sha256, alt_text)
     VALUES ($1, $2, $3, 'image', 'chart.png', 'image/png', 10, 'local', $4, $5, $6)`,
    [id, s.workspaceId, s.userId, key, id.padEnd(64, '0'), altText],
  )
  return id
}

const typefullyRef = async (id: string) =>
  (await db.get<{ ref: Record<string, unknown> | null }>(`SELECT provider_refs -> 'typefully' AS ref FROM drafts WHERE id = $1`, [id]))?.ref

interface Call {
  method: string
  url: string
  headers: Record<string, string>
  body: unknown
}

/** A fake Typefully API. Media is "processing" on the first status check, then "ready". */
function fakeTypefully(overrides: { createStatus?: number; updateStatus?: number; mediaStatus?: 'ready' | 'failed' } = {}) {
  const calls: Call[] = []
  let nextDraft = 100
  let nextMedia = 0
  const checks = new Map<string, number>()
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const raw = init?.body
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw
    calls.push({ method, url, headers: (init?.headers ?? {}) as Record<string, string>, body })
    if (url.startsWith('https://uploads.example.com/')) return new Response(null, { status: 200 })
    const path = url.replace('https://api.typefully.com/v2/social-sets/1', '')
    if (method === 'POST' && path === '/drafts') {
      if (overrides.createStatus) return respond(overrides.createStatus, {})
      const id = nextDraft++
      return respond(201, { id, status: 'draft', private_url: `https://typefully.com/d/${id}` })
    }
    if (method === 'PATCH' && path.startsWith('/drafts/')) {
      if (overrides.updateStatus) return respond(overrides.updateStatus, {})
      const id = Number(path.split('/')[2])
      return respond(200, { id, status: 'draft', private_url: `https://typefully.com/d/${id}` })
    }
    if (method === 'POST' && path === '/media/upload') {
      const mediaId = `00000000-0000-4000-8000-${String(++nextMedia).padStart(12, '0')}`
      return respond(201, { media_id: mediaId, upload_url: `https://uploads.example.com/${mediaId}?sig=x` })
    }
    if (method === 'GET' && path.startsWith('/media/')) {
      const mediaId = path.split('/')[2]!
      const n = (checks.get(mediaId) ?? 0) + 1
      checks.set(mediaId, n)
      const status = n === 1 ? 'processing' : (overrides.mediaStatus ?? 'ready')
      return respond(200, { media_id: mediaId, status, error_reason: status === 'failed' ? 'Corrupt file' : null })
    }
    if (method === 'PATCH' && path.startsWith('/media/')) return respond(200, {})
    return respond(404, {})
  })
  const client = new TypefullyClient({
    apiKey: 'k',
    socialSetId: '1',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleep: async () => {},
  })
  const of = (method: string, fragment: string) => calls.filter((c) => c.method === method && c.url.includes(fragment))
  return { client, calls, of }
}

const job = (s: SessionContext, draftId: string, revision = 1) => ({ workspaceId: s.workspaceId, draftId, revision })

describe('syncApprovedDraft', () => {
  it('creates one unscheduled Typefully draft even if the message is delivered twice', async () => {
    const s = await session()
    const id = await draft(s, 'x')
    const tf = fakeTypefully()
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client }, 't')).toBe('synced')
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client }, 't')).toBe('skipped')

    const creates = tf.of('POST', '/drafts')
    expect(creates).toHaveLength(1)
    const sent = creates[0]!.body as { platforms: { x: { posts: unknown[] } } }
    expect(sent.platforms.x.posts).toEqual([
      { text: 'one', media_ids: [] },
      { text: 'two', media_ids: [] },
    ])
    expect(sent).not.toHaveProperty('publish_at')
    expect(await typefullyRef(id)).toMatchObject({ status: 'synced', draft_id: 100, private_url: 'https://typefully.com/d/100', revision: 1 })
  })

  it('only syncs a draft that is still approved at the revision in the message', async () => {
    const s = await session()
    const tf = fakeTypefully()
    const stale = await draft(s, 'linkedin')
    await db.execute('UPDATE drafts SET revision = 2 WHERE id = $1', [stale])
    expect(await syncApprovedDraft(db, job(s, stale, 1), { client: tf.client }, 't')).toBe('skipped')
    const waiting = await draft(s, 'linkedin', { status: 'awaiting_approval' })
    expect(await syncApprovedDraft(db, job(s, waiting), { client: tf.client }, 't')).toBe('skipped')
    const writing = await draft(s, 'x', { generation: 'generating' })
    expect(await syncApprovedDraft(db, job(s, writing), { client: tf.client }, 't')).toBe('skipped')
    const other = await session()
    expect(await syncApprovedDraft(db, job(other, await draft(s, 'x')), { client: tf.client }, 't')).toBe('skipped')
    expect(tf.calls).toHaveLength(0)
  })

  it('leaves a draft another worker is syncing, unless that claim was abandoned', async () => {
    const s = await session()
    const id = await draft(s, 'x')
    const claim = (minutesAgo: number) =>
      db.execute(
        `UPDATE drafts SET provider_refs = jsonb_build_object('typefully',
           jsonb_build_object('status', 'syncing', 'started_at', now() - make_interval(mins => $2::int))) WHERE id = $1`,
        [id, minutesAgo],
      )
    const tf = fakeTypefully()
    await claim(1)
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client }, 't')).toBe('skipped')
    await claim(30)
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client }, 't')).toBe('synced')
  })

  it('records that Typefully is not configured without touching the draft', async () => {
    const s = await session()
    const id = await draft(s, 'x')
    expect(await syncApprovedDraft(db, job(s, id), { client: null }, 't')).toBe('not_configured')
    expect(await typefullyRef(id)).toBeNull()
  })

  it('uploads images with their alt text and attaches them to the first post', async () => {
    const s = await session()
    const storage = memoryStorage()
    const [a, b] = [await image(s, storage, 'Revenue chart'), await image(s, storage, '')]
    const id = await draft(s, 'x', { media: [b, a] })
    const tf = fakeTypefully()
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client, storage }, 't')).toBe('synced')

    const uploads = tf.of('POST', '/media/upload')
    expect(uploads.map((c) => c.body)).toEqual([
      { file_name: `${b}.png`, alt_text: null },
      { file_name: `${a}.png`, alt_text: 'Revenue chart' },
    ])
    // The presigned PUT carries the raw bytes and no headers at all.
    const puts = tf.of('PUT', 'uploads.example.com')
    expect(puts).toHaveLength(2)
    expect(puts[0]!.headers).toEqual({})
    expect(Buffer.from(puts[0]!.body as Uint8Array).toString()).toBe(`png bytes of ${b}`)
    expect(tf.of('GET', '/media/').length).toBe(4) // processing, then ready, for each

    const sent = tf.of('POST', '/drafts')[0]!.body as { platforms: { x: { posts: Array<{ media_ids: string[] }> } } }
    const [first, second] = sent.platforms.x.posts
    expect(first!.media_ids).toEqual(['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'])
    expect(second!.media_ids).toEqual([])
    expect((await typefullyRef(id))!.media).toEqual({
      [b]: { mediaId: '00000000-0000-4000-8000-000000000001', altText: '' },
      [a]: { mediaId: '00000000-0000-4000-8000-000000000002', altText: 'Revenue chart' },
    })
  })

  it('updates the same Typefully draft when approved again, reusing uploaded images', async () => {
    const s = await session()
    const storage = memoryStorage()
    const a = await image(s, storage, 'Old alt')
    const id = await draft(s, 'linkedin', { media: [a] })
    const tf = fakeTypefully()
    await syncApprovedDraft(db, job(s, id), { client: tf.client, storage }, 't')

    // Edited, alt text improved, approved again at revision 3.
    await db.execute(`UPDATE drafts SET body = 'Better post', revision = 3 WHERE id = $1`, [id])
    await db.execute(`UPDATE media_assets SET alt_text = 'New alt' WHERE id = $1`, [a])
    expect(await syncApprovedDraft(db, job(s, id, 3), { client: tf.client, storage }, 't')).toBe('synced')

    expect(tf.of('POST', '/drafts')).toHaveLength(1)
    expect(tf.of('POST', '/media/upload')).toHaveLength(1)
    const patches = tf.of('PATCH', '/drafts/100')
    expect(patches).toHaveLength(1)
    expect(patches[0]!.body).toMatchObject({ platforms: { linkedin: { posts: [{ text: 'Better post', media_ids: ['00000000-0000-4000-8000-000000000001'] }] } } })
    expect(tf.of('PATCH', '/media/00000000-0000-4000-8000-000000000001').map((c) => c.body)).toEqual([{ alt_text: 'New alt' }])
    expect(await typefullyRef(id)).toMatchObject({ status: 'synced', draft_id: 100, revision: 3 })
  })

  it('makes a new Typefully draft when the old one was deleted there', async () => {
    const s = await session()
    const id = await draft(s, 'x')
    await syncApprovedDraft(db, job(s, id), { client: fakeTypefully().client }, 't')
    await db.execute('UPDATE drafts SET revision = 2 WHERE id = $1', [id])
    const tf = fakeTypefully({ updateStatus: 404 })
    expect(await syncApprovedDraft(db, job(s, id, 2), { client: tf.client }, 't')).toBe('synced')
    expect(tf.of('POST', '/drafts')).toHaveLength(1)
    expect(await typefullyRef(id)).toMatchObject({ status: 'synced', draft_id: 100, revision: 2 })
  })

  it('marks a failed create as possibly saved, but a failed update as safe to retry', async () => {
    const s = await session()
    const created = await draft(s, 'linkedin')
    expect(await syncApprovedDraft(db, job(s, created), { client: fakeTypefully({ createStatus: 503 }).client }, 't')).toBe('failed')
    expect(await typefullyRef(created)).toMatchObject({ status: 'failed', safe_to_retry: false })

    const updated = await draft(s, 'linkedin')
    await syncApprovedDraft(db, job(s, updated), { client: fakeTypefully().client }, 't')
    await db.execute('UPDATE drafts SET revision = 2 WHERE id = $1', [updated])
    expect(await syncApprovedDraft(db, job(s, updated, 2), { client: fakeTypefully({ updateStatus: 503 }).client }, 't')).toBe('failed')
    // The Typefully draft id is kept, so approving again updates it rather than duplicating it.
    expect(await typefullyRef(updated)).toMatchObject({ status: 'failed', safe_to_retry: true, draft_id: 100, revision: 2 })

    await db.execute('UPDATE drafts SET revision = 4 WHERE id = $1', [updated])
    const tf = fakeTypefully()
    expect(await syncApprovedDraft(db, job(s, updated, 4), { client: tf.client }, 't')).toBe('synced')
    expect(tf.of('PATCH', '/drafts/100')).toHaveLength(1)
    expect(await typefullyRef(updated)).not.toHaveProperty('error')
  })

  it('creates no draft when an image cannot be processed or read', async () => {
    const s = await session()
    const storage = memoryStorage()
    const id = await draft(s, 'x', { media: [await image(s, storage)] })
    const tf = fakeTypefully({ mediaStatus: 'failed' })
    expect(await syncApprovedDraft(db, job(s, id), { client: tf.client, storage }, 't')).toBe('failed')
    expect(tf.of('POST', '/drafts')).toHaveLength(0)
    expect(await typefullyRef(id)).toMatchObject({ status: 'failed', safe_to_retry: true, error: expect.stringMatching(/Corrupt file/) })

    const noStorage = await draft(s, 'x', { media: [await image(s, storage)] })
    expect(await syncApprovedDraft(db, job(s, noStorage), { client: fakeTypefully().client }, 't')).toBe('failed')
    expect(await typefullyRef(noStorage)).toMatchObject({ code: 'storage_unavailable' })
  })
})

describe('approving a draft queues its Typefully sync', () => {
  it('enqueues the approved revision, and nothing for other actions', async () => {
    const s = await session()
    const id = await draft(s, 'linkedin', { status: 'awaiting_approval' })
    const enqueue = vi.fn(async () => {})
    await reviewDraft(db, s, id, { action: 'edit', revision: 1, body: 'Edited.' }, { enqueue })
    expect(enqueue).not.toHaveBeenCalled()
    await reviewDraft(db, s, id, { action: 'approve', revision: 2 }, { enqueue })
    expect(enqueue).toHaveBeenCalledWith({ topic: TOPICS.draftApproved, data: { workspaceId: s.workspaceId, draftId: id, revision: 3 } })
  })

  it('keeps the approval when the queue is unavailable', async () => {
    const s = await session()
    const id = await draft(s, 'linkedin', { status: 'awaiting_approval' })
    const onEnqueueError = vi.fn()
    const res = await reviewDraft(db, s, id, { action: 'approve', revision: 1 }, { enqueue: async () => Promise.reject(new Error('down')), onEnqueueError })
    expect(res.status).toBe(200)
    expect(onEnqueueError).toHaveBeenCalledOnce()
  })
})
