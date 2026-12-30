import type { Metadata } from 'next'
import Link from 'next/link'
import { Icon, type IconName } from '@/components/icons'
import { Alert, Badge, ButtonLink, Card, CardHeader, EmptyState, IconTile, Meta, SourceTile, type Tone, cx } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import { materialStatus, relativeTime, runStatus, sourceTypeName, stepLabel } from '@/lib/format'
import type { MaterialList, Overview, Readiness } from '@/lib/types'

export const metadata: Metadata = { title: 'Overview' }

export default async function OverviewPage() {
  const [res, list] = await Promise.all([apiRequest<Overview>('/api/dashboard/overview'), apiRequest<MaterialList>('/api/materials')])
  if (!res.ok) {
    return (
      <>
        <Heading />
        <Alert title="The overview could not be loaded">{res.error}</Alert>
      </>
    )
  }
  const { counts, recentMaterials, recentRuns, readiness, user } = res.data
  const n = (key: string) => counts[key] ?? 0
  const toReview = list.ok ? list.data.materials.filter((m) => m.awaiting_approval_count > 0) : []
  const waiting = n('awaiting_approval')

  return (
    <>
      <Heading firstName={user.name.split(/\s+/)[0]} />

      {n('materials_failed') > 0 && (
        <div className="mb-6">
          <Alert tone="warning" title={n('materials_failed') === 1 ? 'One source could not be imported' : `${n('materials_failed')} sources could not be imported`}>
            <Link href="/materials?status=failed" className="font-medium underline underline-offset-2">
              See what failed
            </Link>{' '}
            and retry it, or add it another way.
          </Alert>
        </div>
      )}

      {/* Two columns on wide screens; on narrow ones the panels interleave by importance. */}
      <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
        <div className="contents min-w-0 xl:block xl:space-y-6">
        {/* The review queue: the one thing that needs a person. */}
        <section aria-labelledby="queue-title" className="order-1 overflow-hidden rounded-panel bg-shell text-shell-text shadow-raised">
          <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6 pb-5">
            <div>
              <h2 id="queue-title" className="text-sm font-medium text-shell-muted">
                Review queue
              </h2>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-white">
                {waiting === 0 ? 'Nothing is waiting for you' : waiting === 1 ? 'One draft is waiting for you' : `${waiting} drafts are waiting for you`}
              </p>
              <p className="mt-1 max-w-lg text-sm text-shell-muted">
                {waiting === 0
                  ? 'New drafts land here as soon as they are written. Nothing is posted until you approve it.'
                  : 'Read each one against its source, edit if needed, then approve it to send it to Typefully.'}
              </p>
            </div>
            {waiting === 0 && (
              <ButtonLink href="/create" icon="plus" className="bg-accent-bright text-shell hover:bg-[#62d4c6]">
                Create drafts
              </ButtonLink>
            )}
          </div>
          {toReview.length > 0 && (
            <ul className="space-y-px border-t border-shell-line bg-shell-line">
              {toReview.slice(0, 5).map((m) => (
                <li key={m.id}>
                  <Link href={`/materials/${m.id}`} className="group flex items-center gap-4 bg-shell px-6 py-3.5 transition-colors hover:bg-shell-raised">
                    <span className="grid size-9 shrink-0 place-items-center rounded-control bg-shell-raised text-accent-bright ring-1 ring-shell-line">
                      <Icon name={sourceIconFor(m.source_type)} size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{m.title || m.source_url || 'Untitled'}</p>
                      <p className="mt-0.5 truncate text-[0.8125rem] text-shell-muted">
                        {m.campaign_title ?? sourceTypeName(m.source_type)}
                      </p>
                    </div>
                    <span className="hidden rounded-full bg-[#3a2a0d] px-2.5 py-1 text-xs font-medium text-[#f6c87a] sm:inline">
                      {m.awaiting_approval_count === 1 ? '1 draft' : `${m.awaiting_approval_count} drafts`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-bright">
                      Review
                      <Icon name="chevronRight" size={16} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

          <Card className="order-3">
            <CardHeader
              icon="sources"
              title="Recent sources"
              description="What you turned into drafts lately"
              action={
                <Link href="/materials" className="shrink-0 rounded-control text-[0.8125rem] font-medium text-accent hover:text-accent-strong">
                  All sources
                </Link>
              }
            />
            {recentMaterials.length === 0 ? (
              <EmptyState icon="sources" title="No sources yet" action={<ButtonLink href="/create" icon="plus" size="sm">Add your first source</ButtonLink>}>
                Start from a link, pasted text, a PDF or a YouTube video.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {recentMaterials.map((m) => {
                  const status = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                  return (
                    <li key={m.id}>
                      <Link href={`/materials/${m.id}`} className="flex items-center gap-3.5 px-5 py-3 transition-colors hover:bg-raised">
                        <SourceTile type={m.source_type} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{m.title || 'Untitled'}</p>
                          <Meta className="mt-0.5">
                            <span>{sourceTypeName(m.source_type)}</span>
                            <span>{relativeTime(m.created_at)}</span>
                            {m.error_message && <span className="truncate text-danger">{m.error_message}</span>}
                          </Meta>
                        </div>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card className="order-4">
            <CardHeader icon="clock" title="Activity" description={`What the studio did, in ${user.timezone} time`} />
            {recentRuns.length === 0 ? (
              <EmptyState icon="clock" title="No activity yet" compact>
                Imports, drafts and Typefully saves are logged here.
              </EmptyState>
            ) : (
              <ol className="px-5 py-2">
                {recentRuns.map((run, i) => {
                  const status = runStatus[run.status] ?? { label: run.status, tone: 'neutral' as const }
                  const last = i === recentRuns.length - 1
                  return (
                    <li key={run.id ?? i} className="relative flex gap-3.5 py-2.5">
                      {!last && <span aria-hidden className="absolute top-8 bottom-[-0.375rem] left-[0.6875rem] w-px bg-line" />}
                      <RunDot tone={status.tone} running={run.status === 'running'} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-ink">{run.message || stepLabel(run.step_name)}</p>
                        <Meta className="mt-0.5">
                          <span>{stepLabel(run.step_name)}</span>
                          <span>{relativeTime(run.created_at)}</span>
                        </Meta>
                        {run.error_message && <p className="mt-1 text-[0.8125rem] text-danger">{run.error_message}</p>}
                      </div>
                      <span className="sr-only">{status.label}</span>
                    </li>
                  )
                })}
              </ol>
            )}
          </Card>
        </div>

        <div className="contents xl:block xl:space-y-6">
          <Pipeline counts={counts} />
          <ReadinessCard readiness={readiness} />
        </div>
      </div>
    </>
  )
}

function Heading({ firstName }: { firstName?: string }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.025em] text-ink">{firstName ? `Welcome back, ${firstName}` : 'Overview'}</h1>
        <p className="mt-1.5 text-[0.9375rem] text-muted">What is waiting for you, and what the studio has been doing.</p>
      </div>
    </header>
  )
}

const SOURCE_ICON: Record<string, IconName> = { url: 'link', text: 'text', pdf: 'pdf', youtube: 'youtube' }
const sourceIconFor = (t: string): IconName => SOURCE_ICON[t] ?? 'pdf'

/** The path every source takes, with the real count at each stage. */
function Pipeline({ counts }: { counts: Record<string, number> }) {
  const n = (key: string) => counts[key] ?? 0
  const stages: Array<{ label: string; value: number; note?: string; icon: IconName; tone: 'neutral' | 'ai' | 'warning'; href: string }> = [
    {
      label: 'Sources imported',
      value: n('materials'),
      note: n('materials_failed') ? `${n('materials_failed')} failed` : undefined,
      icon: 'sources',
      tone: 'neutral',
      href: '/materials',
    },
    { label: 'Drafts written', value: n('drafts'), icon: 'sparkles', tone: 'ai', href: '/materials' },
    { label: 'Waiting for review', value: n('awaiting_approval'), icon: 'eye', tone: 'warning', href: '/materials' },
  ]
  return (
    <Card className="order-2">
      <CardHeader icon="layers" title="Pipeline" description="Every draft starts from one source" />
      <ol className="px-5 py-3">
        {stages.map((s, i) => (
          <li key={s.label} className="relative flex items-center gap-3.5 py-2.5">
            {i < stages.length - 1 && <span aria-hidden className="absolute top-[2.65rem] bottom-[-0.6rem] left-[1.0625rem] w-px bg-line" />}
            <IconTile name={s.icon} tone={s.tone === 'ai' ? 'ai' : s.tone === 'warning' && s.value > 0 ? 'warning' : 'neutral'} />
            <div className="min-w-0 flex-1">
              <p className="text-[0.8125rem] text-muted">{s.label}</p>
              {s.note && <p className="text-xs text-danger">{s.note}</p>}
            </div>
            <Link href={s.href} className="text-xl font-semibold tabular-nums tracking-[-0.02em] text-ink hover:text-accent">
              {s.value.toLocaleString('en')}
            </Link>
          </li>
        ))}
      </ol>
      <dl className="grid grid-cols-2 border-t border-line">
        <Link href="/campaigns" className="border-r border-line px-5 py-3 transition-colors hover:bg-raised">
          <dt className="text-[0.8125rem] text-muted">Campaigns</dt>
          <dd className="text-lg font-semibold tabular-nums text-ink">{n('campaigns')}</dd>
        </Link>
        <Link href="/media" className="px-5 py-3 transition-colors hover:bg-raised">
          <dt className="text-[0.8125rem] text-muted">Images</dt>
          <dd className="text-lg font-semibold tabular-nums text-ink">{n('media_assets')}</dd>
        </Link>
      </dl>
    </Card>
  )
}

function RunDot({ tone, running }: { tone: Tone; running: boolean }) {
  const ring: Record<string, string> = {
    success: 'bg-success-soft text-success',
    danger: 'bg-danger-soft text-danger',
    info: 'bg-info-soft text-info',
    neutral: 'bg-sunken text-subtle',
  }
  const icon: IconName = tone === 'success' ? 'check' : tone === 'danger' ? 'x' : running ? 'loader' : 'clock'
  return (
    <span className={cx('relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface', ring[tone] ?? ring.neutral)}>
      <Icon name={icon} size={13} strokeWidth={2.25} className={running ? 'motion-safe:animate-spin' : undefined} />
    </span>
  )
}

type ReadinessState = 'ready' | 'check' | 'missing'

const READINESS_BADGE: Record<ReadinessState, { label: string; tone: Tone }> = {
  ready: { label: 'Ready', tone: 'success' },
  check: { label: 'Check', tone: 'warning' },
  missing: { label: 'Not set up', tone: 'neutral' },
}

function ReadinessCard({ readiness }: { readiness: Readiness }) {
  const state = (ready: boolean): ReadinessState => (ready ? 'ready' : 'missing')
  const rows: Array<{ label: string; state: ReadinessState; detail?: string; icon: IconName }> = [
    {
      label: 'AI writing',
      icon: 'cpu',
      // An Ollama URL always has a default, so it only counts if the server is running.
      state: readiness.ai.openai ? 'ready' : readiness.ai.ollamaConfigured ? 'check' : 'missing',
      detail: readiness.ai.openai ? 'OpenAI' : 'Local Ollama, which must be running',
    },
    { label: 'Link import', icon: 'link', state: state(readiness.ingestion.firecrawl), detail: 'Firecrawl' },
    { label: 'Media storage', icon: 'storage', state: state(readiness.storage.configured), detail: readiness.storage.provider === 'local' ? 'This computer' : readiness.storage.provider },
    { label: 'Token encryption', icon: 'key', state: state(readiness.tokenEncryption) },
    { label: 'Typefully drafts', icon: 'send', state: state(Boolean(readiness.publishing.typefully)), detail: 'LinkedIn and X' },
  ]
  const ready = rows.filter((r) => r.state === 'ready').length
  return (
    <Card className="order-5">
      <CardHeader icon="plug" title="Studio setup" description={`${ready} of ${rows.length} ready. Set in .env on the server.`} />
      <div className="px-5 pt-3">
        <div className="flex h-1.5 gap-1" aria-hidden>
          {rows.map((r) => (
            <span key={r.label} className={cx('flex-1 rounded-full', r.state === 'ready' ? 'bg-accent' : r.state === 'check' ? 'bg-warning' : 'bg-sunken')} />
          ))}
        </div>
      </div>
      <ul className="px-2 py-2">
        {rows.map((row) => {
          const badge = READINESS_BADGE[row.state]
          return (
            <li key={row.label} className="flex items-center gap-3 rounded-control px-3 py-2">
              <Icon name={row.icon} size={16} className="text-subtle" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">{row.label}</p>
                {row.detail && <p className="truncate text-xs text-muted">{row.detail}</p>}
              </div>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </li>
          )
        })}
      </ul>
      <p className="flex gap-2 border-t border-line px-5 py-3 text-xs leading-relaxed text-muted">
        <Icon name="info" size={14} className="mt-px text-subtle" />
        Approved drafts go to Typefully unscheduled. Scheduling and direct posting to each network are not built yet.
      </p>
    </Card>
  )
}
