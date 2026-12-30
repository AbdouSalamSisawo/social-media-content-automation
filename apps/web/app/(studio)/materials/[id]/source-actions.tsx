'use client'

import { useActionState } from 'react'
import { moveMaterial, retryMaterial, type ReviewState } from '../../../actions'
import { Alert, Button, Card, CardHeader, Select } from '@/components/ui'

/** Retry what failed, and file the source under a campaign. */
export function SourceActions({
  materialId,
  campaignId,
  campaigns,
  retryLabel,
}: {
  materialId: string
  campaignId: string | null
  campaigns: Array<{ id: string; title: string }>
  /** Null when there is nothing to retry. */
  retryLabel: string | null
}) {
  const [retryState, retry, retrying] = useActionState<ReviewState>(retryMaterial.bind(null, materialId), {})
  const [moveState, move, moving] = useActionState<ReviewState, FormData>(moveMaterial.bind(null, materialId), {})

  return (
    <Card className="self-start">
      <CardHeader icon="campaigns" title="Organise" />
      <div className="space-y-4 px-5 py-4">
        {retryLabel && (
          <form action={retry} className="space-y-2">
            {retryState.error && <Alert>{retryState.error}</Alert>}
            <Button type="submit" disabled={retrying} icon="refresh" className="w-full">
              {retrying ? 'Queuing…' : retryLabel}
            </Button>
          </form>
        )}
        <form action={move} className="space-y-2">
          <label htmlFor="campaignId" className="block text-[0.8125rem] font-medium text-ink">
            Campaign
          </label>
          <div className="flex gap-2">
            <Select id="campaignId" name="campaignId" defaultValue={campaignId ?? ''} className="min-w-0 flex-1">
              <option value="">No campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" disabled={moving}>
              {moving ? 'Moving…' : 'Move'}
            </Button>
          </div>
          <p className="text-xs text-muted">Its drafts move with it.</p>
          {moveState.error && <Alert>{moveState.error}</Alert>}
        </form>
      </div>
    </Card>
  )
}
