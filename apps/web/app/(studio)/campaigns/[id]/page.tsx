import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteCampaign, setCampaignStatus } from '../../../actions'
import { Icon } from '@/components/icons'
import { Alert, Badge, Button, ButtonLink, Card, CardHeader, EmptyState, IconTile, Meta, PageHeader, PlatformBadge, SourceTile } from '@/components/ui'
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
        <PageHeader title="Campaign" back={{ href: '/campaigns', label: 'Campaigns' }} />
        <Alert title="This campaign could not be loaded">{res.error}</Alert>
      </>
    )
  }

  const { campaign, materials, drafts } = res.data
  const status = campaignStatus[campaign.status] ?? { label: campaign.status, tone: 'neutral' as const }
  const canEdit = user.role !== 'viewer'
  const canDelete = user.role === 'owner' || user.role === 'admin'
  const approved = drafts.filter((d) => d.approval_status === 'approved').length

  return (
    <>
      <PageHeader
        back={{ href: '/campaigns', label: 'Campaigns' }}
        leading={<IconTile name="campaigns" tone="accent" size="lg" />}
        title={campaign.title}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>{campaign.category}</span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="calendar" size={14} className="text-subtle" />
              {dateRange(campaign.start_date, campaign.end_date)}
            </span>
          </span>
        }
        action={
          canEdit && (
            <>
              <ButtonLink href={`/campaigns/${campaign.id}/edit`} variant="secondary" icon="pencil">
                Edit
              </ButtonLink>
              <ButtonLink href={`/create?campaign=${campaign.id}`} icon="plus">
                Add source
              </ButtonLink>
            </>
          )
        }
      />

      {error && (
        <div className="mb-6">
          <Alert>{error}</Alert>
        </div>
      )}

      {/* The campaign's progress, from its own counts. */}
      <dl className="mb-6 grid grid-cols-2 overflow-hidden rounded-card border border-line bg-surface shadow-card sm:grid-cols-4">
        {[
          { label: 'Sources', value: campaign.material_count },
          { label: 'Drafts', value: campaign.draft_count },
          { label: 'Waiting for review', value: campaign.awaiting_approval_count, attention: campaign.awaiting_approval_count > 0 },
          { label: 'Approved', value: approved },
        ].map((s, i) => (
          <div key={s.label} className={`px-5 py-4 ${i > 0 ? 'sm:border-l' : ''} ${i % 2 ? 'border-l' : ''} ${i > 1 ? 'border-t sm:border-t-0' : ''} border-line`}>
            <dt className="text-[0.8125rem] text-muted">{s.label}</dt>
            <dd className={`mt-0.5 text-2xl font-semibold tracking-[-0.02em] tabular-nums ${s.attention ? 'text-warning' : 'text-ink'}`}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader icon="sources" title="Sources" description="What the drafts in this campaign are written from" />
            {materials.length === 0 ? (
              <EmptyState
                icon="sources"
                title="No sources yet"
                compact
                action={
                  canEdit && (
                    <ButtonLink href={`/create?campaign=${campaign.id}`} icon="plus" size="sm">
                      Add a source
                    </ButtonLink>
                  )
                }
              >
                Add a link, text, a PDF or a video to write drafts for this campaign.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {materials.map((m) => {
                  const ms = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                  return (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} className="flex items-center gap-3.5 px-5 py-3 transition-colors hover:bg-raised">
                        <SourceTile type={m.source_type} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{m.title || m.source_url || 'Untitled'}</p>
                          <Meta className="mt-0.5">
                            <span>{sourceTypeName(m.source_type)}</span>
                            <span>{relativeTime(m.created_at)}</span>
                            {m.error_message && <span className="truncate text-danger">{m.error_message}</span>}
                          </Meta>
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
            <CardHeader
              icon="sparkles"
              title="Drafts"
              description={`${campaign.draft_count} in total, ${campaign.awaiting_approval_count} waiting for review`}
            />
            {drafts.length === 0 ? (
              <EmptyState icon="sparkles" title="No drafts yet" compact>
                Drafts appear here once a source has been processed.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {drafts.map((d) => {
                  const as = approvalStatus[d.approval_status] ?? { label: d.approval_status, tone: 'neutral' as const }
                  const body = (
                    <>
                      <PlatformBadge platform={d.platform} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.8125rem] font-medium text-ink">
                          {d.platform === 'x' ? 'X thread' : `${platformName(d.platform)} post`}
                          <span className="ml-2 font-normal text-subtle">{relativeTime(d.updated_at)}</span>
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-muted">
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
                        <Link href={`/materials/${d.material_id}`} className="flex items-start gap-3.5 px-5 py-3.5 transition-colors hover:bg-raised">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-start gap-3.5 px-5 py-3.5">{body}</div>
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
            <CardHeader icon="target" title="Brief" />
            <div className="space-y-5 px-5 py-4 text-sm">
              {campaign.description ? (
                <p className="leading-relaxed whitespace-pre-line text-ink">{campaign.description}</p>
              ) : (
                <p className="text-muted">No description yet.</p>
              )}
              {campaign.objectives.length > 0 && (
                <div>
                  <h3 className="text-[0.8125rem] font-medium text-muted">Objectives</h3>
                  <ul className="mt-2 space-y-1.5">
                    {campaign.objectives.map((o, i) => (
                      <li key={i} className="flex gap-2 text-ink">
                        <Icon name="check" size={15} className="mt-0.5 text-accent" />
                        {o}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <h3 className="text-[0.8125rem] font-medium text-muted">Platforms</h3>
                {campaign.target_platforms.length ? (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {campaign.target_platforms.map((p) => (
                      <li key={p} className="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-2.5 pl-0.5 text-[0.8125rem] text-ink">
                        <PlatformBadge platform={p} size="sm" />
                        {platformName(p)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-ink">None chosen</p>
                )}
              </div>
              <p className="text-xs text-subtle">Last changed {formatDateTime(campaign.updated_at, user.timezone)}</p>
            </div>
          </Card>

          {canEdit && (
            <Card>
              <CardHeader icon="refresh" title="Status" description={`Now ${status.label.toLowerCase()}`} />
              <div className="flex flex-wrap gap-2 px-5 py-4">
                {NEXT_STATUS[campaign.status].map((next) => (
                  <form key={next.status} action={setCampaignStatus.bind(null, campaign.id, next.status)}>
                    <Button type="submit" variant="secondary" size="sm">
                      {next.label}
                    </Button>
                  </form>
                ))}
                {campaign.status !== 'archived' && (
                  <form action={setCampaignStatus.bind(null, campaign.id, 'archived')}>
                    <Button type="submit" variant="ghost" size="sm" icon="archive">
                      Archive
                    </Button>
                  </form>
                )}
              </div>
              {canDelete && (
                <details className="group border-t border-line px-5 py-3 text-sm">
                  <summary className="flex cursor-pointer list-none items-center gap-2 rounded-control text-[0.8125rem] font-medium text-muted hover:text-danger">
                    <Icon name="trash" size={14} />
                    Delete campaign
                    <Icon name="chevronDown" size={14} className="ml-auto transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
                    The campaign is removed. Its sources and drafts are kept and become unassigned.
                  </p>
                  <form action={deleteCampaign.bind(null, campaign.id)} className="mt-3">
                    <Button type="submit" variant="danger" size="sm" icon="trash">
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
