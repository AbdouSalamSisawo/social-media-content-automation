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
        <p className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-raised px-3.5 text-[0.8125rem] text-muted">
          <Icon name="pencil" size={14} />
          Editing. Your text replaces the AI draft once you save.
        </p>
        {state.error && <Alert>{state.error}</Alert>}
        <ol className="space-y-3">
          {posts.map((text, i) => {
            const n = count(text)
            return (
              <li key={i} className="rounded-card border border-line bg-raised p-3 sm:p-4">
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor={`post-${draft.id}-${i}`} className="text-[0.8125rem] font-medium text-ink">
                    {isX ? `Post ${i + 1}` : 'Post'}
                  </label>
                  {isX && posts.length > 1 && (
                    <button
                      type="button"
                      className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs text-muted hover:bg-danger-soft hover:text-danger"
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
                  className={cx('text-[0.9375rem] leading-[1.65]', isX ? 'min-h-24' : 'min-h-72')}
                  invalid={limit !== null && n > limit}
                  required
                />
                {limit !== null && (
                  <div className="mt-2 flex justify-end">
                    <Counter n={n} limit={limit} />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
        {isX && posts.length < 50 && (
          <Button type="button" variant="secondary" size="sm" icon="plus" onClick={() => setPosts([...posts, ''])}>
            Add post
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-1">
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
        <form action={action} className="flex flex-wrap items-center gap-1.5 rounded-[1.5rem] border border-line bg-raised p-1.5 sm:rounded-full">
          <input type="hidden" name="revision" value={draft.revision} />
          {(status === 'awaiting_approval' || status === 'draft') && (
            <>
              <Button
                type="submit"
                name="action"
                value="approve"
                variant="lime"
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
          <span className="ml-auto px-3 text-xs text-subtle tabular-nums">Revision {draft.revision}</span>
        </form>
      )}
    </div>
  )
}

/** The length against the platform limit: green within it, amber near it, red over it. */
function Counter({ n, limit }: { n: number; limit: number }) {
  const over = n > limit
  const near = !over && n > limit * 0.9
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tabular-nums',
        over ? 'border-[#f7b9c6] bg-danger-soft text-danger' : near ? 'border-[#f2c98a] bg-warning-soft text-warning' : 'border-lime/50 bg-accent-soft text-accent-strong',
      )}
    >
      {over ? <Icon name="alert" size={12} /> : <span aria-hidden className={cx('size-1.5 rounded-full', near ? 'bg-[#e08a12]' : 'bg-lime-deep')} />}
      {n.toLocaleString('en')} / {limit.toLocaleString('en')}
      {over && <span className="sr-only">, over the limit</span>}
    </span>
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
    <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-ink font-semibold text-lime', small ? 'size-9 text-[0.6875rem]' : 'size-11 text-xs')}>
      {initials || '?'}
    </span>
  )
}

function LinkedInPreview({ text, author, limit }: { text: string; author: string; limit: number | null }) {
  return (
    <div className="rounded-card border border-line bg-surface shadow-card">
      <div className="flex items-center gap-3 px-5 pt-5">
        <Avatar name={author} />
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-semibold text-ink">{author}</p>
          <p className="text-xs text-subtle">Preview of the LinkedIn post</p>
        </div>
      </div>
      <p className="px-5 py-4 text-[0.9375rem] leading-[1.7] whitespace-pre-wrap text-ink">{text}</p>
      {limit !== null && (
        <div className="flex justify-end border-t border-line px-5 py-3">
          <Counter n={count(text)} limit={limit} />
        </div>
      )}
    </div>
  )
}

/** A thread as separate post cards, joined by a line, each with its own length. */
function XPreview({ posts, author }: { posts: string[]; author: string }) {
  return (
    <ol className="space-y-2.5">
      {posts.map((text, i) => {
        const last = i === posts.length - 1
        return (
          <li key={i} className="relative">
            {!last && <span aria-hidden className="absolute top-[3.75rem] -bottom-2.5 left-[2.3rem] w-0.5 rounded-full bg-line-strong/70" />}
            <div className="flex gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
              <Avatar name={author} small />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-ink">{author}</span>
                  <span className="text-xs text-subtle tabular-nums">
                    {i + 1} of {posts.length}
                  </span>
                </p>
                <p className="mt-1 text-[0.9375rem] leading-[1.6] whitespace-pre-wrap text-ink">{text}</p>
                <div className="mt-3 flex justify-end">
                  <Counter n={count(text)} limit={LIMITS.x} />
                </div>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
