'use client'

import { useActionState, useState, useTransition } from 'react'
import { deleteMediaAsset, reorderMediaAssets, setMediaStatus, updateMediaAsset, type ReviewState } from '../../actions'
import { Alert, Badge, Button, Select, Textarea } from '@/components/ui'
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
  const archived = asset.status === 'archived'

  const move = (by: -1 | 1) => {
    if (!order) return
    const next = [...order]
    next.splice(index + by, 0, ...next.splice(index, 1))
    startTransition(async () => setMoveError((await reorderMediaAssets(next)).error))
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <a href={`/media-file/${asset.id}`} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-sunken">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our own session-checked route */}
        <img src={`/media-file/${asset.id}`} alt={asset.alt_text} loading="lazy" className="h-full w-full object-contain" />
      </a>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink" title={asset.file_name}>
            {asset.file_name}
          </p>
          <p className="text-xs text-muted">
            {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
            {formatBytes(asset.byte_size)}
            {campaignTitle && ` · ${campaignTitle}`}
          </p>
          {!asset.alt_text && (
            <p className="mt-1">
              <Badge tone="warning">No alt text</Badge>
            </p>
          )}
        </div>

        <form action={save} className="space-y-2">
          <label className="sr-only" htmlFor={`alt-${asset.id}`}>
            Alt text
          </label>
          <Textarea id={`alt-${asset.id}`} name="altText" rows={2} maxLength={1000} defaultValue={asset.alt_text} placeholder="Alt text" className="text-xs" />
          <label className="sr-only" htmlFor={`cmp-${asset.id}`}>
            Campaign
          </label>
          <Select id={`cmp-${asset.id}`} name="campaignId" defaultValue={asset.campaign_id ?? ''} className="text-xs">
            <option value="">No campaign</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
          {state.error && <Alert>{state.error}</Alert>}
          <Button type="submit" variant="secondary" disabled={saving} className="w-full text-xs">
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </form>

        {moveError && <Alert>{moveError}</Alert>}
        <div className="mt-auto flex flex-wrap items-center gap-1 text-xs">
          {order && (
            <>
              <Button type="button" variant="ghost" disabled={busy || index === 0} onClick={() => move(-1)} aria-label={`Move ${asset.file_name} earlier`}>
                ←
              </Button>
              <Button type="button" variant="ghost" disabled={busy || index === order.length - 1} onClick={() => move(1)} aria-label={`Move ${asset.file_name} later`}>
                →
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => startTransition(() => setMediaStatus(asset.id, archived ? 'active' : 'archived'))}
          >
            {archived ? 'Restore' : 'Archive'}
          </Button>
          <details className="ml-auto">
            <summary className="cursor-pointer list-none rounded-lg px-2 py-1.5 text-danger hover:bg-sunken">Delete</summary>
            <div className="mt-2 space-y-2 rounded-lg border border-line p-2">
              <p className="text-muted">Delete this image for good?</p>
              <Button type="button" disabled={busy} onClick={() => startTransition(() => deleteMediaAsset(asset.id))} className="w-full bg-danger text-xs">
                Delete
              </Button>
            </div>
          </details>
        </div>
      </div>
    </li>
  )
}

