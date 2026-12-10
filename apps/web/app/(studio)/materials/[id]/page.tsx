import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AutoRefresh } from '@/components/auto-refresh'
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { approvalStatus, formatDateTime, materialStatus, platformName, runStatus, stepLabel } from '@/lib/format'
import { requireSession } from '@/lib/session'
import type { Draft, MaterialProgress } from '@/lib/types'

export const metadata: Metadata = { title: 'Material' }

const X_LIMIT = 280

const SOURCE_LABEL: Record<string, string> = {
  url: 'Imported from a link',
  text: 'Pasted text',
  pdf: 'Uploaded PDF',
  youtube: 'YouTube video',
}

export default async function MaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireSession()
  const res = await apiRequest<MaterialProgress>(`/api/materials/${encodeURIComponent(id)}`)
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
  const status = materialStatus[material.status] ?? { label: material.status, tone: 'neutral' as const }
  const requested = material.requested_platforms ?? []
  const working =
    material.status === 'pending' ||
    material.status === 'processing' ||
    drafts.some((d) => d.generation_status === 'generating') ||
    (material.status === 'ready' &&
      requested.some((p) => !drafts.some((d) => d.platform === p)) &&
      !runs.some((r) => r.status === 'failed'))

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
            <Link href="/create" className="underline">
              Try again
            </Link>{' '}
            {material.source_type === 'url' ? 'or paste the text instead.' : 'or use another source.'}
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
            drafts.map((draft) => <DraftCard key={draft.id} draft={draft} />)
          )}
        </div>

        <Card className="self-start">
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
    </>
  )
}

function DraftCard({ draft }: { draft: Draft }) {
  const approval = approvalStatus[draft.approval_status] ?? { label: draft.approval_status, tone: 'neutral' as const }
  const posts = draft.platform === 'x' && draft.thread.length ? draft.thread.map((p) => p.text) : [draft.body]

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
          <ol className="space-y-3">
            {posts.map((text, i) => (
              <li key={i} className="rounded-lg border border-line bg-canvas px-4 py-3">
                {posts.length > 1 && <p className="mb-1 text-xs font-medium text-muted">Post {i + 1}</p>}
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink">{text}</p>
                {draft.platform === 'x' && (
                  <p className={`mt-2 text-right text-xs tabular-nums ${text.length > X_LIMIT ? 'text-danger' : 'text-subtle'}`}>
                    {text.length}/{X_LIMIT}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}

        <TypefullyStatus draft={draft} />
      </div>
    </Card>
  )
}

function TypefullyStatus({ draft }: { draft: Draft }) {
  const ref = draft.typefully
  if (!ref) return null
  if (ref.status === 'synced') {
    return (
      <p className="text-sm text-muted">
        Also saved as an unscheduled Typefully draft
        {ref.private_url && (
          <>
            {': '}
            <a href={ref.private_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              open in Typefully
            </a>
          </>
        )}
        .
      </p>
    )
  }
  if (ref.status === 'failed') {
    return (
      <Alert tone="warning" title="Not saved to Typefully">
        {ref.error}
        {ref.safe_to_retry === false && ' Typefully may still have saved it, so check there before trying again.'}
      </Alert>
    )
  }
  return <p className="text-sm text-muted">Saving to Typefully…</p>
}
