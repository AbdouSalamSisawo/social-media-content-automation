'use client'

import { useActionState, useState, type ReactNode } from 'react'
import { reviewDraft, type ReviewState } from '../../../actions'
import { Icon } from '@/components/icons'
import { Alert, Button, Textarea, cx } from '@/components/ui'
import type { Draft } from '@/lib/types'

const LIMITS = { x: 280, linkedin: 3000 } as const
const count = (text: string) => [...text].length

/** Shows a generated draft as it will read on its platform, with its review actions, and edits it in place. */
export function DraftReview({
  draft,
  materialId,
  canEdit,
  author,
  images,
}: {
  draft: Draft
  materialId: string
  canEdit: boolean
  author: string
  /** The images posted with the draft, shown under the post. */
  images?: ReactNode
}) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(reviewDraft.bind(null, draft.id, materialId), {})
  const [editing, setEditing] = useState(false)
  const isX = draft.platform === 'x'
  const limit = isX ? LIMITS.x : draft.platform === 'linkedin' ? LIMITS.linkedin : null
  const initialPosts = isX && draft.thread.length ? draft.thread.map((p) => p.text) : [draft.body]
  const [posts, setPosts] = useState(initialPosts)
  const status = draft.approval_status

  if (editing) {
    return (
      <form action={action} className="space-y-4">
        <input type="hidden" name="revision" value={draft.revision} />
        <p className="flex items-center gap-2 text-[0.8125rem] text-muted">
          <Icon name="pencil" size={14} />
          Editing. Your text replaces the AI draft once you save.
        </p>
        {state.error && <Alert>{state.error}</Alert>}
        <ol className="space-y-3">
          {posts.map((text, i) => {
            const n = count(text)
            return (
              <li key={i}>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor={`post-${draft.id}-${i}`} className="text-[0.8125rem] font-medium text-ink">
                    {isX ? `Post ${i + 1}` : 'Post'}
                  </label>
                  {isX && posts.length > 1 && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 text-xs text-muted hover:bg-danger-soft hover:text-danger"
                      onClick={() => setPosts(posts.filter((_, j) => j !== i))}
                    >
                      <Icon name="trash" size={12} />
                      Remove
                    </button>
                  )}
                </div>
                <Textarea
                  id={`post-${draft.id}-${i}`}
                  name={isX ? 'post' : 'body'}
                  value={text}
                  onChange={(e) => setPosts(posts.map((p, j) => (j === i ? e.target.value : p)))}
                  className={isX ? 'min-h-24' : 'min-h-72'}
                  invalid={limit !== null && n > limit}
                  required
                />
                {limit !== null && <Counter n={n} limit={limit} />}
              </li>
            )
          })}
        </ol>
        {isX && posts.length < 50 && (
          <Button type="button" variant="secondary" size="sm" icon="plus" onClick={() => setPosts([...posts, ''])}>
            Add post
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button type="submit" name="action" value="edit" disabled={pending} icon={pending ? 'loader' : 'check'}>
            {pending ? 'Saving…' : 'Save changes'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setPosts(initialPosts)
              setEditing(false)
            }}
          >
            Cancel
          </Button>
          {status === 'approved' && <p className="text-xs text-muted">Saving sends the draft back for approval.</p>}
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-4">
      {isX ? <XPreview posts={initialPosts} author={author} /> : <LinkedInPreview text={initialPosts[0] ?? ''} author={author} limit={limit} />}
      {images}

      {state.error && <Alert>{state.error}</Alert>}

      {canEdit && (
        <form action={action} className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <input type="hidden" name="revision" value={draft.revision} />
          {(status === 'awaiting_approval' || status === 'draft') && (
            <>
              <Button
                type="submit"
                name="action"
                value="approve"
                icon="check"
                disabled={pending || draft.warnings.length > 0}
                title={draft.warnings.length ? 'Fix the warnings first' : undefined}
              >
                Approve
              </Button>
              <Button type="submit" name="action" value="reject" variant="secondary" disabled={pending}>
                Reject
              </Button>
            </>
          )}
          {(status === 'approved' || status === 'rejected') && (
            <Button type="submit" name="action" value="reopen" variant="secondary" icon="undo" disabled={pending}>
              {status === 'approved' ? 'Withdraw approval' : 'Reopen for review'}
            </Button>
          )}
          {status !== 'archived' && (
            <Button type="button" variant="ghost" icon="pencil" disabled={pending} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          <span className="ml-auto text-xs text-subtle tabular-nums">Revision {draft.revision}</span>
        </form>
      )}
    </div>
  )
}

function Counter({ n, limit }: { n: number; limit: number }) {
  const over = n > limit
  return (
    <p className={cx('mt-1.5 flex items-center justify-end gap-1 text-xs tabular-nums', over ? 'text-danger' : 'text-subtle')}>
      {over && <Icon name="alert" size={12} />}
      {n.toLocaleString('en')} / {limit.toLocaleString('en')}
    </p>
  )
}

function Avatar({ name, small }: { name: string; small?: boolean }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return (
    <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-shell font-semibold text-accent-bright', small ? 'size-8 text-[0.6875rem]' : 'size-10 text-xs')}>
      {initials || '?'}
    </span>
  )
}

function LinkedInPreview({ text, author, limit }: { text: string; author: string; limit: number | null }) {
  return (
    <div className="rounded-card border border-line bg-surface">
      <div className="flex items-center gap-3 px-4 pt-4">
        <Avatar name={author} />
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-semibold text-ink">{author}</p>
          <p className="text-xs text-subtle">Preview of the LinkedIn post</p>
        </div>
      </div>
      <p className="px-4 py-3 text-[0.9375rem] leading-[1.6] whitespace-pre-wrap text-ink">{text}</p>
      {limit !== null && (
        <div className="border-t border-line px-4 py-2">
          <Counter n={count(text)} limit={limit} />
        </div>
      )}
    </div>
  )
}

function XPreview({ posts, author }: { posts: string[]; author: string }) {
  return (
    <ol className="rounded-card border border-line bg-surface px-4 pt-4 pb-1">
      {posts.map((text, i) => {
        const last = i === posts.length - 1
        return (
          <li key={i} className="relative flex gap-3 pb-4">
            {!last && <span aria-hidden className="absolute top-10 bottom-1 left-[0.9375rem] w-0.5 rounded-full bg-line" />}
            <Avatar name={author} small />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold text-ink">{author}</span>
                <span className="text-xs text-subtle tabular-nums">
                  {i + 1} of {posts.length}
                </span>
              </p>
              <p className="mt-0.5 text-[0.9375rem] leading-[1.55] whitespace-pre-wrap text-ink">{text}</p>
              <Counter n={count(text)} limit={LIMITS.x} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}
