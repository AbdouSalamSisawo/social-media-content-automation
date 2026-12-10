import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteCampaign, setCampaignStatus } from '../../../actions'
import { Alert, Badge, Button, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import {
  approvalStatus,
  campaignStatus,
  dateRange,
  formatDateTime,
  materialStatus,
  platformName,
  relativeTime,
  sourceTypeName,
} from '@/lib/format'
import { requireSession } from '@/lib/session'
import type { CampaignDetail, CampaignStatus } from '@/lib/types'

export const metadata: Metadata = { title: 'Campaign' }

/** The status changes offered from each status. */
const NEXT_STATUS: Record<CampaignStatus, Array<{ status: CampaignStatus; label: string }>> = {
  draft: [{ status: 'active', label: 'Start campaign' }],
  active: [{ status: 'completed', label: 'Mark completed' }],
  completed: [{ status: 'active', label: 'Reopen' }],
  archived: [{ status: 'draft', label: 'Restore' }],
}

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const [{ id }, { error }, user] = await Promise.all([params, searchParams, requireSession()])
  const res = await apiRequest<CampaignDetail>(`/api/campaigns/${encodeURIComponent(id)}`)
  if (!res.ok && res.status === 404) notFound()
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Campaign" />
        <Alert title="This campaign could not be loaded">{res.error}</Alert>
      </>
    )
  }

  const { campaign, materials, drafts } = res.data
  const status = campaignStatus[campaign.status] ?? { label: campaign.status, tone: 'neutral' as const }
  const canEdit = user.role !== 'viewer'
  const canDelete = user.role === 'owner' || user.role === 'admin'

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/campaigns" className="text-muted hover:text-ink">
          ← Campaigns
        </Link>
      </p>
      <PageHeader
        title={campaign.title}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>{campaign.category}</span>
            <span>{dateRange(campaign.start_date, campaign.end_date)}</span>
          </span>
        }
        action={
          canEdit && (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/create?campaign=${campaign.id}`}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong"
              >
                Add source
              </Link>
              <Link
                href={`/campaigns/${campaign.id}/edit`}
                className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-sunken"
              >
                Edit
              </Link>
            </div>
          )
        }
      />

      {error && (
        <div className="mb-6">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Sources" description="Material the drafts in this campaign are written from" />
            {materials.length === 0 ? (
              <EmptyState title="No sources yet">
                {canEdit && (
                  <Link href={`/create?campaign=${campaign.id}`} className="text-accent hover:underline">
                    Add a link or text
                  </Link>
                )}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {materials.map((m) => {
                  const ms = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                  return (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{m.title || m.source_url || 'Untitled'}</p>
                          <p className="truncate text-xs text-muted">
                            {sourceTypeName(m.source_type)} · {relativeTime(m.created_at)}
                            {m.error_message ? ` · ${m.error_message}` : ''}
                          </p>
                        </div>
                        <Badge tone={ms.tone}>{ms.label}</Badge>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Drafts" description={`${campaign.draft_count} in total, ${campaign.awaiting_approval_count} waiting for review`} />
            {drafts.length === 0 ? (
              <EmptyState title="No drafts yet">Drafts appear here once a source has been processed.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {drafts.map((d) => {
                  const as = approvalStatus[d.approval_status] ?? { label: d.approval_status, tone: 'neutral' as const }
                  const body = (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-muted">
                          {platformName(d.platform)} · {relativeTime(d.updated_at)}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-ink">
                          {d.generation_status === 'generating' ? 'Writing…' : d.preview || d.title || 'Empty draft'}
                        </p>
                      </div>
                      <Badge tone={d.generation_status === 'failed' ? 'danger' : as.tone}>
                        {d.generation_status === 'failed' ? 'Generation failed' : as.label}
                      </Badge>
                    </>
                  )
                  return (
                    <li key={d.id}>
                      {d.material_id ? (
                        <Link href={`/materials/${d.material_id}`} className="flex items-start gap-4 px-5 py-3 hover:bg-canvas">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-start gap-4 px-5 py-3">{body}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6 self-start">
          <Card>
            <CardHeader title="About" />
            <div className="space-y-4 px-5 py-4 text-sm">
              {campaign.description ? (
                <p className="whitespace-pre-line text-ink">{campaign.description}</p>
              ) : (
                <p className="text-muted">No description.</p>
              )}
              {campaign.objectives.length > 0 && (
                <div>
                  <h3 className="text-xs font-medium text-muted">Objectives</h3>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
                    {campaign.objectives.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <h3 className="text-xs font-medium text-muted">Platforms</h3>
                <p className="mt-1 text-ink">
                  {campaign.target_platforms.length ? campaign.target_platforms.map(platformName).join(', ') : 'None chosen'}
                </p>
              </div>
              <p className="text-xs text-muted">Last changed {formatDateTime(campaign.updated_at, user.timezone)}</p>
            </div>
          </Card>

          {canEdit && (
            <Card>
              <CardHeader title="Status" />
              <div className="flex flex-wrap gap-2 px-5 py-4">
                {NEXT_STATUS[campaign.status].map((next) => (
                  <form key={next.status} action={setCampaignStatus.bind(null, campaign.id, next.status)}>
                    <Button type="submit" variant="secondary">
                      {next.label}
                    </Button>
                  </form>
                ))}
                {campaign.status !== 'archived' && (
                  <form action={setCampaignStatus.bind(null, campaign.id, 'archived')}>
                    <Button type="submit" variant="ghost">
                      Archive
                    </Button>
                  </form>
                )}
              </div>
              {canDelete && (
                <details className="border-t border-line px-5 py-3 text-sm">
                  <summary className="cursor-pointer text-muted hover:text-danger">Delete campaign</summary>
                  <p className="mt-2 text-muted">
                    The campaign is removed. Its sources and drafts are kept and become unassigned.
                  </p>
                  <form action={deleteCampaign.bind(null, campaign.id)} className="mt-3">
                    <Button type="submit" className="bg-danger hover:bg-danger/90">
                      Delete permanently
                    </Button>
                  </form>
                </details>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
