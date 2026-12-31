import { Icon, type IconName } from '../icons'
import { AiChip, Badge, PlatformBadge, cx } from '../ui'
import { Container, SectionIntro } from './primitives'

/** The two ideas the studio is built on, plus what keeps it private. */
export function Principles() {
  return (
    <section aria-labelledby="principles-title" className="bg-surface py-20 sm:py-28">
      <Container>
        <SectionIntro
          id="principles-title"
          eyebrow="What makes it different"
          title="Grounded in the source. Approved by a person."
          lede="Two rules every draft follows, and a setup that keeps your material on your own server."
          className="reveal"
        />

        <div className="mt-14 grid grid-cols-1 gap-4 lg:grid-cols-6">
          {/* Grounding: the large card. */}
          <article className="reveal relative overflow-hidden rounded-panel bg-ink p-7 text-white sm:p-9 lg:col-span-4 lg:row-span-2">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_22rem_at_100%_0%,rgb(106_230_25/0.35),transparent_65%)]" />
            <div className="relative flex h-full flex-col">
              <span className="inline-flex h-7 self-start items-center gap-2 rounded-full border border-shell-line bg-shell-raised px-3 text-[0.8125rem] font-medium text-shell-text">
                <Icon name="quote" size={13} className="text-lime" />
                Source-grounded
              </span>
              <h3 className="mt-5 max-w-lg text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.04em] sm:text-[2.125rem]">
                Drafts may only say what the source says
              </h3>
              <p className="mt-4 max-w-lg text-[0.9375rem] leading-relaxed text-shell-muted">
                The imported text is the only material the AI is given, and its instructions forbid statistics, quotes or claims the source does not support. The source stays one click away while you review, so checking a number takes seconds.
              </p>

              <div aria-hidden className="mt-8 grid gap-3 sm:grid-cols-2 lg:mt-auto lg:pt-8">
                <div className="rounded-card border border-shell-line bg-shell-raised p-4">
                  <p className="flex items-center gap-2 text-xs font-medium text-shell-muted">
                    <Icon name="link" size={12} />
                    The source
                  </p>
                  <p className="mt-2.5 text-[0.8125rem] leading-relaxed text-shell-text">
                    “…pull requests under 200 changed lines were reviewed in a median of <mark className="rounded bg-lime/25 px-0.5 text-lime">7 hours</mark>; larger ones waited <mark className="rounded bg-lime/25 px-0.5 text-lime">30</mark>…”
                  </p>
                </div>
                <div className="rounded-card border border-shell-line bg-shell-raised p-4">
                  <p className="flex items-center gap-2 text-xs font-medium text-shell-muted">
                    <Icon name="sparkles" size={12} />
                    The draft
                  </p>
                  <p className="mt-2.5 text-[0.8125rem] leading-relaxed text-shell-text">
                    PRs under 200 changed lines were reviewed in a median of <mark className="rounded bg-lime/25 px-0.5 text-lime">7 hours</mark>. Larger ones waited <mark className="rounded bg-lime/25 px-0.5 text-lime">30</mark>.
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Approval. */}
          <article className="reveal rounded-panel border border-line bg-raised p-7 lg:col-span-2">
            <IconBubble name="circleCheck" tone="lime" />
            <h3 className="mt-5 text-lg font-semibold tracking-[-0.025em] text-ink">Nothing goes out without you</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">Each draft waits for approval. Approving sends it to Typefully as an unscheduled draft; you publish from there.</p>
            <div aria-hidden className="mt-5 flex flex-wrap gap-1.5">
              <Badge tone="warning">Awaiting approval</Badge>
              <Badge tone="success">Approved</Badge>
              <Badge tone="danger">Rejected</Badge>
            </div>
          </article>

          {/* Self-hosted. */}
          <article className="reveal rounded-panel border border-line bg-raised p-7 lg:col-span-2">
            <IconBubble name="shield" />
            <h3 className="mt-5 text-lg font-semibold tracking-[-0.025em] text-ink">Runs on your server</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Your database, your storage and your API keys. Use OpenAI, or run a local model with Ollama so drafts never leave the machine.
            </p>
            <div aria-hidden className="mt-5 flex flex-wrap gap-1.5">
              <AiChip model="OpenAI" />
              <AiChip model="Ollama" />
            </div>
          </article>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <SmallPrinciple icon="layers" title="Revisions, not overwrites" body="Every edit to a draft is saved as a new revision." />
          <SmallPrinciple icon="image" title="Alt text, checked" body="Images without a description are flagged before you approve." />
          <SmallPrinciple icon="key" title="Tokens encrypted" body="Integration tokens are encrypted at rest with your own key." />
        </div>
      </Container>
    </section>
  )
}

function IconBubble({ name, tone = 'neutral' }: { name: IconName; tone?: 'neutral' | 'lime' }) {
  return (
    <span className={cx('grid size-11 place-items-center rounded-full', tone === 'lime' ? 'bg-lime text-ink' : 'bg-surface text-ink ring-1 ring-line')}>
      <Icon name={name} size={19} />
    </span>
  )
}

function SmallPrinciple({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <div className="reveal flex gap-4 rounded-card border border-line bg-raised p-5">
      <Icon aria-hidden name={icon} size={20} className="mt-0.5 shrink-0 text-accent" />
      <div>
        <h3 className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-ink">{title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
      </div>
    </div>
  )
}

const SOURCES: Array<{ icon: IconName; name: string; detail: string }> = [
  { icon: 'link', name: 'Web page', detail: 'Imported with Firecrawl' },
  { icon: 'text', name: 'Pasted text', detail: '50 to 100,000 characters' },
  { icon: 'pdf', name: 'PDF', detail: 'Up to 25 MB, with a text layer' },
  { icon: 'youtube', name: 'YouTube', detail: 'Videos with published captions' },
]

/** Exactly what goes in and what comes out, with the real limits. */
export function Formats() {
  return (
    <section id="formats" aria-labelledby="formats-title" className="scroll-mt-24 py-20 sm:py-28">
      <Container>
        <SectionIntro
          id="formats-title"
          eyebrow="Platforms and formats"
          title="Written for each platform’s limits"
          lede="Drafts are shaped for where they will run, and counted against the platform’s own limits while you edit."
          className="reveal"
        />

        <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.95fr)]">
          <PlatformCard
            platform="linkedin"
            name="LinkedIn"
            format="One post"
            sample={{ label: 'LinkedIn post', used: 579, limit: 3000 }}
            facts={[
              ['Length', 'Up to 3,000 characters'],
              ['Images', 'Up to 20'],
              ['Hand-off', 'Typefully, unscheduled'],
            ]}
          />
          <PlatformCard
            platform="x"
            name="X"
            format="A thread"
            sample={{ label: 'Post 2 of 5', used: 76, limit: 280 }}
            facts={[
              ['Length', '280 characters a post'],
              ['Images', 'Up to 4'],
              ['Hand-off', 'Typefully, unscheduled'],
            ]}
          />
          <div className="reveal rounded-panel border border-line bg-surface p-6 sm:col-span-2 sm:p-7 lg:col-span-1">
            <p className="text-sm font-semibold text-ink">Sources you can bring</p>
            <ul className="mt-4 divide-y divide-line">
              {SOURCES.map((source) => (
                <li key={source.name} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-muted ring-1 ring-line">
                    <Icon name={source.icon} size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{source.name}</span>
                    <span className="block text-[0.8125rem] text-muted">{source.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  )
}

function PlatformCard({
  platform,
  name,
  format,
  facts,
  sample,
}: {
  platform: string
  name: string
  format: string
  facts: Array<[string, string]>
  sample: { label: string; used: number; limit: number }
}) {
  return (
    <article className="reveal flex flex-col rounded-panel border border-line bg-surface p-6 transition-shadow duration-200 hover:shadow-raised sm:p-7">
      <div className="flex items-center gap-3">
        <PlatformBadge platform={platform} />
        <div>
          <h3 className="text-lg font-semibold tracking-[-0.025em] text-ink">{name}</h3>
          <p className="text-[0.8125rem] text-muted">{format}</p>
        </div>
      </div>
      <dl className="mt-6 space-y-0 divide-y divide-line rounded-card border border-line bg-raised px-4">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 py-3 text-sm">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <div aria-hidden className="mt-auto pt-6">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted">{sample.label}</span>
          <span className="font-medium text-accent tabular-nums">
            {sample.used.toLocaleString('en')} / {sample.limit.toLocaleString('en')}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-lime" style={{ width: `${Math.max(4, (sample.used / sample.limit) * 100)}%` }} />
        </div>
      </div>
    </article>
  )
}
