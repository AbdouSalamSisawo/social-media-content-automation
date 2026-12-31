import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AutoRefresh } from '@/components/auto-refresh'
import { Icon } from '@/components/icons'
import { AiChip, Alert, Badge, Card, CardHeader, Detail, EmptyState, PageHeader, PlatformBadge, SourceTile, cx } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { approvalStatus, formatDateTime, materialStatus, platformName, relativeTime, runStatus, stepLabel } from '@/lib/format'
import { requireSession } from '@/lib/session'
import type { CampaignList, Draft, MaterialProgress, MediaAsset } from '@/lib/types'
import { DraftImages } from './draft-images'
import { DraftReview } from './draft-review'
import { SourceActions } from './source-actions'

export const metadata: Metadata = { title: 'Source' }

const SOURCE_LABEL: Record<string, string> = {
  url: 'Imported from a link',
  text: 'Pasted text',
  pdf: 'Uploaded PDF',
  youtube: 'YouTube video',
}

export default async function MaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireSession()
  const [res, campaignList, activeMedia] = await Promise.all([
    apiRequest<MaterialProgress>(`/api/materials/${encodeURIComponent(id)}`),
    apiRequest<CampaignList>('/api/campaigns'),
    apiRequest<{ assets: MediaAsset[] }>('/api/media'),
  ])
  if (!res.ok && res.status === 404) notFound()
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Source" back={{ href: '/materials', label: 'Sources' }} />
        <Alert title="This source could not be loaded">{res.error}</Alert>
      </>
    )
  }

  const { material, drafts, runs } = res.data

  // Attached images may have been archived since; load those only when needed.
  const library = activeMedia.ok ? activeMedia.data.assets : []
  const known = new Map(library.map((a) => [a.id, a]))
  if (drafts.some((d) => d.media_asset_ids.some((m) => !known.has(m)))) {
    const archived = await apiRequest<{ assets: MediaAsset[] }>('/api/media?status=archived')
    if (archived.ok) for (const a of archived.data.assets) known.set(a.id, a)
  }
  const media: Media = { library, known }
  const status = materialStatus[material.status] ?? { label: material.status, tone: 'neutral' as const }
  const requested = material.requested_platforms ?? []
  const working =
    material.status === 'pending' ||
    material.status === 'processing' ||
    drafts.some((d) => d.generation_status === 'generating') ||
    (material.status === 'ready' &&
      requested.some((p) => !drafts.some((d) => d.platform === p)) &&
      !runs.some((r) => r.status === 'failed'))

  const canEdit = user.role !== 'viewer'
  const importable = ['url', 'pdf', 'youtube'].includes(material.source_type)
  const draftsToRetry =
    material.status === 'ready' &&
    !working &&
    requested.some((p) => {
      const d = drafts.find((x) => x.platform === p)
      return !d || d.generation_status === 'failed'
    })
  const retryLabel =
    material.status === 'failed' && importable ? 'Try the import again' : draftsToRetry ? 'Retry failed drafts' : null
  const allCampaigns = campaignList.ok ? campaignList.data.campaigns : []
  const campaigns = allCampaigns
    .filter((c) => c.status !== 'archived' || c.id === material.campaign_id)
    .map((c) => ({ id: c.id, title: c.title }))
  const campaign = allCampaigns.find((c) => c.id === material.campaign_id)

  return (
    <>
      <PageHeader
        eyebrow="Draft review"
        back={campaign ? { href: `/campaigns/${campaign.id}`, label: campaign.title } : { href: '/materials', label: 'Sources' }}
        leading={<SourceTile type={material.source_type} size="lg" />}
        title={material.title || 'Untitled source'}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>{SOURCE_LABEL[material.source_type] ?? material.source_type}</span>
            <span>Added {relativeTime(material.created_at)}</span>
          </span>
        }
        action={<AutoRefresh active={working} />}
      />

      {material.captions_auto_generated && material.status === 'ready' && (
        <div className="mb-6">
          <Alert tone="info" title="Auto-generated captions">
            This video&apos;s transcript was created automatically by YouTube and can mishear names and numbers. Check the drafts against the video.
          </Alert>
        </div>
      )}

      {material.status === 'failed' && (
        <div className="mb-6">
          <Alert title="The source could not be imported">
            {material.error_message ?? 'Unknown error.'}{' '}
            {importable && canEdit ? 'If the cause was temporary, try the import again. Otherwise ' : ''}
            <Link href="/create" className="font-medium underline underline-offset-2">
              add the source another way
            </Link>
            {material.source_type === 'url' ? ', for example by pasting the text.' : '.'}
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          {drafts.length === 0 ? (
            <Card>
              <EmptyState icon={working ? 'loader' : 'sparkles'} title={working ? 'Writing drafts…' : 'No drafts'}>
                {working ? 'Drafts appear here as soon as they are ready. This page updates by itself.' : 'No drafts were written for this source.'}
              </EmptyState>
            </Card>
          ) : (
            drafts.map((draft) => <DraftCard key={draft.id} draft={draft} materialId={material.id} canEdit={canEdit} media={media} author={user.name} />)
          )}
        </div>

        <div className="space-y-6 self-start lg:sticky lg:top-8">
          <Card>
            <CardHeader icon="quote" title="The source" description="Drafts may only say what this says" />
            <dl className="divide-y divide-line px-5 py-1.5">
              <Detail label="Type">{SOURCE_LABEL[material.source_type] ?? material.source_type}</Detail>
              {material.file_name && <Detail label="File">{material.file_name}</Detail>}
              {material.page_count != null && (
                <Detail label="Pages">{material.page_count.toLocaleString('en')}</Detail>
              )}
              {material.text_length > 0 && (
                <Detail label="Length">
                  {material.text_length.toLocaleString('en')} characters{material.truncated ? ', shortened' : ''}
                </Detail>
              )}
              <Detail label="Added">{formatDateTime(material.created_at, user.timezone)}</Detail>
            </dl>
            {material.source_url && (
              <a
                href={material.source_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex items-center gap-2 border-t border-line px-5 py-3 text-[0.8125rem] font-medium text-accent hover:bg-raised hover:text-accent-strong"
              >
                <Icon name="external" size={14} />
                <span className="truncate">{material.source_url.replace(/^https?:\/\//, '')}</span>
              </a>
            )}
          </Card>

          {canEdit && (
            <SourceActions materialId={material.id} campaignId={material.campaign_id} campaigns={campaigns} retryLabel={retryLabel} />
          )}

          <Card>
            <CardHeader icon="listChecks" title="Progress" />
            {runs.length === 0 ? (
              <EmptyState icon="clock" title="No steps yet" compact />
            ) : (
              <ol className="px-5 py-3">
                {runs.map((run, i) => {
                  const s = runStatus[run.status] ?? { label: run.status, tone: 'neutral' as const }
                  return (
                    <li key={i} className="flex gap-3 py-2">
                      <span
                        className={cx(
                          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                          s.tone === 'success' && 'bg-success-soft text-success',
                          s.tone === 'danger' && 'bg-danger-soft text-danger',
                          s.tone === 'info' && 'bg-info-soft text-info',
                          s.tone === 'neutral' && 'bg-sunken text-subtle',
                        )}
                      >
                        <Icon
                          name={s.tone === 'success' ? 'check' : s.tone === 'danger' ? 'x' : run.status === 'running' ? 'loader' : 'clock'}
                          size={11}
                          strokeWidth={2.5}
                          className={run.status === 'running' ? 'motion-safe:animate-spin' : undefined}
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[0.8125rem] font-medium text-ink">
                          {stepLabel(run.step_name)} <span className="sr-only">({s.label})</span>
                        </p>
                        <p className="text-xs text-muted">{run.message}</p>
                        {run.error_message && <p className="mt-0.5 text-xs text-danger">{run.error_message}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

interface Media {
  library: MediaAsset[]
  known: Map<string, MediaAsset>
}

/** The rail on the left of a draft says whose words these are: AI (indigo), approved (lime), rejected or failed (red). */
function railClass(draft: Draft) {
  if (draft.generation_status === 'failed' || draft.approval_status === 'rejected') return 'before:bg-danger'
  if (draft.generation_status === 'generating') return 'before:bg-info'
  if (draft.approval_status === 'approved') return 'before:bg-lime'
  if (draft.approval_status === 'archived') return 'before:bg-line-strong'
  return 'before:bg-ai'
}

function DraftCard({ draft, materialId, canEdit, media, author }: { draft: Draft; materialId: string; canEdit: boolean; media: Media; author: string }) {
  const approval = approvalStatus[draft.approval_status] ?? { label: draft.approval_status, tone: 'neutral' as const }
  const title = draft.platform === 'x' ? 'X thread' : `${platformName(draft.platform)} post`

  return (
    <article
      aria-label={`${title} draft`}
      className={cx(
        'relative overflow-hidden rounded-panel border border-line bg-surface shadow-card before:absolute before:inset-y-0 before:left-0 before:w-1.5',
        railClass(draft),
      )}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-4 pr-6 pl-7">
        <PlatformBadge platform={draft.platform} />
        <div className="min-w-[11rem] flex-1">
          <h2 className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          <p className="text-xs text-muted">{draft.provider ? 'AI draft, written only from this source' : 'Draft from this source'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft.generation_status === 'generated' && draft.model && <AiChip model={draft.model} />}
          {draft.generation_status === 'generated' ? (
            <Badge tone={approval.tone}>{approval.label}</Badge>
          ) : draft.generation_status === 'generating' ? (
            <Badge tone="info">Writing…</Badge>
          ) : (
            <Badge tone="danger">Failed</Badge>
          )}
        </div>
      </header>
      <div className="space-y-4 py-5 pr-5 pl-6">
        {draft.generation_status === 'failed' && <Alert title="This draft could not be written">{draft.generation_error}</Alert>}

        {draft.generation_status === 'generating' && (
          <div aria-hidden className="space-y-2.5 rounded-card border border-line p-4">
            {[92, 100, 76, 88, 54].map((w, i) => (
              <div key={i} className="h-3 rounded-full bg-sunken motion-safe:animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}

        {draft.warnings.length > 0 && (
          <Alert tone="warning" title="Check before approving">
            <ul className="list-disc pl-4">
              {draft.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Alert>
        )}

        {draft.generation_status === 'generated' && (
          // Keyed by revision: after a save the page re-renders with fresh text and the editor closes.
          <>
            <DraftReview
              key={`${draft.id}-${draft.revision}`}
              draft={draft}
              materialId={materialId}
              canEdit={canEdit}
              author={author}
              images={
                <DraftImages
                  key={`${draft.id}-${draft.revision}-images`}
                  draft={draft}
                  materialId={materialId}
                  library={media.library}
                  attached={draft.media_asset_ids.map((m) => media.known.get(m) ?? null)}
                  canEdit={canEdit}
                />
              }
            />
          </>
        )}

        <TypefullyStatus draft={draft} />
      </div>
    </article>
  )
}

function TypefullyStatus({ draft }: { draft: Draft }) {
  const ref = draft.typefully
  if (!ref) return null
  const link = ref.private_url && (
    <a href={ref.private_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-medium text-white hover:bg-[#2a2a2a]">
      Open in Typefully
      <Icon name="external" size={13} />
    </a>
  )
  if (ref.status === 'synced') {
    // Typefully holds the text as approved at ref.revision; later edits reach it on the next approval.
    const current = ref.revision === draft.revision
    return (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-card border border-lime/50 bg-accent-soft p-2 text-[0.8125rem] text-ink sm:flex sm:rounded-full">
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-lime px-3 text-xs font-semibold text-ink">
          <Icon name="send" size={13} />
          {current ? 'Synced' : 'Out of date'}
        </span>
        {link && <span className="justify-self-end sm:order-last">{link}</span>}
        <span className="col-span-2 px-1.5 pb-1 leading-snug sm:flex-1 sm:p-0">
          {current
            ? `Saved in Typefully as an unscheduled draft${draft.media_asset_ids.length ? ', with its images' : ''}.`
            : 'Typefully has the earlier approved version. Approving this one updates it.'}
        </span>
      </div>
    )
  }
  if (ref.status === 'failed') {
    return (
      <Alert tone="warning" title="Not saved to Typefully">
        {ref.error}{' '}
        {ref.safe_to_retry === false
          ? 'Typefully may still have saved it, so check there before approving again.'
          : 'To try again, withdraw the approval and approve the draft again.'}{' '}
        {link}
      </Alert>
    )
  }
  return (
    <p className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-raised px-4 text-[0.8125rem] text-muted">
      <Icon name="loader" size={14} className="motion-safe:animate-spin" />
      Saving to Typefully…
    </p>
  )
}
