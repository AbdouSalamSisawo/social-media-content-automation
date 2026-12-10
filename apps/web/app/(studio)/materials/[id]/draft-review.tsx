'use client'

import { useActionState, useState } from 'react'
import { reviewDraft, type ReviewState } from '../../../actions'
import { Alert, Button, Textarea, cx } from '@/components/ui'
import type { Draft } from '@/lib/types'

const LIMITS = { x: 280, linkedin: 3000 } as const
const count = (text: string) => [...text].length

/** Shows a generated draft with its review actions, and edits it in place. */
export function DraftReview({ draft, materialId, canEdit }: { draft: Draft; materialId: string; canEdit: boolean }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewDraft.bind(null, draft.id, materialId), {})
  const [editing, setEditing] = useState(false)
  const isX = draft.platform === 'x'
  const limit = isX ? LIMITS.x : draft.platform === 'linkedin' ? LIMITS.linkedin : null
  const initialPosts = isX && draft.thread.length ? draft.thread.map((p) => p.text) : [draft.body]
  const [posts, setPosts] = useState(initialPosts)
  const status = draft.approval_status

  if (editing) {
    return (
      <form action={action} className="space-y-3">
        <input type="hidden" name="revision" value={draft.revision} />
        {state.error && <Alert>{state.error}</Alert>}
        <ol className="space-y-3">
          {posts.map((text, i) => {
            const n = count(text)
            return (
              <li key={i}>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor={`post-${draft.id}-${i}`} className="text-xs font-medium text-muted">
                    {isX ? `Post ${i + 1}` : 'Post'}
                  </label>
                  {isX && posts.length > 1 && (
                    <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => setPosts(posts.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  )}
                </div>
                <Textarea
                  id={`post-${draft.id}-${i}`}
                  name={isX ? 'post' : 'body'}
                  value={text}
                  onChange={(e) => setPosts(posts.map((p, j) => (j === i ? e.target.value : p)))}
                  className={isX ? 'min-h-24' : 'min-h-64'}
                  invalid={limit !== null && n > limit}
                  required
                />
                {limit !== null && (
                  <p className={cx('mt-1 text-right text-xs tabular-nums', n > limit ? 'text-danger' : 'text-subtle')}>
                    {n}/{limit}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
        {isX && posts.length < 50 && (
          <Button type="button" variant="ghost" onClick={() => setPosts([...posts, ''])}>
            Add post
          </Button>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <Button type="submit" name="action" value="edit" disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setPosts(initialPosts)
              setEditing(false)
            }}
          >
            Cancel
          </Button>
          {status === 'approved' && <p className="self-center text-xs text-muted">Saving sends the draft back for approval.</p>}
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {initialPosts.map((text, i) => {
          const n = count(text)
          return (
            <li key={i} className="rounded-lg border border-line bg-canvas px-4 py-3">
              {initialPosts.length > 1 && <p className="mb-1 text-xs font-medium text-muted">Post {i + 1}</p>}
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink">{text}</p>
              {isX && (
                <p className={cx('mt-2 text-right text-xs tabular-nums', n > LIMITS.x ? 'text-danger' : 'text-subtle')}>
                  {n}/{LIMITS.x}
                </p>
              )}
            </li>
          )
        })}
      </ol>

      {state.error && <Alert>{state.error}</Alert>}

      {canEdit && (
        <form action={action} className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <input type="hidden" name="revision" value={draft.revision} />
          {(status === 'awaiting_approval' || status === 'draft') && (
            <>
              <Button type="submit" name="action" value="approve" disabled={pending || draft.warnings.length > 0} title={draft.warnings.length ? 'Fix the warnings first' : undefined}>
                Approve
              </Button>
              <Button type="submit" name="action" value="reject" variant="secondary" disabled={pending}>
                Reject
              </Button>
            </>
          )}
          {(status === 'approved' || status === 'rejected') && (
            <Button type="submit" name="action" value="reopen" variant="secondary" disabled={pending}>
              {status === 'approved' ? 'Withdraw approval' : 'Reopen for review'}
            </Button>
          )}
          {status !== 'archived' && (
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          <span className="ml-auto text-xs text-muted">Revision {draft.revision}</span>
        </form>
      )}
    </div>
  )
}
