// Draft review: edit, approve, reject and reopen generated drafts, and choose
// the images posted with them.
//
// Every action names the revision the reviewer was looking at. If the draft
// has changed since (another tab, a regeneration), the action is refused with
// 409 instead of silently overwriting newer text. Each action bumps the
// revision and writes an audit entry in the same transaction.

import { z } from 'zod'
import type { SessionContext } from '../auth/service'
import type { Db } from '../db/client'
import { TOPICS, type DraftApproved } from '../contracts'
import { writeAuditLog } from '../db/repositories'
import type { HttpResult } from '../http'
import { canEditContent } from './ingest'

// The same limits and messages as services/py/generation.py.
export const X_MAX_CHARS = 280
export const X_MAX_POSTS = 50
export const LINKEDIN_MAX_CHARS = 3_000

/** Images per post: X allows 4; LinkedIn's multi-image posts allow 20. */
export const MAX_IMAGES: Record<string, number> = { x: 4, linkedin: 20, facebook: 10, instagram: 10 }

/** Characters as X and Python count them: code points, not UTF-16 units. */
export const charCount = (text: string) => [...text].length

export function draftWarnings(platform: string, body: string, thread: string[]): string[] {
  if (platform === 'x') {
    const warnings = thread
      .map((text, i) => ({ i: i + 1, n: charCount(text) }))
      .filter(({ n }) => n > X_MAX_CHARS)
      .map(({ i, n }) => `Post ${i} is ${n} characters; X allows ${X_MAX_CHARS}.`)
    if (thread.length > X_MAX_POSTS) warnings.push(`The thread has ${thread.length} posts; Typefully accepts at most ${X_MAX_POSTS}.`)
    return warnings
  }
  if (platform === 'linkedin' && charCount(body) > LINKEDIN_MAX_CHARS) {
    return [`The post is ${charCount(body)} characters; LinkedIn allows ${LINKEDIN_MAX_CHARS}.`]
  }
  return []
}

const revision = z.number().int().positive()

export const DraftActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('edit'),
      revision,
      title: z.string().trim().max(200).optional(),
      // LinkedIn: one post. X: one entry per post in the thread.
      body: z.string().trim().min(1, 'The post cannot be empty').max(10_000).optional(),
      thread: z
        .array(z.string().trim().min(1, 'Posts cannot be empty').max(2_000))
        .min(1, 'A thread needs at least one post')
        .max(100)
        .optional(),
    })
    .strict(),
  z.object({ action: z.literal('approve'), revision }).strict(),
  z.object({ action: z.literal('reject'), revision, reason: z.string().trim().max(500).optional() }).strict(),
  z.object({ action: z.literal('reopen'), revision }).strict(),
  z
    .object({
      action: z.literal('media'),
      revision,
      // In posting order. On X the images go with the first post of the thread.
      mediaIds: z.array(z.string().regex(/^med_[0-9a-f]{20}$/, 'Unknown image')).max(20),
    })
    .strict(),
])

export type DraftAction = z.infer<typeof DraftActionSchema>

interface DraftRow {
  id: string
  platform: string
  title: string
  body: string
  thread: Array<{ text: string }>
  approval_status: 'draft' | 'awaiting_approval' | 'approved' | 'rejected' | 'archived'
  generation_status: 'generating' | 'generated' | 'failed'
  revision: number
  warnings: string[]
  media_asset_ids: string[]
}

const isDraftId = (id: unknown): id is string => typeof id === 'string' && /^drf_[0-9a-f]{20}$/.test(id)

const notFound: HttpResult = { status: 404, body: { error: 'Draft not found' } }
const conflict = (message: string): HttpResult => ({ status: 409, body: { error: message } })
const invalid = (path: string, message: string): HttpResult => ({
  status: 400,
  body: { error: 'Invalid request', issues: [{ path: [path], message }] },
})

/** Which approval states each action may start from. */
const ALLOWED_FROM: Record<DraftAction['action'], ReadonlyArray<DraftRow['approval_status']>> = {
  edit: ['draft', 'awaiting_approval', 'approved', 'rejected'],
  approve: ['draft', 'awaiting_approval'],
  reject: ['draft', 'awaiting_approval', 'approved'],
  reopen: ['approved', 'rejected'],
  media: ['draft', 'awaiting_approval', 'approved', 'rejected'],
}

export interface ReviewDeps {
  /** Queues the Typefully sync of a newly approved draft, after the approval is committed. */
  enqueue?: (event: { topic: string; data: DraftApproved }) => Promise<void>
  onEnqueueError?: (err: unknown) => void
}

export async function reviewDraft(db: Db, session: SessionContext, id: unknown, body: unknown, deps: ReviewDeps = {}): Promise<HttpResult> {
  if (!canEditContent(session.role)) return { status: 403, body: { error: 'Your role cannot review drafts' } }
  if (!isDraftId(id)) return notFound
  const parsed = DraftActionSchema.safeParse(body)
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid request', issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) } }
  }
  const input = parsed.data

  const result = await db.transaction(async (tx): Promise<HttpResult> => {
    const draft = await tx.get<DraftRow>(
      `SELECT id, platform, title, body, thread, approval_status, generation_status, revision, warnings, media_asset_ids
         FROM drafts WHERE workspace_id = $1 AND id = $2 FOR UPDATE`,
      [session.workspaceId, id],
    )
    if (!draft) return notFound
    if (draft.revision !== input.revision) {
      return conflict('This draft changed since you opened it. Reload the page to see the latest version.')
    }
    if (draft.generation_status !== 'generated') {
      return conflict(draft.generation_status === 'generating' ? 'This draft is still being written.' : 'This draft failed to generate, so there is nothing to review.')
    }
    if (!ALLOWED_FROM[input.action].includes(draft.approval_status)) {
      return conflict(`A draft that is ${draft.approval_status.replace('_', ' ')} cannot be ${input.action === 'media' ? 'given images' : PAST[input.action]}.`)
    }

    let next: { title: string; body: string; thread: string[]; status: DraftRow['approval_status']; media: string[] }
    const currentThread = draft.thread.map((p) => p.text)
    const media = draft.media_asset_ids

    if (input.action === 'edit') {
      let newBody = draft.body
      let newThread = currentThread
      if (draft.platform === 'x') {
        if (input.body !== undefined) return invalid('body', 'Edit an X draft post by post (thread)')
        if (input.thread) {
          newThread = input.thread
          newBody = newThread.join('\n\n')
        }
      } else {
        if (input.thread !== undefined) return invalid('thread', `A ${draft.platform} draft is a single post (body)`)
        if (input.body !== undefined) newBody = input.body
      }
      if (input.title === undefined && input.body === undefined && input.thread === undefined) {
        return invalid('body', 'Nothing to change')
      }
      // Any edit needs a fresh approval.
      next = { title: input.title ?? draft.title, body: newBody, thread: newThread, status: 'awaiting_approval', media }
    } else if (input.action === 'media') {
      const ids = input.mediaIds
      if (new Set(ids).size !== ids.length) return invalid('mediaIds', 'Each image can be attached once')
      const max = MAX_IMAGES[draft.platform] ?? 4
      if (ids.length > max) return invalid('mediaIds', `${platformLabel(draft.platform)} posts can have at most ${max} images`)
      if (ids.length) {
        // Lock the images so a concurrent delete cannot remove one mid-attach.
        const found = await tx.query<{ id: string }>(
          `SELECT id FROM media_assets
            WHERE workspace_id = $1 AND id = ANY($2::text[]) AND kind = 'image' AND status = 'active'
            FOR SHARE`,
          [session.workspaceId, ids],
        )
        // Images already attached may stay even if archived since; new ones must be active.
        const ok = new Set([...found.map((r) => r.id), ...media])
        if (!ids.every((mid) => ok.has(mid))) return invalid('mediaIds', 'An image was not found in the media library')
      }
      // Changing the images of an approved draft needs a fresh approval.
      const status = draft.approval_status === 'approved' ? 'awaiting_approval' : draft.approval_status
      next = { title: draft.title, body: draft.body, thread: currentThread, status, media: ids }
    } else {
      const status = input.action === 'approve' ? 'approved' : input.action === 'reject' ? 'rejected' : 'awaiting_approval'
      next = { title: draft.title, body: draft.body, thread: currentThread, status, media }
    }

    const warnings = draftWarnings(draft.platform, next.body, next.thread)
    if (input.action === 'approve' && warnings.length) {
      return conflict(`Fix these before approving: ${warnings.join(' ')}`)
    }

    const updated = await tx.get(
      `UPDATE drafts
          SET title = $3, body = $4, thread = $5::jsonb, approval_status = $6, warnings = $7::jsonb,
              media_asset_ids = $8::jsonb, revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND id = $2
        RETURNING id, platform, title, body, thread, approval_status, generation_status, revision, warnings,
                  media_asset_ids, updated_at`,
      [
        session.workspaceId,
        id,
        next.title,
        next.body,
        JSON.stringify(next.thread.map((text) => ({ text }))),
        next.status,
        JSON.stringify(warnings),
        JSON.stringify(next.media),
      ],
    )
    await writeAuditLog(tx, {
      workspaceId: session.workspaceId,
      userId: session.userId,
      action: `draft.${PAST[input.action]}`,
      resourceType: 'draft',
      resourceId: id,
      details: {
        from: draft.approval_status,
        to: next.status,
        revision: draft.revision + 1,
        ...(input.action === 'reject' && input.reason ? { reason: input.reason } : {}),
        ...(input.action === 'media' ? { media: next.media } : {}),
      },
    })
    return { status: 200, body: { draft: updated } }
  })

  if (input.action === 'approve' && result.status === 200 && deps.enqueue) {
    const approved = (result.body as { draft: { revision: number } }).draft
    try {
      await deps.enqueue({
        topic: TOPICS.draftApproved,
        data: { workspaceId: session.workspaceId, draftId: id, revision: approved.revision },
      })
    } catch (err) {
      // The approval stands; approving again after a reopen retries the sync.
      deps.onEnqueueError?.(err)
    }
  }
  return result
}

const PAST: Record<DraftAction['action'], string> = {
  edit: 'edited',
  approve: 'approved',
  reject: 'rejected',
  reopen: 'reopened',
  media: 'media_changed',
}

const platformLabel = (platform: string) => (platform === 'x' ? 'X' : platform.charAt(0).toUpperCase() + platform.slice(1))
