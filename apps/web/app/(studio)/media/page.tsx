import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Button, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui'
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
      <PageHeader title="Media" description="Images to attach to posts. Alt text travels with each image." />

      {params.error && (
        <div className="mb-4">
          <Alert title="That did not work">{params.error.slice(0, 300)}</Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-end gap-2">
            <nav aria-label="Library view" className="flex rounded-lg border border-line-strong bg-surface p-0.5 text-sm">
              {(['active', 'archived'] as const).map((s) => {
                const current = (s === 'archived') === archived
                return (
                  <Link
                    key={s}
                    href={viewHref(s)}
                    aria-current={current ? 'page' : undefined}
                    className={`rounded-md px-3 py-1.5 ${current ? 'bg-sunken font-medium text-ink' : 'text-muted hover:text-ink'}`}
                  >
                    {s === 'active' ? 'Library' : 'Archived'}
                  </Link>
                )
              })}
            </nav>
            <form role="search" action="/media" className="flex flex-1 flex-wrap items-end gap-2">
              {archived && <input type="hidden" name="status" value="archived" />}
              <label className="min-w-40 flex-1">
                <span className="sr-only">Search images</span>
                <Input name="search" type="search" placeholder="Search file names and alt text" defaultValue={query.get('search') ?? ''} maxLength={100} />
              </label>
              {campaigns.length > 0 && (
                <label>
                  <span className="sr-only">Campaign</span>
                  <Select name="campaign" defaultValue={query.get('campaign') ?? ''}>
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
              <Button type="submit" variant="secondary">
                Filter
              </Button>
              {filtered && (
                <Link href={archived ? '/media?status=archived' : '/media'} className="px-2 py-2 text-sm text-muted hover:text-ink">
                  Clear
                </Link>
              )}
            </form>
          </div>

          {!res.ok ? (
            <Alert title="Images could not be loaded">{res.error}</Alert>
          ) : res.data.assets.length === 0 ? (
            <Card>
              <EmptyState title={filtered ? 'No images match these filters' : archived ? 'Nothing archived' : 'No images yet'}>
                {filtered ? 'Try another search, or clear the filters.' : archived ? 'Archived images appear here.' : 'Upload an image to start your library.'}
              </EmptyState>
            </Card>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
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
