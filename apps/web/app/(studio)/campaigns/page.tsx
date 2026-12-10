import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Badge, Button, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui'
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

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Group sources and drafts around a launch, an event or a theme."
        action={
          <Link href="/campaigns/new" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong">
            New campaign
          </Link>
        }
      />

      {!res.ok ? (
        <Alert title="Campaigns could not be loaded">{res.error}</Alert>
      ) : (
        <>
          <form role="search" className="mb-4 flex flex-wrap items-end gap-2" action="/campaigns">
            <label className="min-w-48 flex-1">
              <span className="sr-only">Search campaigns</span>
              <Input name="search" type="search" placeholder="Search title or description" defaultValue={query.get('search') ?? ''} maxLength={100} />
            </label>
            <label>
              <span className="sr-only">Status</span>
              <Select name="status" defaultValue={query.get('status') ?? ''}>
                <option value="">Any status</option>
                {Object.entries(campaignStatus).map(([value, s]) => (
                  <option key={value} value={value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
            {res.data.categories.length > 1 && (
              <label>
                <span className="sr-only">Category</span>
                <Select name="category" defaultValue={query.get('category') ?? ''}>
                  <option value="">Any category</option>
                  {res.data.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <Button type="submit" variant="secondary">
              Filter
            </Button>
            {filtered && (
              <Link href="/campaigns" className="px-2 py-2 text-sm text-muted hover:text-ink">
                Clear
              </Link>
            )}
          </form>

          <Card>
            {res.data.campaigns.length === 0 ? (
              <EmptyState title={filtered ? 'No campaigns match these filters' : 'No campaigns yet'}>
                {filtered ? (
                  <Link href="/campaigns" className="text-accent hover:underline">
                    Show all campaigns
                  </Link>
                ) : (
                  <>
                    <Link href="/campaigns/new" className="text-accent hover:underline">
                      Create a campaign
                    </Link>{' '}
                    to keep related sources and drafts together.
                  </>
                )}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {res.data.campaigns.map((c) => {
                  const status = campaignStatus[c.status] ?? { label: c.status, tone: 'neutral' as const }
                  return (
                    <li key={c.id}>
                      <Link href={`/campaigns/${c.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 hover:bg-canvas">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">{c.title}</span>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {c.category} · {dateRange(c.start_date, c.end_date)}
                            {c.target_platforms.length > 0 && ` · ${c.target_platforms.map(platformName).join(', ')}`}
                          </p>
                        </div>
                        <dl className="flex gap-5 text-right text-xs text-muted">
                          <div>
                            <dt>Sources</dt>
                            <dd className="text-sm font-medium text-ink tabular-nums">{c.material_count}</dd>
                          </div>
                          <div>
                            <dt>Drafts</dt>
                            <dd className="text-sm font-medium text-ink tabular-nums">{c.draft_count}</dd>
                          </div>
                          <div>
                            <dt>To review</dt>
                            <dd className={`text-sm font-medium tabular-nums ${c.awaiting_approval_count > 0 ? 'text-warning' : 'text-ink'}`}>
                              {c.awaiting_approval_count}
                            </dd>
                          </div>
                          <div className="hidden sm:block">
                            <dt>Updated</dt>
                            <dd className="text-sm text-ink">{relativeTime(c.updated_at)}</dd>
                          </div>
                        </dl>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  )
}
