import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, type Tone } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { materialStatus, relativeTime, runStatus, stepLabel } from '@/lib/format'
import type { Overview, Readiness } from '@/lib/types'

export const metadata: Metadata = { title: 'Overview' }

const STATS: Array<{ key: string; label: string; attention?: boolean }> = [
  { key: 'awaiting_approval', label: 'Awaiting approval', attention: true },
  { key: 'drafts', label: 'Drafts' },
  { key: 'materials', label: 'Materials' },
  { key: 'scheduled', label: 'Scheduled posts' },
  { key: 'materials_failed', label: 'Failed imports', attention: true },
  { key: 'connected_accounts', label: 'Connected accounts' },
]

export default async function OverviewPage() {
  const res = await apiRequest<Overview>('/api/dashboard/overview')
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Overview" />
        <Alert title="The overview could not be loaded">{res.error}</Alert>
      </>
    )
  }
  const { counts, recentMaterials, recentRuns, readiness, user } = res.data

  return (
    <>
      <PageHeader
        title="Overview"
        description="What is waiting for you, and what the studio has been doing."
        action={
          <Link href="/create" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong">
            Create content
          </Link>
        }
      />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {STATS.map((stat) => {
          const value = counts[stat.key] ?? 0
          return (
            <Card key={stat.key} className="px-4 py-3">
              <dt className="text-xs font-medium text-muted">{stat.label}</dt>
              <dd className={`mt-1 text-2xl font-semibold tabular-nums ${stat.attention && value > 0 ? 'text-warning' : 'text-ink'}`}>
                {value}
              </dd>
            </Card>
          )
        })}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Recent materials" description="Sources you turned into drafts" />
            {recentMaterials.length === 0 ? (
              <EmptyState title="No materials yet">
                <Link href="/create" className="text-accent hover:underline">
                  Create your first drafts
                </Link>{' '}
                from a link or pasted text.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {recentMaterials.map((m) => {
                  const status = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                  return (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{m.title || 'Untitled'}</p>
                          <p className="truncate text-xs text-muted">
                            {m.source_type === 'url' ? 'Link' : 'Pasted text'} · {relativeTime(m.created_at)}
                            {m.error_message ? ` · ${m.error_message}` : ''}
                          </p>
                        </div>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Activity" description={`Times shown in ${user.timezone}`} />
            {recentRuns.length === 0 ? (
              <EmptyState title="No activity yet" />
            ) : (
              <ol className="divide-y divide-line">
                {recentRuns.map((run, i) => {
                  const status = runStatus[run.status] ?? { label: run.status, tone: 'neutral' as const }
                  return (
                    <li key={run.id ?? i} className="flex items-start gap-4 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-ink">{run.message || stepLabel(run.step_name)}</p>
                        <p className="text-xs text-muted">
                          {stepLabel(run.step_name)} · {relativeTime(run.created_at)}
                        </p>
                        {run.error_message && <p className="mt-1 text-xs text-danger">{run.error_message}</p>}
                      </div>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </li>
                  )
                })}
              </ol>
            )}
          </Card>
        </div>

        <ReadinessCard readiness={readiness} />
      </div>
    </>
  )
}

type ReadinessState = 'ready' | 'check' | 'missing'

const READINESS_BADGE: Record<ReadinessState, { label: string; tone: Tone }> = {
  ready: { label: 'Configured', tone: 'success' },
  check: { label: 'Check', tone: 'warning' },
  missing: { label: 'Not configured', tone: 'neutral' },
}

function ReadinessCard({ readiness }: { readiness: Readiness }) {
  const state = (ready: boolean): ReadinessState => (ready ? 'ready' : 'missing')
  const rows: Array<{ label: string; state: ReadinessState; detail?: string }> = [
    {
      label: 'AI generation',
      // An Ollama URL always has a default, so it only counts if the server is running.
      state: readiness.ai.openai ? 'ready' : readiness.ai.ollamaConfigured ? 'check' : 'missing',
      detail: readiness.ai.openai ? 'OpenAI' : 'Ollama only: it must be running locally',
    },
    { label: 'Link import', state: state(readiness.ingestion.firecrawl), detail: 'Firecrawl' },
    { label: 'Media storage', state: state(readiness.storage.configured), detail: readiness.storage.provider },
    { label: 'Token encryption', state: state(readiness.tokenEncryption) },
    { label: 'Typefully drafts', state: state(Boolean(readiness.publishing.typefully)), detail: 'X and LinkedIn' },
  ]
  return (
    <Card className="self-start">
      <CardHeader title="Integrations" description="Set in .env on the server" />
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const badge = READINESS_BADGE[row.state]
          return (
            <li key={row.label} className="flex items-center justify-between gap-3 px-5 py-2.5">
              <div className="min-w-0">
                <p className="text-sm text-ink">{row.label}</p>
                {row.detail && <p className="truncate text-xs text-muted">{row.detail}</p>}
              </div>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </li>
          )
        })}
      </ul>
      <p className="border-t border-line px-5 py-3 text-xs text-muted">
        Direct publishing to LinkedIn, X, Facebook and Instagram is not built yet.
      </p>
    </Card>
  )
}
