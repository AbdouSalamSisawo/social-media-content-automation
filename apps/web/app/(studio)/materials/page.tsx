import type { Metadata } from 'next'
import Link from 'next/link'
import { Icon } from '@/components/icons'
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, FilterBar, Meta, PageHeader, SearchInput, SegmentedLinks, Select, SourceTile, buttonClass, cx } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { materialStatus, relativeTime, sourceTypeName } from '@/lib/format'
import type { CampaignList, MaterialList } from '@/lib/types'

export const metadata: Metadata = { title: 'Sources' }

const FILTERS = ['search', 'sourceType', 'status', 'campaign'] as const
type Search = Partial<Record<(typeof FILTERS)[number] | 'page', string>>

const SOURCE_TYPES = ['url', 'text', 'pdf', 'youtube']

export default async function MaterialsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const key of FILTERS) {
    const value = typeof params[key] === 'string' ? params[key].trim() : ''
    if (value) query.set(key, value)
  }
  const filtered = query.size > 0
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1)
  if (page > 1) query.set('page', String(page))

  const [res, campaigns] = await Promise.all([
    apiRequest<MaterialList>(`/api/materials${query.size ? `?${query}` : ''}`),
    apiRequest<CampaignList>('/api/campaigns'),
  ])

  const pageHref = (n: number) => {
    const q = new URLSearchParams(query)
    if (n > 1) q.set('page', String(n))
    else q.delete('page')
    return `/materials${q.size ? `?${q}` : ''}`
  }
  // Type tabs keep the other filters and go back to the first page.
  const typeHref = (type: string) => {
    const q = new URLSearchParams(query)
    q.delete('page')
    if (type) q.set('sourceType', type)
    else q.delete('sourceType')
    return `/materials${q.size ? `?${q}` : ''}`
  }
  const currentType = query.get('sourceType') ?? ''

  return (
    <>
      <PageHeader
        eyebrow="Library"
        title="Sources"
        description="Everything you have turned into drafts: links, text, PDFs and videos."
        action={
          <ButtonLink href="/create" icon="plus">
            Add source
          </ButtonLink>
        }
      />

      {!res.ok ? (
        <Alert title="Sources could not be loaded">{res.error}</Alert>
      ) : (
        <>
          <SegmentedLinks
            label="Source type"
            className="mb-4 max-w-full overflow-x-auto"
            items={[{ href: typeHref(''), label: 'All', current: currentType === '' }].concat(
              SOURCE_TYPES.map((t) => ({ href: typeHref(t), label: sourceTypeName(t), current: currentType === t })),
            )}
          />
          <FilterBar action="/materials" label="Filter sources">
            {currentType && <input type="hidden" name="sourceType" value={currentType} />}
            <SearchInput label="Search sources" name="search" placeholder="Search titles, links and text" defaultValue={query.get('search') ?? ''} maxLength={100} />
            <label>
              <span className="sr-only">Status</span>
              <Select name="status" defaultValue={query.get('status') ?? ''} className="w-36">
                <option value="">Any status</option>
                {Object.entries(materialStatus).map(([value, s]) => (
                  <option key={value} value={value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
            {campaigns.ok && campaigns.data.campaigns.length > 0 && (
              <label>
                <span className="sr-only">Campaign</span>
                <Select name="campaign" defaultValue={query.get('campaign') ?? ''} className="w-48">
                  <option value="">Any campaign</option>
                  <option value="none">Not in a campaign</option>
                  {campaigns.data.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <Button type="submit" variant="secondary" icon="funnel">
              Filter
            </Button>
            {filtered && (
              <Link href="/materials" className={buttonClass({ variant: 'ghost' })}>
                Clear
              </Link>
            )}
          </FilterBar>

          <Card className="overflow-hidden rounded-panel">
            {res.data.materials.length === 0 ? (
              <EmptyState
                icon={filtered ? 'search' : 'sources'}
                title={filtered ? 'No sources match these filters' : 'No sources yet'}
                action={
                  filtered ? (
                    <ButtonLink href="/materials" variant="secondary" size="sm">
                      Show all sources
                    </ButtonLink>
                  ) : (
                    <ButtonLink href="/create" icon="plus" size="sm">
                      Add your first source
                    </ButtonLink>
                  )
                }
              >
                {filtered ? 'Try another search, or clear the filters.' : 'Start from a link, pasted text, a PDF or a YouTube video.'}
              </EmptyState>
            ) : (
              <>
                <div aria-hidden className="mx-2 mt-2 hidden grid-cols-[minmax(0,1fr)_6rem_6rem_7rem] gap-4 rounded-full bg-raised px-5 py-2.5 text-xs font-medium text-muted md:grid">
                  <span>Source</span>
                  <span className="text-right">Drafts</span>
                  <span className="text-right">To review</span>
                  <span className="text-right">Status</span>
                </div>
                <ul className="space-y-1 p-2">
                  {res.data.materials.map((m) => {
                    const status = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                    return (
                      <li key={m.id}>
                        <Link
                          href={`/materials/${m.id}`}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-[1rem] px-4 py-3.5 transition-colors hover:bg-raised md:grid-cols-[minmax(0,1fr)_6rem_6rem_7rem]"
                        >
                          <div className="flex min-w-0 items-center gap-3.5">
                            <SourceTile type={m.source_type} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink">{m.title || m.source_url || 'Untitled'}</p>
                              <Meta className="mt-0.5">
                                <span>{sourceTypeName(m.source_type)}</span>
                                <span>{relativeTime(m.created_at)}</span>
                                {m.campaign_title && (
                                  <span className="inline-flex items-center gap-1">
                                    <Icon name="campaigns" size={12} />
                                    {m.campaign_title}
                                  </span>
                                )}
                              </Meta>
                              {m.error_message && <p className="mt-0.5 truncate text-[0.8125rem] text-danger">{m.error_message}</p>}
                            </div>
                          </div>
                          <span className="hidden text-right text-sm tabular-nums text-ink md:block">
                            <span className="sr-only">Drafts: </span>
                            {m.draft_count}
                          </span>
                          <span className="hidden text-right md:block">
                            <span className="sr-only">To review: </span>
                            {m.awaiting_approval_count > 0 ? (
                              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full border border-[#f2c98a] bg-warning-soft px-2 text-xs font-semibold tabular-nums text-warning">
                                {m.awaiting_approval_count}
                              </span>
                            ) : (
                              <span className="text-sm text-subtle tabular-nums">0</span>
                            )}
                          </span>
                          <span className="text-right">
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </Card>

          {res.data.total > res.data.pageSize && (
            <nav aria-label="Pages" className="mt-5 flex items-center justify-between text-sm">
              <p className="text-muted tabular-nums">
                {(page - 1) * res.data.pageSize + 1}–{Math.min(page * res.data.pageSize, res.data.total)} of {res.data.total}
              </p>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className={cx(buttonClass({ variant: 'secondary', size: 'sm' }))}>
                    <Icon name="chevronLeft" size={14} />
                    Previous
                  </Link>
                )}
                {page * res.data.pageSize < res.data.total && (
                  <Link href={pageHref(page + 1)} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                    Next
                    <Icon name="chevronRight" size={14} />
                  </Link>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </>
  )
}
