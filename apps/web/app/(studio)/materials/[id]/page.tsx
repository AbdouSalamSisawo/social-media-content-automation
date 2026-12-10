import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AutoRefresh } from '@/components/auto-refresh'
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { approvalStatus, formatDateTime, materialStatus, platformName, runStatus, stepLabel } from '@/lib/format'
import { requireSession } from '@/lib/session'
import type { CampaignList, Draft, MaterialProgress, MediaAsset } from '@/lib/types'
import { DraftImages } from './draft-images'
import { DraftReview } from './draft-review'
import { SourceActions } from './source-actions'

export const metadata: Metadata = { title: 'Material' }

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
        <PageHeader title="Material" />
        <Alert title="This material could not be loaded">{res.error}</Alert>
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
  const campaigns = (campaignList.ok ? campaignList.data.campaigns : [])
    .filter((c) => c.status !== 'archived' || c.id === material.campaign_id)
    .map((c) => ({ id: c.id, title: c.title }))

  return (
    <>
      <PageHeader
        title={material.title || 'Untitled material'}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge tone={status.tone}>{status.label}</Badge>
            <span>{SOURCE_LABEL[material.source_type] ?? material.source_type}</span>
            {material.file_name && <span className="max-w-64 truncate">{material.file_name}</span>}
            {material.page_count != null && <span>{material.page_count.toLocaleString('en')} {material.page_count === 1 ? 'page' : 'pages'}</span>}
            {material.text_length > 0 && <span>{material.text_length.toLocaleString('en')} characters{material.truncated ? ' (shortened)' : ''}</span>}
            <span>Added {formatDateTime(material.created_at, user.timezone)}</span>
          </span>
        }
        action={<AutoRefresh active={working} />}
      />

      {material.source_url && (
        <p className="-mt-3 mb-6 truncate text-sm">
          <a href={material.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent hover:underline">
            {material.source_url}
          </a>
        </p>
      )}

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
            <Link href="/create" className="underline">
              add the source another way
            </Link>
            {material.source_type === 'url' ? ', for example by pasting the text.' : '.'}
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {drafts.length === 0 ? (
            <Card>
              <EmptyState title={working ? 'Writing drafts…' : 'No drafts'}>
                {working ? 'Drafts appear here as soon as they are ready.' : 'No drafts were generated for this material.'}
              </EmptyState>
            </Card>
          ) : (
            drafts.map((draft) => <DraftCard key={draft.id} draft={draft} materialId={material.id} canEdit={canEdit} media={media} />)
          )}
        </div>

        <div className="space-y-6 self-start">
          {canEdit && (
            <SourceActions materialId={material.id} campaignId={material.campaign_id} campaigns={campaigns} retryLabel={retryLabel} />
          )}
          <Card>
            <CardHeader title="Progress" />
            {runs.length === 0 ? (
              <EmptyState title="No steps yet" />
            ) : (
              <ol className="divide-y divide-line">
                {runs.map((run, i) => {
                  const s = runStatus[run.status] ?? { label: run.status, tone: 'neutral' as const }
                  return (
                    <li key={i} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm text-ink">{stepLabel(run.step_name)}</p>
                        <Badge tone={s.tone}>{s.label}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">{run.message}</p>
                      {run.error_message && <p className="mt-1 text-xs text-danger">{run.error_message}</p>}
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

function DraftCard({ draft, materialId, canEdit, media }: { draft: Draft; materialId: string; canEdit: boolean; media: Media }) {
  const approval = approvalStatus[draft.approval_status] ?? { label: draft.approval_status, tone: 'neutral' as const }

  return (
    <Card>
      <CardHeader
        title={`${platformName(draft.platform)} draft`}
        description={draft.model ? `Written by ${draft.provider}/${draft.model}` : undefined}
        action={
          draft.generation_status === 'generated' ? (
            <Badge tone={approval.tone}>{approval.label}</Badge>
          ) : draft.generation_status === 'generating' ? (
            <Badge tone="info">Writing…</Badge>
          ) : (
            <Badge tone="danger">Failed</Badge>
          )
        }
      />
      <div className="space-y-4 px-5 py-4">
        {draft.generation_status === 'failed' && <Alert title="This draft could not be written">{draft.generation_error}</Alert>}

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
            <DraftReview key={`${draft.id}-${draft.revision}`} draft={draft} materialId={materialId} canEdit={canEdit} />
            <DraftImages
              key={`${draft.id}-${draft.revision}-images`}
              draft={draft}
              materialId={materialId}
              library={media.library}
              attached={draft.media_asset_ids.map((m) => media.known.get(m) ?? null)}
              canEdit={canEdit}
            />
          </>
        )}

        <TypefullyStatus draft={draft} />
      </div>
    </Card>
  )
}

function TypefullyStatus({ draft }: { draft: Draft }) {
  const ref = draft.typefully
  if (!ref) return null
  const link = ref.private_url && (
    <a href={ref.private_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
      Open in Typefully
    </a>
  )
  if (ref.status === 'synced') {
    // Typefully holds the text as approved at ref.revision; later edits reach it on the next approval.
    const current = ref.revision === draft.revision
    return (
      <p className="text-sm text-muted">
        {current
          ? `Saved in Typefully as an unscheduled draft${draft.media_asset_ids.length ? ', with its images' : ''}. `
          : 'Typefully has the earlier approved version. Approving this one updates it. '}
        {link}
      </p>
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
  return <p className="text-sm text-muted">Saving to Typefully…</p>
}
