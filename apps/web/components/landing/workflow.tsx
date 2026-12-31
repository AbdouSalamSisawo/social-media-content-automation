import type { ReactNode } from 'react'
import { Icon, type IconName } from '../icons'
import { AiChip, Badge, PlatformBadge, cx } from '../ui'
import { Check, Container, SectionIntro } from './primitives'

const INPUTS: Array<{ icon: IconName; label: string }> = [
  { icon: 'link', label: 'Web pages' },
  { icon: 'pdf', label: 'PDFs' },
  { icon: 'youtube', label: 'YouTube captions' },
  { icon: 'text', label: 'Pasted text' },
]

/** What goes in and what comes out, in one line. */
export function WorksWith() {
  return (
    <section aria-label="Inputs and outputs" className="border-y border-line bg-surface/60 py-7">
      <Container className="flex flex-col items-center gap-4 lg:flex-row lg:justify-between">
        <p className="text-[0.8125rem] font-medium text-subtle">From the sources you already have</p>
        <ul className="flex flex-wrap items-center justify-center gap-2">
          {INPUTS.map((input) => (
            <li key={input.label} className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-ink shadow-card">
              <Icon name={input.icon} size={15} className="text-muted" />
              {input.label}
            </li>
          ))}
          <li aria-hidden className="px-1 text-subtle">
            <Icon name="chevronRight" size={16} />
          </li>
          {(['linkedin', 'x'] as const).map((p) => (
            <li key={p} className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface pr-3.5 pl-1.5 text-sm font-medium text-ink shadow-card">
              <PlatformBadge platform={p} size="sm" />
              {p === 'linkedin' ? 'LinkedIn' : 'X'}
            </li>
          ))}
          <li aria-hidden className="px-1 text-subtle">
            <Icon name="chevronRight" size={16} />
          </li>
          <li className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-3.5 text-sm font-medium text-white">
            <Icon name="send" size={14} className="text-lime" />
            Typefully
          </li>
        </ul>
      </Container>
    </section>
  )
}

/** Why the studio works the way it does, with the facts that hold it to that. */
export function Approach() {
  return (
    <section aria-labelledby="approach-title" className="py-20 sm:py-28">
      <Container>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          <div className="reveal">
            <SectionIntro
              id="approach-title"
              align="left"
              eyebrow="Why it exists"
              title="AI drafts are fast. Checking them is the slow part."
              lede="A general chatbot will happily add a statistic you never wrote or a claim your report never made. Every post then has to be fact-checked from scratch. The studio narrows the job instead: one source, drafts written from that source, and a person who signs off."
            />
          </div>

          <div className="reveal grid gap-4 sm:grid-cols-2">
            <div className="rounded-card border border-line bg-surface p-6">
              <p className="text-sm font-semibold text-muted">The usual way</p>
              <ul className="mt-4 space-y-3">
                <Check tone="muted">Paste a link into a chat and hope it read the page</Check>
                <Check tone="muted">Numbers and quotes drift from the original</Check>
                <Check tone="muted">Drafts scattered across tabs and documents</Check>
              </ul>
            </div>
            <div className="rounded-card border border-lime/50 bg-accent-soft p-6">
              <p className="text-sm font-semibold text-accent">In the studio</p>
              <ul className="mt-4 space-y-3">
                <Check>The source is imported and kept next to its drafts</Check>
                <Check>Drafts are told to use that source as their only facts</Check>
                <Check>Each draft waits for your edit, approval or rejection</Check>
              </ul>
            </div>
            <dl className="grid grid-cols-3 divide-x divide-line rounded-card border border-line bg-surface sm:col-span-2">
              <Figure value="4" label="ways to bring a source" />
              <Figure value="2" label="formats per source" />
              <Figure value="0" label="posts sent unapproved" />
            </dl>
          </div>
        </div>
      </Container>
    </section>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse justify-end gap-1.5 p-4 text-center sm:p-5">
      <dt className="text-xs leading-snug text-muted sm:text-[0.8125rem]">{label}</dt>
      <dd className="text-[2rem] leading-none font-semibold tracking-[-0.05em] text-ink sm:text-[2.5rem]">{value}</dd>
    </div>
  )
}

const STEPS: Array<{ title: string; body: string; visual: ReactNode }> = [
  {
    title: 'Add a source',
    body: 'Paste a link or your own text, upload a PDF, or pick a YouTube video with captions.',
    visual: (
      <div className="flex items-center gap-2 rounded-full border border-line bg-surface p-1.5 shadow-card">
        <span className="grid size-7 place-items-center rounded-full bg-sunken text-muted">
          <Icon name="link" size={13} />
        </span>
        <span className="truncate text-xs text-muted">engineering.example.com/blog/…</span>
      </div>
    ),
  },
  {
    title: 'Drafts are written',
    body: 'One draft per platform, written only from what the source says.',
    visual: (
      <div className="flex flex-wrap gap-1.5">
        <AiChip model="LinkedIn post" />
        <AiChip model="X thread" />
      </div>
    ),
  },
  {
    title: 'You review',
    body: 'Read each draft beside its source. Edit it, attach images, or reject it.',
    visual: (
      <div className="flex items-center justify-between gap-2 rounded-full border border-line bg-surface py-1.5 pr-1.5 pl-3 shadow-card">
        <span className="text-xs text-muted">579 / 3,000</span>
        <Badge tone="warning">Awaiting approval</Badge>
      </div>
    ),
  },
  {
    title: 'Approve and hand off',
    body: 'Approved drafts go to Typefully, unscheduled, for you to publish when ready.',
    visual: (
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-lime px-3 text-xs font-medium text-ink">
          <Icon name="check" size={13} strokeWidth={2.5} />
          Approve
        </span>
        <Icon name="chevronRight" size={14} className="text-subtle" />
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-xs font-medium text-white">
          <Icon name="send" size={12} className="text-lime" />
          Typefully
        </span>
      </div>
    ),
  },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-24 bg-surface py-20 sm:py-28">
      <Container>
        <SectionIntro
          id="how-title"
          eyebrow="How it works"
          title="From source to approved draft in four steps"
          lede="The same path every time, so you always know what was written, from what, and who signed it off."
          className="reveal"
        />
        <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className={cx(
                'reveal group relative flex flex-col rounded-card border border-line bg-raised p-5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-raised',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="grid size-8 place-items-center rounded-full bg-ink text-[0.8125rem] font-semibold text-lime">{i + 1}</span>
                {i < STEPS.length - 1 && <Icon aria-hidden name="chevronRight" size={16} className="hidden text-line-strong lg:block" />}
              </div>
              <h3 className="mt-5 text-base font-semibold tracking-[-0.02em] text-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
              <div aria-hidden className="mt-auto pt-6">
                {step.visual}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 flex items-center justify-center gap-2 text-center text-[0.8125rem] text-subtle">
          <Icon name="info" size={13} />
          Scheduling and posting stay in Typefully. The studio does not publish on its own.
        </p>
      </Container>
    </section>
  )
}
