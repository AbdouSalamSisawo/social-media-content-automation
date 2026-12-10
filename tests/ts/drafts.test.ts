import { afterAll, describe, expect, it } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { charCount, draftWarnings, reviewDraft } from '../../services/ts/content/drafts'
import { createId } from '../../services/ts/db/repositories'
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

type Body = { draft: { approval_status: string; revision: number; body: string; thread: Array<{ text: string }>; warnings: string[] } }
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
