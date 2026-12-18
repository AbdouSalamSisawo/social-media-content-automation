import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Button, Card, EmptyState, PageHeader, SearchInput, Select, buttonClass, cx } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import type { CampaignList, MediaAsset } from '@/lib/types'
import { MediaCard } from './media-card'
import { UploadForm } from './upload-form'

export const metadata: Metadata = { title: 'Media' }

type Search = Partial<Record<'search' | 'campaign' | 'status' | 'error', string>>

export default async function MediaPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const key of ['search', 'campaign'] as const) {
    const value = typeof params[key] === 'string' ? params[key].trim() : ''
    if (value) query.set(key, value)
  }
  const archived = params.status === 'archived'
  if (archived) query.set('status', 'archived')
  const filtered = query.has('search') || query.has('campaign')

  const [res, campaignsRes] = await Promise.all([
    apiRequest<{ assets: MediaAsset[] }>(`/api/media${query.size ? `?${query}` : ''}`),
    apiRequest<CampaignList>('/api/campaigns'),
  ])
  const campaigns = campaignsRes.ok ? campaignsRes.data.campaigns.map((c) => ({ id: c.id, title: c.title })) : []
  const campaignTitle = new Map(campaigns.map((c) => [c.id, c.title]))
  const maxMb = Number.parseInt(process.env.MAX_IMAGE_UPLOAD_MB ?? '', 10) || 25

  const viewHref = (status: 'active' | 'archived') => {
    const q = new URLSearchParams(query)
    if (status === 'archived') q.set('status', 'archived')
    else q.delete('status')
    return `/media${q.size ? `?${q}` : ''}`
  }
  // Order is a single list for the workspace, so it is only changed with the full list in view.
  const reorderable = !archived && !filtered

  return (
    <>
      <PageHeader
        title="Media"
        description="Images to attach to posts. Alt text travels with each image to Typefully."
        action={
          res.ok && !archived ? (
            <span className="text-[0.8125rem] text-muted tabular-nums">
              {res.data.assets.length === 1 ? '1 image' : `${res.data.assets.length} images`}
              {res.data.assets.some((a) => !a.alt_text) && `, ${res.data.assets.filter((a) => !a.alt_text).length} without alt text`}
            </span>
          ) : undefined
        }
      />

      {params.error && (
        <div className="mb-4">
          <Alert title="That did not work">{params.error.slice(0, 300)}</Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-2 shadow-card">
            <nav aria-label="Library view" className="flex rounded-control bg-sunken p-0.5 text-sm">
              {(['active', 'archived'] as const).map((s) => {
                const current = (s === 'archived') === archived
                return (
                  <Link
                    key={s}
                    href={viewHref(s)}
                    aria-current={current ? 'page' : undefined}
                    className={cx('rounded-[0.375rem] px-3 py-1.5 font-medium transition-colors', current ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink')}
                  >
                    {s === 'active' ? 'Library' : 'Archived'}
                  </Link>
                )
              })}
            </nav>
            <form role="search" action="/media" className="flex flex-1 flex-wrap items-center gap-2">
              {archived && <input type="hidden" name="status" value="archived" />}
              <SearchInput label="Search images" name="search" placeholder="Search file names and alt text" defaultValue={query.get('search') ?? ''} maxLength={100} />
              {campaigns.length > 0 && (
                <label>
                  <span className="sr-only">Campaign</span>
                  <Select name="campaign" defaultValue={query.get('campaign') ?? ''} className="w-44">
                    <option value="">Any campaign</option>
                    <option value="none">Not in a campaign</option>
                    {campaigns.map((c) => (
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
                <Link href={archived ? '/media?status=archived' : '/media'} className={buttonClass({ variant: 'ghost' })}>
                  Clear
                </Link>
              )}
            </form>
          </div>

          {!res.ok ? (
            <Alert title="Images could not be loaded">{res.error}</Alert>
          ) : res.data.assets.length === 0 ? (
            <Card>
              <EmptyState
                icon={filtered ? 'search' : archived ? 'archive' : 'media'}
                title={filtered ? 'No images match these filters' : archived ? 'Nothing archived' : 'No images yet'}
              >
                {filtered
                  ? 'Try another search, or clear the filters.'
                  : archived
                    ? 'Archived images appear here. They stay on drafts that already use them.'
                    : 'Upload an image to start your library.'}
              </EmptyState>
            </Card>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
              {res.data.assets.map((asset, i, all) => (
                <MediaCard
                  key={`${asset.id}:${asset.alt_text}:${asset.campaign_id}`}
                  asset={asset}
                  campaigns={campaigns}
                  campaignTitle={asset.campaign_id ? (campaignTitle.get(asset.campaign_id) ?? null) : null}
                  order={reorderable ? all.map((a) => a.id) : null}
                  index={i}
                />
              ))}
            </ul>
          )}
        </div>

        <UploadForm campaigns={campaigns} maxMb={maxMb} />
      </div>
    </>
  )
}
