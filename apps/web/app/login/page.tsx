import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { Icon, PlatformMark } from '@/components/icons'
import { Logo, Wordmark } from '@/components/brand'
import { Eyebrow, buttonClass } from '@/components/ui'
import { getSession } from '@/lib/session'
import { WORKSPACE_HOME } from '@/lib/routes'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage() {
  if (await getSession()) redirect(WORKSPACE_HOME)
  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <div aria-hidden className="pointer-events-none absolute inset-0 glow-lime bg-no-repeat" />

      <header className="relative mx-auto flex max-w-[78rem] items-center justify-between px-5 pt-6 sm:px-8">
        <Wordmark />
      </header>

      <main className="relative mx-auto max-w-[78rem] px-5 pt-12 pb-20 sm:px-8 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-16">
          <section className="text-center lg:text-left">
            <Eyebrow>Grounded · Review-first</Eyebrow>
            <h1 className="mt-6 text-[2.5rem] leading-[1.02] font-semibold tracking-[-0.05em] text-ink sm:text-[3.5rem] xl:text-[4rem]">
              One source in.
              <br />
              Posts out that you approve.
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg lg:mx-0">
              Turn a link, a PDF, a transcript or a video into LinkedIn and X drafts that say only what the source says. Nothing is posted until you approve it.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <a href="#how-it-works" className={buttonClass({ size: 'lg' })}>
                See how it works
              </a>
              <a
                href="https://github.com/AbdouSalamSisawo/social-media-content-automation#readme"
                className={buttonClass({ size: 'lg', variant: 'secondary' })}
                rel="noreferrer"
              >
                Read the docs
                <Icon name="external" size={15} />
              </a>
            </div>
          </section>

          <section id="sign-in" aria-labelledby="sign-in-title" className="rounded-panel border border-line bg-surface p-7 shadow-raised sm:p-8">
            <Logo className="size-10" />
            <h2 id="sign-in-title" className="mt-5 text-2xl font-semibold tracking-[-0.035em] text-ink">
              Sign in
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">Use the owner account created with npm run auth:seed.</p>
            <LoginForm />
          </section>
        </div>

        <div className="mt-16 lg:mt-24">
          <BrowserPreview />
        </div>
      </main>
    </div>
  )
}

/** The studio's flow, drawn as a framed screen rather than described. */
function BrowserPreview() {
  return (
    <section id="how-it-works" aria-label="How it works" className="scroll-mt-8 rounded-panel border border-white/60 bg-white/50 p-2 shadow-raised backdrop-blur-sm">
      <div className="overflow-hidden rounded-[1.375rem] border border-line bg-surface">
        <div aria-hidden className="flex items-center gap-3 border-b border-line bg-raised px-4 py-3">
          <span className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
          </span>
          <span className="mx-auto flex h-7 w-full max-w-xs items-center justify-center gap-1.5 rounded-full border border-line bg-surface text-xs text-subtle">
            <Icon name="shield" size={12} />
            your-studio.local
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <div aria-hidden className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Logo className="size-6" />
              <span className="h-2.5 w-20 rounded-full bg-sunken" />
            </span>
            <span className="hidden gap-1 rounded-full border border-line bg-raised p-1 sm:flex">
              <span className="h-6 w-16 rounded-full bg-ink" />
              <span className="h-6 w-14 rounded-full" />
              <span className="h-6 w-16 rounded-full" />
            </span>
            <span className="size-7 rounded-full bg-ink" />
          </div>

          <ol className="mt-6 grid gap-3 sm:grid-cols-3">
            <Step n={1} title="Add a source" body="A link, pasted text, a PDF or a YouTube video.">
              <div aria-hidden className="mt-4 flex items-center gap-2 rounded-full border border-line bg-raised p-1.5">
                <span className="grid size-6 place-items-center rounded-full bg-surface text-muted ring-1 ring-line">
                  <Icon name="link" size={12} />
                </span>
                <span className="h-2 flex-1 rounded-full bg-sunken" />
              </div>
            </Step>
            <Step n={2} title="Drafts are written" body="Only from what the source says, for each platform.">
              <div aria-hidden className="mt-4 flex gap-2">
                {(['linkedin', 'x'] as const).map((p) => (
                  <span key={p} className="flex flex-1 items-center gap-1.5 rounded-full border border-ai/20 bg-ai-soft px-2.5 py-1.5 text-ai">
                    <PlatformMark platform={p} size={11} />
                    <Icon name="sparkles" size={11} />
                  </span>
                ))}
              </div>
            </Step>
            <Step n={3} title="You approve" body="Approved drafts are saved to Typefully, unscheduled.">
              <div aria-hidden className="mt-4 flex items-center gap-2 rounded-full bg-lime px-3 py-1.5 text-xs font-medium text-ink">
                <Icon name="circleCheck" size={13} />
                Approved
              </div>
            </Step>
          </ol>

          <div aria-hidden className="mt-3 rounded-card border border-line bg-raised p-4">
            <div className="flex items-center justify-between">
              <span className="h-2.5 w-28 rounded-full bg-line-strong/70" />
              <span className="h-5 w-16 rounded-full bg-lime-soft" />
            </div>
            <svg viewBox="0 0 400 80" preserveAspectRatio="none" className="mt-3 h-20 w-full">
              <defs>
                <linearGradient id="login-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#6ae619" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#6ae619" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0,62 C40,58 60,40 100,44 S160,64 200,40 S260,18 300,30 S360,12 400,8 L400,80 L0,80 Z" fill="url(#login-fill)" />
              <path d="M0,62 C40,58 60,40 100,44 S160,64 200,40 S260,18 300,30 S360,12 400,8" fill="none" stroke="#38a100" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
        </div>
      </div>
    </section>
  )
}

function Step({ n, title, body, children }: { n: number; title: string; body: string; children: ReactNode }) {
  return (
    <li className="rounded-card border border-line bg-surface p-4">
      <span className="grid size-6 place-items-center rounded-full bg-ink text-[0.6875rem] font-semibold text-lime">{n}</span>
      <p className="mt-3 text-sm font-semibold tracking-[-0.01em] text-ink">{title}</p>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{body}</p>
      {children}
    </li>
  )
}
