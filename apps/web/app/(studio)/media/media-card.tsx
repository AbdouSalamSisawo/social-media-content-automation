'use client'

import { useActionState, useState, useTransition } from 'react'
import { deleteMediaAsset, reorderMediaAssets, setMediaStatus, updateMediaAsset, type ReviewState } from '../../actions'
import { Icon } from '@/components/icons'
import { Alert, Button, Select, Textarea, cx } from '@/components/ui'
import { formatBytes } from '@/lib/format'
import type { MediaAsset } from '@/lib/types'

export function MediaCard({
  asset,
  campaigns,
  campaignTitle,
  order,
  index,
}: {
  asset: MediaAsset
  campaigns: Array<{ id: string; title: string }>
  campaignTitle: string | null
  /** Every id in display order when this view may be reordered, else null. */
  order: string[] | null
  index: number
}) {
  const [state, save, saving] = useActionState<ReviewState, FormData>(updateMediaAsset.bind(null, asset.id), {})
  const [moveError, setMoveError] = useState<string>()
  const [busy, startTransition] = useTransition()
  const [editing, setEditing] = useState(!asset.alt_text)
  const archived = asset.status === 'archived'

  const move = (by: -1 | 1) => {
    if (!order) return
    const next = [...order]
    next.splice(index + by, 0, ...next.splice(index, 1))
    startTransition(async () => setMoveError((await reorderMediaAssets(next)).error))
  }

  return (
    <li className="group/card relative flex flex-col rounded-[1.5rem] border border-line bg-surface p-2 shadow-card transition-shadow hover:shadow-raised">
      <div className="relative overflow-hidden rounded-[1.125rem]">
        <a
          href={`/media-file/${asset.id}`}
          target="_blank"
          rel="noreferrer"
          className="block aspect-[4/3] overflow-hidden bg-[repeating-conic-gradient(var(--color-sunken)_0_25%,var(--color-raised)_0_50%)] bg-[length:16px_16px]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- served by our own session-checked route */}
          <img src={`/media-file/${asset.id}`} alt={asset.alt_text} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-[1.02]" />
          <span className="sr-only">Open {asset.file_name} full size</span>
        </a>
        <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between gap-2">
          {order ? (
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink/85 px-1.5 text-[0.6875rem] font-semibold text-lime tabular-nums backdrop-blur-sm">
              {index + 1}
            </span>
          ) : (
            <span />
          )}
          {!asset.alt_text && (
            <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[#f2c98a] bg-warning-soft px-2 text-xs font-medium text-warning shadow-sm">
              <Icon name="warning" size={12} />
              No alt text
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-2 pt-3 pb-1">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink" title={asset.file_name}>
            {asset.file_name}
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-muted tabular-nums">
            {asset.width && asset.height ? <span>{`${asset.width}×${asset.height}`}</span> : null}
            <span>{formatBytes(asset.byte_size)}</span>
          </p>
          {(campaignTitle || asset.is_ai_generated || archived) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {campaignTitle && (
                <span className="inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-full border border-lime/50 bg-accent-soft px-2.5 text-xs font-medium text-accent-strong">
                  <Icon name="campaigns" size={12} />
                  <span className="truncate">{campaignTitle}</span>
                </span>
              )}
              {asset.is_ai_generated && (
                <span className="inline-flex h-6 items-center rounded-full border border-[#d6d7f5] bg-ai-soft px-2.5 text-xs font-medium text-ai">AI-generated</span>
              )}
              {archived && <span className="inline-flex h-6 items-center rounded-full border border-line bg-raised px-2.5 text-xs font-medium text-muted">Archived</span>}
            </div>
          )}
          {asset.alt_text && !editing && <p className="mt-2 line-clamp-2 text-[0.8125rem] leading-relaxed text-ink/80">{asset.alt_text}</p>}
        </div>

        {editing ? (
          <form action={save} className="space-y-2 rounded-card bg-raised p-3 ring-1 ring-line">
            <label className="block text-xs font-medium text-ink" htmlFor={`alt-${asset.id}`}>
              Alt text
            </label>
            <Textarea
              id={`alt-${asset.id}`}
              name="altText"
              rows={2}
              maxLength={1000}
              defaultValue={asset.alt_text}
              placeholder="Describe the image for people using screen readers"
              className="min-h-16 text-[0.8125rem]"
            />
            <label className="block text-xs font-medium text-ink" htmlFor={`cmp-${asset.id}`}>
              Campaign
            </label>
            <Select id={`cmp-${asset.id}`} name="campaignId" defaultValue={asset.campaign_id ?? ''}>
              <option value="">No campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
            {state.error && <Alert>{state.error}</Alert>}
            <div className="flex gap-2 pt-1">
              <Button type="submit" size="sm" disabled={saving} className="flex-1">
                {saving ? 'Saving…' : 'Save'}
              </Button>
              {asset.alt_text && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        ) : (
          <Button type="button" variant="secondary" size="sm" icon="pencil" onClick={() => setEditing(true)} className="self-start">
            Edit details
          </Button>
        )}

        {moveError && <Alert>{moveError}</Alert>}
        <div className="mt-auto flex flex-wrap items-center gap-0.5 border-t border-line pt-2">
          {order && (
            <>
              <IconButton icon="chevronLeft" label={`Move ${asset.file_name} earlier`} disabled={busy || index === 0} onClick={() => move(-1)} />
              <IconButton icon="chevronRight" label={`Move ${asset.file_name} later`} disabled={busy || index === order.length - 1} onClick={() => move(1)} />
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={archived ? 'restore' : 'archive'}
            disabled={busy}
            onClick={() => startTransition(() => setMediaStatus(asset.id, archived ? 'active' : 'archived'))}
          >
            {archived ? 'Restore' : 'Archive'}
          </Button>
          <details className="group/del ml-auto">
            <summary
              className="grid size-8 cursor-pointer list-none place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger group-open/del:bg-danger-soft group-open/del:text-danger"
              title="Delete"
            >
              <Icon name="trash" size={15} aria-label={`Delete ${asset.file_name}`} />
            </summary>
            <div className="absolute right-2 left-2 z-10 mt-2 space-y-2 rounded-card border border-line bg-surface p-3 text-[0.8125rem] shadow-raised">
              <p className="text-ink">Delete this image for good?</p>
              <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => startTransition(() => deleteMediaAsset(asset.id))} className="w-full">
                Delete image
              </Button>
            </div>
          </details>
        </div>
      </div>
    </li>
  )
}

function IconButton({ icon, label, disabled, onClick }: { icon: 'chevronLeft' | 'chevronRight'; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx('grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent')}
    >
      <Icon name={icon} size={16} />
    </button>
  )
}
