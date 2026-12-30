import type { Metadata } from 'next'
import Link from 'next/link'
import { Icon } from '@/components/icons'
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, FilterBar, PageHeader, PlatformChip, SearchInput, SegmentedLinks, Select, buttonClass, cx } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { campaignStatus, dateRange, platformName, relativeTime } from '@/lib/format'
import type { CampaignList } from '@/lib/types'

export const metadata: Metadata = { title: 'Campaigns' }

type Search = { status?: string; category?: string; search?: string }

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const filters = await searchParams
  const query = new URLSearchParams()
  for (const key of ['status', 'category', 'search'] as const) {
    const value = typeof filters[key] === 'string' ? filters[key].trim() : ''
    if (value) query.set(key, value)
  }
  const filtered = query.size > 0
  const res = await apiRequest<CampaignList>(`/api/campaigns${filtered ? `?${query}` : ''}`)
  // Status tabs keep the other filters.
  const statusHref = (status: string) => {
    const next = new URLSearchParams(query)
    if (status) next.set('status', status)
    else next.delete('status')
    return next.size > 0 ? `/campaigns?${next}` : '/campaigns'
  }
  const currentStatus = query.get('status') ?? ''

  return (
    <>
      <PageHeader
        eyebrow="Library"
        title="Campaigns"
        description="Group sources and drafts around a launch, an event or a theme."
        action={
          <ButtonLink href="/campaigns/new" icon="plus">
            New campaign
          </ButtonLink>
        }
      />

      {!res.ok ? (
        <Alert title="Campaigns could not be loaded">{res.error}</Alert>
      ) : (
        <>
          <SegmentedLinks
            label="Campaign status"
            className="mb-4 max-w-full overflow-x-auto"
            items={[{ href: statusHref(''), label: 'All', current: currentStatus === '' }].concat(
              Object.entries(campaignStatus).map(([value, s]) => ({ href: statusHref(value), label: s.label, current: currentStatus === value })),
            )}
          />
          <FilterBar action="/campaigns" label="Filter campaigns">
            {currentStatus && <input type="hidden" name="status" value={currentStatus} />}
            <SearchInput label="Search campaigns" name="search" placeholder="Search title or description" defaultValue={query.get('search') ?? ''} maxLength={100} />
            {res.data.categories.length > 1 && (
              <label>
                <span className="sr-only">Category</span>
                <Select name="category" defaultValue={query.get('category') ?? ''} className="w-44">
                  <option value="">Any category</option>
                  {res.data.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <Button type="submit" variant="secondary" icon="funnel">
              Filter
            </Button>
            {filtered && (
              <Link href="/campaigns" className={buttonClass({ variant: 'ghost' })}>
                Clear
              </Link>
            )}
          </FilterBar>

          {res.data.campaigns.length === 0 ? (
            <Card>
              <EmptyState
                icon={filtered ? 'search' : 'campaigns'}
                title={filtered ? 'No campaigns match these filters' : 'No campaigns yet'}
                action={
                  filtered ? (
                    <ButtonLink href="/campaigns" variant="secondary" size="sm">
                      Show all campaigns
                    </ButtonLink>
                  ) : (
                    <ButtonLink href="/campaigns/new" icon="plus" size="sm">
                      Create a campaign
                    </ButtonLink>
                  )
                }
              >
                {filtered ? 'Try another search, or clear the filters.' : 'A campaign keeps related sources and drafts together, with dates and objectives.'}
              </EmptyState>
            </Card>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {res.data.campaigns.map((c) => {
                const status = campaignStatus[c.status] ?? { label: c.status, tone: 'neutral' as const }
                return (
                  <li key={c.id}>
                    <Link
                      href={`/campaigns/${c.id}`}
                      className={cx(
                        'group flex h-full flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-card transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-ink/15 hover:shadow-raised',
                        c.status === 'archived' && 'opacity-75',
                      )}
                    >
                      <div className="flex-1 px-6 pt-5 pb-5">
                        <div className="flex items-center justify-between gap-3">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <span className="text-xs text-subtle">Updated {relativeTime(c.updated_at)}</span>
                        </div>
                        <h2 className="mt-4 text-lg font-semibold tracking-[-0.025em] text-ink">{c.title}</h2>
                        <p className="mt-0.5 text-[0.8125rem] text-muted">{c.category}</p>
                        {c.description && <p className="mt-2.5 line-clamp-2 text-[0.8125rem] leading-relaxed text-muted">{c.description}</p>}
                        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem] text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <Icon name="calendar" size={14} className="text-subtle" />
                            {dateRange(c.start_date, c.end_date)}
                          </span>
                          {c.target_platforms.length > 0 && (
                            <span className="inline-flex flex-wrap items-center gap-1.5" aria-label={`Platforms: ${c.target_platforms.map(platformName).join(', ')}`}>
                              {c.target_platforms.map((p) => (
                                <PlatformChip key={p} platform={p} label={platformName(p)} />
                              ))}
                            </span>
                          )}
                        </div>
                      </div>
                      <dl className="grid grid-cols-3 gap-2 px-3 pb-3">
                        <div className="rounded-[1rem] bg-raised px-3 py-3">
                          <dt className="text-xs text-muted">Sources</dt>
                          <dd className="mt-0.5 text-xl font-semibold tracking-[-0.03em] text-ink tabular-nums">{c.material_count}</dd>
                        </div>
                        <div className="rounded-[1rem] bg-raised px-3 py-3">
                          <dt className="text-xs text-muted">Drafts</dt>
                          <dd className="mt-0.5 text-xl font-semibold tracking-[-0.03em] text-ink tabular-nums">{c.draft_count}</dd>
                        </div>
                        <div className={cx('rounded-[1rem] px-3 py-3', c.awaiting_approval_count > 0 ? 'bg-warning-soft' : 'bg-raised')}>
                          <dt className="text-xs text-muted">To review</dt>
                          <dd className={cx('mt-0.5 text-xl font-semibold tracking-[-0.03em] tabular-nums', c.awaiting_approval_count > 0 ? 'text-warning' : 'text-ink')}>
                            {c.awaiting_approval_count}
                          </dd>
                        </div>
                      </dl>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </>
  )
}
