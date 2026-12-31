import type { Metadata } from 'next'
import Link from 'next/link'
import { Icon, type IconName } from '@/components/icons'
import { Alert, Badge, ButtonLink, Card, CardHeader, EmptyState, Eyebrow, Meta, SourceTile, Sparkline, Stat, type Tone, cx } from '@/components/ui'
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
  const perDay = list.ok ? sourcesPerDay(list.data.materials.map((m) => m.created_at), 14) : []
  const setup = readinessRows(readiness)
  const setupReady = setup.filter((r) => r.state === 'ready').length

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

      {/* Key numbers, each linking to where it comes from. */}
      <section aria-label="Key numbers" className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Sources" value={n('materials').toLocaleString('en')} href="/materials" icon="sources" hint={n('materials_failed') ? <span className="text-danger">{n('materials_failed')} could not be imported</span> : 'Links, text, PDFs and videos'}>
          <Sparkline values={perDay} label="Sources added per day over the last 14 days" className="mt-4" />
        </Stat>
        <Stat
          label="Awaiting approval"
          value={waiting.toLocaleString('en')}
          href="/materials"
          icon="eye"
          tone={waiting > 0 ? 'warning' : 'neutral'}
          hint={waiting > 0 ? 'Read each against its source' : 'Nothing is waiting for you'}
        />
        <Stat label="Drafts written" value={n('drafts').toLocaleString('en')} href="/materials" icon="sparkles" tone="ai" hint={`${n('campaigns')} campaigns, ${n('media_assets')} images`} />
        <Stat label="Integrations" value={`${setupReady}/${setup.length}`} icon="plug" tone={setupReady === setup.length ? 'lime' : 'neutral'} hint={setupReady === setup.length ? 'Everything is set up' : 'Set in .env on the server'}>
          <div className="mt-4 flex h-1.5 gap-1" aria-hidden>
            {setup.map((r) => (
              <span key={r.label} className={cx('flex-1 rounded-full', r.state === 'ready' ? 'bg-lime' : r.state === 'check' ? 'bg-[#e08a12]' : 'bg-sunken')} />
            ))}
          </div>
        </Stat>
      </section>

      {/* Two columns on wide screens; on narrower ones the panels interleave by importance,
          with setup and activity side by side on tablets. */}
      <div className="flex flex-col gap-6 md:grid md:grid-cols-2 md:items-start xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="contents min-w-0 xl:block xl:space-y-6">
        {/* The review queue: the one thing that needs a person. */}
        <section aria-labelledby="queue-title" className="relative order-1 overflow-hidden md:col-span-2 xl:col-span-1 rounded-panel bg-shell text-shell-text shadow-raised">
          <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-lime/25 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-4 px-5 pt-6 pb-5 sm:px-7 sm:pt-7 sm:pb-6">
            <div>
              <Eyebrow tone="dark">
                <span id="queue-title">Review queue</span>
              </Eyebrow>
              <p className="mt-4 text-[1.5rem] leading-tight font-semibold tracking-[-0.035em] text-white sm:text-[1.75rem]">
                {waiting === 0 ? 'Nothing is waiting for you' : waiting === 1 ? 'One draft is waiting for you' : `${waiting} drafts are waiting for you`}
              </p>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-shell-muted">
                {waiting === 0
                  ? 'New drafts land here as soon as they are written. Nothing is posted until you approve it.'
                  : 'Read each one against its source, edit if needed, then approve it to send it to Typefully.'}
              </p>
            </div>
            {waiting === 0 && (
              <ButtonLink href="/create" icon="plus" variant="lime">
                Create content
              </ButtonLink>
            )}
          </div>
          {toReview.length > 0 && (
            <ul className="relative space-y-2 px-3 pb-3 sm:px-4 sm:pb-4">
              {toReview.slice(0, 5).map((m) => (
                <li key={m.id}>
                  <Link href={`/materials/${m.id}`} className="group flex items-center gap-3 rounded-card border border-shell-line bg-shell-raised px-3.5 py-3.5 transition-colors hover:border-lime/40 sm:gap-4 sm:px-4">
                    <span className="hidden size-10 shrink-0 place-items-center rounded-full bg-shell text-lime ring-1 ring-shell-line min-[420px]:grid">
                      <Icon name={sourceIconFor(m.source_type)} size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm leading-snug font-medium text-white sm:truncate">{m.title || m.source_url || 'Untitled'}</p>
                      <p className="mt-0.5 truncate text-[0.8125rem] text-shell-muted">
                        {m.campaign_title ?? sourceTypeName(m.source_type)}
                        <span className="text-[#f6c87a] sm:hidden">
                          {' · '}
                          {m.awaiting_approval_count === 1 ? '1 draft' : `${m.awaiting_approval_count} drafts`}
                        </span>
                      </p>
                    </div>
                    <span className="hidden h-6 items-center rounded-full border border-[#5c4210] bg-[#2a1f08] px-2.5 text-xs font-medium text-[#f6c87a] sm:inline-flex">
                      {m.awaiting_approval_count === 1 ? '1 draft' : `${m.awaiting_approval_count} drafts`}
                    </span>
                    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-lime px-3 text-[0.8125rem] font-medium text-ink sm:px-3.5">
                      Review
                      <Icon name="chevronRight" size={15} className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card className="order-2 min-w-0 md:col-span-2 xl:col-span-1">
          <CardHeader
            icon="sources"
            title="Recent sources"
            description="What you turned into drafts lately"
            action={
              <ButtonLink href="/materials" variant="secondary" size="sm" className="shrink-0">
                All sources
              </ButtonLink>
            }
          />
          {recentMaterials.length === 0 ? (
            <EmptyState icon="sources" title="No sources yet" action={<ButtonLink href="/create" icon="plus" size="sm">Add your first source</ButtonLink>}>
              Start from a link, pasted text, a PDF or a YouTube video.
            </EmptyState>
          ) : (
            <ul className="space-y-1 p-2">
              {recentMaterials.map((m) => {
                const status = materialStatus[m.status] ?? { label: m.status, tone: 'neutral' as const }
                return (
                  <li key={m.id}>
                    <Link href={`/materials/${m.id}`} className="flex items-center gap-3.5 rounded-[1rem] px-4 py-3 transition-colors hover:bg-raised">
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

        </div>

        <div className="contents xl:block xl:space-y-6">
        <ReadinessCard rows={setup} ready={setupReady} />

        <Card className="order-4 min-w-0">
          <CardHeader icon="clock" title="Activity" description={`What the studio did, in ${user.timezone} time`} />
          {recentRuns.length === 0 ? (
            <EmptyState icon="clock" title="No activity yet" compact>
              Imports, drafts and Typefully saves are logged here.
            </EmptyState>
          ) : (
            <ol className="px-6 py-3">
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
      </div>
    </>
  )
}

function Heading({ firstName }: { firstName?: string }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <Eyebrow className="mb-3">Overview</Eyebrow>
        <h1 className="text-[2rem] leading-[1.1] font-semibold tracking-[-0.04em] text-ink sm:text-[2.5rem]">{firstName ? `Welcome back, ${firstName}` : 'Overview'}</h1>
        <p className="mt-2 text-[0.9375rem] text-muted">What is waiting for you, and what the studio has been doing.</p>
      </div>
      <ButtonLink href="/create" icon="plus" size="lg">
        Create content
      </ButtonLink>
    </header>
  )
}

const SOURCE_ICON: Record<string, IconName> = { url: 'link', text: 'text', pdf: 'pdf', youtube: 'youtube' }
const sourceIconFor = (t: string): IconName => SOURCE_ICON[t] ?? 'pdf'

/** Sources added on each of the last `days` days, oldest first, from real timestamps. */
function sourcesPerDay(createdAt: string[], days: number) {
  const dayMs = 86_400_000
  const today = Math.floor(Date.now() / dayMs)
  const buckets = new Array<number>(days).fill(0)
  for (const t of createdAt) {
    const age = today - Math.floor(new Date(t).getTime() / dayMs)
    if (age >= 0 && age < days) buckets[days - 1 - age]! += 1
  }
  return buckets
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

type ReadinessRow = { label: string; state: ReadinessState; detail?: string; icon: IconName }

function readinessRows(readiness: Readiness): ReadinessRow[] {
  const state = (ready: boolean): ReadinessState => (ready ? 'ready' : 'missing')
  return [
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
}

function ReadinessCard({ rows, ready }: { rows: ReadinessRow[]; ready: number }) {
  return (
    <Card className="order-3 min-w-0">
      <CardHeader icon="plug" title="Studio setup" description={`${ready} of ${rows.length} ready. Set in .env on the server.`} />
      <ul className="space-y-1 p-2">
        {rows.map((row) => {
          const badge = READINESS_BADGE[row.state]
          return (
            <li key={row.label} className="flex items-center gap-3 rounded-[1rem] px-4 py-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-ink ring-1 ring-line">
                <Icon name={row.icon} size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{row.label}</p>
                {row.detail && <p className="truncate text-xs text-muted">{row.detail}</p>}
              </div>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </li>
          )
        })}
      </ul>
      <p className="flex gap-2 border-t border-line px-6 py-4 text-xs leading-relaxed text-muted">
        <Icon name="info" size={14} className="mt-px shrink-0 text-subtle" />
        Approved drafts go to Typefully unscheduled. Scheduling and direct posting to each network are not built yet.
      </p>
    </Card>
  )
}
