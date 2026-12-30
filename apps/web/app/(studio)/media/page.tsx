import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Button, Card, EmptyState, FilterBar, PageHeader, SearchInput, SegmentedLinks, Select, buttonClass } from '@/components/ui'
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
        eyebrow="Library"
        title="Media"
        description="Images to attach to posts. Alt text travels with each image to Typefully."
        action={
          res.ok && !archived ? (
            <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] tabular-nums">
              <span className="inline-flex h-8 items-center rounded-full border border-line bg-surface px-3.5 font-medium text-ink">
                {res.data.assets.length === 1 ? '1 image' : `${res.data.assets.length} images`}
              </span>
              {res.data.assets.some((a) => !a.alt_text) && (
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#f2c98a] bg-warning-soft px-3.5 font-medium text-warning">
                  <span aria-hidden className="size-1.5 rounded-full bg-[#e08a12]" />
                  {res.data.assets.filter((a) => !a.alt_text).length} without alt text
                </span>
              )}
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
          <SegmentedLinks
            label="Library view"
            className="mb-4"
            items={(['active', 'archived'] as const).map((v) => ({
              href: viewHref(v),
              label: v === 'active' ? 'Library' : 'Archived',
              current: (v === 'archived') === archived,
            }))}
          />
          <FilterBar action="/media" label="Filter images">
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
          </FilterBar>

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
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4 sm:gap-5">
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
