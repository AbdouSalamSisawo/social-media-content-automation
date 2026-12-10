import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Badge, Button, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui'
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

  return (
    <>
      <PageHeader
        title="Sources"
        description="Everything you have turned into drafts: links, text, PDFs and videos."
        action={
          <Link href="/create" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong">
            Add source
          </Link>
        }
      />

      {!res.ok ? (
        <Alert title="Sources could not be loaded">{res.error}</Alert>
      ) : (
        <>
          <form role="search" action="/materials" className="mb-4 flex flex-wrap items-end gap-2">
            <label className="min-w-48 flex-1">
              <span className="sr-only">Search sources</span>
              <Input name="search" type="search" placeholder="Search titles, links and text" defaultValue={query.get('search') ?? ''} maxLength={100} />
            </label>
            <label>
              <span className="sr-only">Type</span>
              <Select name="sourceType" defaultValue={query.get('sourceType') ?? ''}>
                <option value="">Any type</option>
                {SOURCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {sourceTypeName(t)}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              <span className="sr-only">Status</span>
              <Select name="status" defaultValue={query.get('status') ?? ''}>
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
                <Select name="campaign" defaultValue={query.get('campaign') ?? ''}>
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
            <Button type="submit" variant="secondary">
              Filter
            </Button>
            {filtered && (
              <Link href="/materials" className="px-2 py-2 text-sm text-muted hover:text-ink">
                Clear
              </Link>
            )}
          </form>

          <Card>
            {res.data.materials.length === 0 ? (
              <EmptyState title={filtered ? 'No sources match these filters' : 'No sources yet'}>
                {filtered ? (
                  <Link href="/materials" className="text-accent hover:underline">
                    Show all sources
                  </Link>
                ) : (
                  <Link href="/create" className="text-accent hover:underline">
                    Add your first source
                  </Link>
                )}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {res.data.materials.map((m) => {
                  const status = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                  return (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 hover:bg-canvas">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">{m.title || m.source_url || 'Untitled'}</span>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {sourceTypeName(m.source_type)} · {relativeTime(m.created_at)}
                            {m.campaign_title && ` · ${m.campaign_title}`}
                            {m.error_message && <span className="text-danger"> · {m.error_message}</span>}
                          </p>
                        </div>
                        <dl className="flex gap-5 text-right text-xs text-muted">
                          <div>
                            <dt>Drafts</dt>
                            <dd className="text-sm font-medium text-ink tabular-nums">{m.draft_count}</dd>
                          </div>
                          <div>
                            <dt>To review</dt>
                            <dd className={`text-sm font-medium tabular-nums ${m.awaiting_approval_count > 0 ? 'text-warning' : 'text-ink'}`}>
                              {m.awaiting_approval_count}
                            </dd>
                          </div>
                        </dl>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {res.data.total > res.data.pageSize && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
              <p className="text-muted">
                {(page - 1) * res.data.pageSize + 1}–{Math.min(page * res.data.pageSize, res.data.total)} of {res.data.total}
              </p>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 hover:bg-sunken">
                    Previous
                  </Link>
                )}
                {page * res.data.pageSize < res.data.total && (
                  <Link href={pageHref(page + 1)} className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 hover:bg-sunken">
                    Next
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
