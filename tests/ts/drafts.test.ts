import { afterAll, describe, expect, it } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { charCount, draftWarnings, reviewDraft } from '../../services/ts/content/drafts'
import { deleteMedia } from '../../services/ts/content/media'
import { createId } from '../../services/ts/db/repositories'
import { createOwner, memoryStorage, testDb } from './helpers'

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

async function draft(
  s: SessionContext,
  opts: { platform?: 'x' | 'linkedin'; status?: string; generation?: string; body?: string; thread?: string[] } = {},
) {
  const id = createId('drf')
  const platform = opts.platform ?? 'linkedin'
  const thread = opts.thread ?? (platform === 'x' ? ['First post', 'Second post'] : [])
  await db.execute(
    `INSERT INTO drafts (id, workspace_id, owner_user_id, platform, title, body, thread, approval_status, generation_status)
     VALUES ($1, $2, $3, $4, 'Launch', $5, $6, $7, $8)`,
    [
      id,
      s.workspaceId,
      s.userId,
      platform,
      opts.body ?? (platform === 'x' ? thread.join('\n\n') : 'A LinkedIn post about the launch.'),
      JSON.stringify(thread.map((text) => ({ text }))),
      opts.status ?? 'awaiting_approval',
      opts.generation ?? 'generated',
    ],
  )
  return id
}

async function image(s: SessionContext, opts: { kind?: string; status?: string } = {}) {
  const id = createId('med')
  await db.execute(
    `INSERT INTO media_assets (id, workspace_id, owner_user_id, kind, file_name, mime_type, byte_size,
                               storage_provider, storage_key, sha256, status)
     VALUES ($1, $2, $3, $4, 'a.png', 'image/png', 10, 'local', $5, $6, $7)`,
    [id, s.workspaceId, s.userId, opts.kind ?? 'image', `media/${s.workspaceId}/originals/${id}.png`, id.padEnd(64, '0'), opts.status ?? 'active'],
  )
  return id
}

type Body = {
  draft: { approval_status: string; revision: number; body: string; thread: Array<{ text: string }>; warnings: string[]; media_asset_ids: string[] }
}
const errorOf = (res: { body: unknown }) => (res.body as { error: string }).error

describe('reviewDraft', () => {
  it('approves a draft, bumps the revision and audits it', async () => {
    const s = await session()
    const id = await draft(s)
    const res = await reviewDraft(db, s, id, { action: 'approve', revision: 1 })
    expect(res.status).toBe(200)
    expect((res.body as Body).draft).toMatchObject({ approval_status: 'approved', revision: 2 })
    const audit = await db.get('SELECT action, details FROM audit_logs WHERE resource_id = $1', [id])
    expect(audit).toEqual({ action: 'draft.approved', details: { from: 'awaiting_approval', to: 'approved', revision: 2 } })
  })

  it('refuses an action based on an old revision', async () => {
    const s = await session()
    const id = await draft(s)
    expect((await reviewDraft(db, s, id, { action: 'edit', revision: 1, body: 'Edited in tab one.' })).status).toBe(200)
    const stale = await reviewDraft(db, s, id, { action: 'approve', revision: 1 })
    expect(stale.status).toBe(409)
    expect(errorOf(stale)).toMatch(/changed since you opened it/)
  })

  it('sends an edited approved draft back for approval', async () => {
    const s = await session()
    const id = await draft(s, { status: 'approved' })
    const res = await reviewDraft(db, s, id, { action: 'edit', revision: 1, body: '  New text.  ' })
    expect((res.body as Body).draft).toMatchObject({ approval_status: 'awaiting_approval', body: 'New text.', revision: 2 })
  })

  it('edits an X thread post by post and keeps body in step', async () => {
    const s = await session()
    const id = await draft(s, { platform: 'x' })
    const res = await reviewDraft(db, s, id, { action: 'edit', revision: 1, thread: ['One', 'Two', 'Three'] })
    expect(res.status).toBe(200)
    expect((res.body as Body).draft).toMatchObject({
      body: 'One\n\nTwo\n\nThree',
      thread: [{ text: 'One' }, { text: 'Two' }, { text: 'Three' }],
    })
    // The wrong shape for the platform is refused.
    expect((await reviewDraft(db, s, id, { action: 'edit', revision: 2, body: 'Flat' })).status).toBe(400)
    const linkedin = await draft(s)
    expect((await reviewDraft(db, s, linkedin, { action: 'edit', revision: 1, thread: ['x'] })).status).toBe(400)
  })

  it('recomputes warnings on edit and blocks approval until they are fixed', async () => {
    const s = await session()
    const id = await draft(s, { platform: 'x' })
    const long = 'a'.repeat(281)
    const edited = await reviewDraft(db, s, id, { action: 'edit', revision: 1, thread: ['Fine', long] })
    expect((edited.body as Body).draft.warnings).toEqual(['Post 2 is 281 characters; X allows 280.'])

    const blocked = await reviewDraft(db, s, id, { action: 'approve', revision: 2 })
    expect(blocked.status).toBe(409)
    expect(errorOf(blocked)).toMatch(/Fix these before approving: Post 2 is 281 characters/)

    await reviewDraft(db, s, id, { action: 'edit', revision: 2, thread: ['Fine', 'Short now'] })
    const approved = await reviewDraft(db, s, id, { action: 'approve', revision: 3 })
    expect(approved.status).toBe(200)
    expect((approved.body as Body).draft.warnings).toEqual([])
  })

  it('follows the review states: reject, reopen, approve', async () => {
    const s = await session()
    const id = await draft(s)
    expect((await reviewDraft(db, s, id, { action: 'reject', revision: 1, reason: 'Off-brand' })).status).toBe(200)
    expect((await reviewDraft(db, s, id, { action: 'approve', revision: 2 })).status).toBe(409)
    expect((await reviewDraft(db, s, id, { action: 'reopen', revision: 2 })).status).toBe(200)
    expect((await reviewDraft(db, s, id, { action: 'approve', revision: 3 })).status).toBe(200)
    expect((await reviewDraft(db, s, id, { action: 'reopen', revision: 4 })).status).toBe(200)

    const audit = await db.query<{ action: string }>('SELECT action FROM audit_logs WHERE resource_id = $1 ORDER BY created_at', [id])
    expect(audit.map((a) => a.action)).toEqual(['draft.rejected', 'draft.reopened', 'draft.approved', 'draft.reopened'])
    const reason = await db.get<{ details: { reason?: string } }>(
      "SELECT details FROM audit_logs WHERE resource_id = $1 AND action = 'draft.rejected'",
      [id],
    )
    expect(reason?.details.reason).toBe('Off-brand')
  })

  it('does not review drafts that are still generating or failed', async () => {
    const s = await session()
    const generating = await draft(s, { generation: 'generating' })
    expect(errorOf(await reviewDraft(db, s, generating, { action: 'approve', revision: 1 }))).toMatch(/still being written/)
    const failed = await draft(s, { generation: 'failed' })
    expect((await reviewDraft(db, s, failed, { action: 'edit', revision: 1, body: 'x' })).status).toBe(409)
  })

  it('is limited to the workspace and to roles that can edit', async () => {
    const owner = await session()
    const other = await session()
    const id = await draft(owner)
    expect((await reviewDraft(db, other, id, { action: 'approve', revision: 1 })).status).toBe(404)
    expect((await reviewDraft(db, { ...owner, role: 'viewer' }, id, { action: 'approve', revision: 1 })).status).toBe(403)
    expect((await reviewDraft(db, owner, 'drf_bad', { action: 'approve', revision: 1 })).status).toBe(404)
  })

  it('validates the request shape', async () => {
    const s = await session()
    const id = await draft(s)
    for (const body of [
      { action: 'publish', revision: 1 },
      { action: 'approve' },
      { action: 'approve', revision: 0 },
      { action: 'approve', revision: 1, body: 'sneaky' },
      { action: 'edit', revision: 1 },
      { action: 'edit', revision: 1, body: '   ' },
    ]) {
      expect((await reviewDraft(db, s, id, body)).status, JSON.stringify(body)).toBe(400)
    }
  })
})

describe('reviewDraft: images', () => {
  it('attaches images in order, and an approved draft needs approving again', async () => {
    const s = await session()
    const id = await draft(s, { status: 'approved' })
    const [a, b] = [await image(s), await image(s)]
    const res = await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: [b, a] })
    expect(res.status).toBe(200)
    expect((res.body as Body).draft).toMatchObject({ media_asset_ids: [b, a], approval_status: 'awaiting_approval', revision: 2 })
    const audit = await db.get<{ action: string; details: { media: string[] } }>(
      'SELECT action, details FROM audit_logs WHERE resource_id = $1',
      [id],
    )
    expect(audit).toMatchObject({ action: 'draft.media_changed', details: { media: [b, a] } })

    // Detaching everything keeps the review state, and editing text keeps the images.
    const edited = await reviewDraft(db, s, id, { action: 'edit', revision: 2, body: 'New text.' })
    expect((edited.body as Body).draft.media_asset_ids).toEqual([b, a])
    const cleared = await reviewDraft(db, s, id, { action: 'media', revision: 3, mediaIds: [] })
    expect((cleared.body as Body).draft).toMatchObject({ media_asset_ids: [], approval_status: 'awaiting_approval' })
  })

  it('keeps a rejected draft rejected when its images change', async () => {
    const s = await session()
    const id = await draft(s, { status: 'rejected' })
    const res = await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: [await image(s)] })
    expect((res.body as Body).draft.approval_status).toBe('rejected')
  })

  it('accepts only active images from the same workspace', async () => {
    const s = await session()
    const other = await session()
    const id = await draft(s)
    for (const mid of [await image(other), await image(s, { status: 'archived' }), await image(s, { status: 'deleted' }), await image(s, { kind: 'document' })]) {
      const res = await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: [mid] })
      expect(res.status).toBe(400)
      expect(JSON.stringify(res.body)).toMatch(/not found in the media library/)
    }
    expect((await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: ['med_bad'] })).status).toBe(400)
  })

  it('lets an image that was archived after attaching stay attached', async () => {
    const s = await session()
    const id = await draft(s)
    const [a, b] = [await image(s), await image(s)]
    await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: [a] })
    await db.execute("UPDATE media_assets SET status = 'archived' WHERE id = $1", [a])
    const res = await reviewDraft(db, s, id, { action: 'media', revision: 2, mediaIds: [b, a] })
    expect(res.status).toBe(200)
  })

  it('enforces per-platform limits and refuses duplicates', async () => {
    const s = await session()
    const x = await draft(s, { platform: 'x' })
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => image(s)))
    const tooMany = await reviewDraft(db, s, x, { action: 'media', revision: 1, mediaIds: five })
    expect(tooMany.status).toBe(400)
    expect(JSON.stringify(tooMany.body)).toMatch(/X posts can have at most 4 images/)
    expect((await reviewDraft(db, s, x, { action: 'media', revision: 1, mediaIds: five.slice(0, 4) })).status).toBe(200)
    const dup = await reviewDraft(db, s, x, { action: 'media', revision: 2, mediaIds: [five[0], five[0]] })
    expect(dup.status).toBe(400)

    const linkedin = await draft(s)
    expect((await reviewDraft(db, s, linkedin, { action: 'media', revision: 1, mediaIds: five })).status).toBe(200)
  })

  it('blocks deleting an image a draft uses', async () => {
    const s = await session()
    const id = await draft(s)
    const a = await image(s)
    await reviewDraft(db, s, id, { action: 'media', revision: 1, mediaIds: [a] })
    const res = await deleteMedia(db, s, a, { storage: memoryStorage() })
    expect(res.status).toBe(409)
    expect(errorOf(res)).toMatch(/used by a draft/)
  })
})

describe('draftWarnings', () => {
  it('counts code points like X, so emoji are not double-counted', () => {
    expect(charCount('👍'.repeat(280))).toBe(280)
    expect(draftWarnings('x', '', ['👍'.repeat(280)])).toEqual([])
  })

  it('flags long LinkedIn posts and oversized threads', () => {
    expect(draftWarnings('linkedin', 'a'.repeat(3001), [])).toEqual(['The post is 3001 characters; LinkedIn allows 3000.'])
    expect(draftWarnings('x', '', Array.from({ length: 51 }, () => 'ok'))).toEqual(['The thread has 51 posts; Typefully accepts at most 50.'])
  })
})
