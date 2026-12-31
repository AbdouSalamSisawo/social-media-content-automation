import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Icon } from '@/components/icons'
import { Logo, Wordmark } from '@/components/brand'
import { Eyebrow, buttonClass } from '@/components/ui'
import { getSession } from '@/lib/session'
import { WORKSPACE_HOME } from '@/lib/routes'
import reviewShot from '../../public/landing/review.webp'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

// The landing page explains the product; this page only signs the owner in.
export default async function LoginPage() {
  if (await getSession()) redirect(WORKSPACE_HOME)
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-canvas">
      <div aria-hidden className="pointer-events-none absolute inset-0 glow-lime-faint bg-no-repeat" />

      <header className="relative mx-auto flex w-full max-w-[78rem] items-center justify-between px-5 pt-6 sm:px-8">
        <Link href="/" aria-label="Content Studio, home" className="rounded-full">
          <Wordmark />
        </Link>
        <Link href="/" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
          <Icon name="arrowLeft" size={14} />
          Back to home
        </Link>
      </header>

      <main className="relative mx-auto flex w-full max-w-[78rem] flex-1 items-center px-5 py-10 sm:px-8 lg:py-14">
        <div className="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-8">
          <section aria-labelledby="sign-in-title" className="rise mx-auto w-full max-w-[28rem] rounded-panel border border-line bg-surface p-7 shadow-raised sm:p-9 lg:max-w-none">
            <Logo className="size-10" />
            <h1 id="sign-in-title" className="mt-6 text-[1.75rem] leading-tight font-semibold tracking-[-0.04em] text-ink">
              Sign in to your studio
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Use the owner account created on the server with{' '}
              <code className="rounded bg-sunken px-1 py-0.5 whitespace-nowrap font-mono text-[0.8125rem] text-ink">npm run auth:seed</code>.
            </p>
            <LoginForm />
            <p className="mt-6 flex items-start gap-2 border-t border-line pt-5 text-[0.8125rem] leading-relaxed text-subtle">
              <Icon name="info" size={14} className="mt-0.5 shrink-0" />
              There is no public sign-up. Each studio has one owner, set up by whoever runs the server.
            </p>
          </section>

          <aside
            aria-label="About the studio"
            className="rise relative hidden overflow-hidden rounded-panel bg-ink p-9 text-white [--rise-delay:80ms] lg:flex lg:flex-col"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_24rem_at_100%_0%,rgb(106_230_25/0.32),transparent_65%)]" />
            <div className="relative mb-10">
              <Eyebrow tone="dark">Review-first</Eyebrow>
              <p className="mt-5 max-w-md text-[2rem] leading-[1.08] font-semibold tracking-[-0.045em]">Your drafts wait for you, beside their sources.</p>
              <ul className="mt-6 space-y-2.5 text-sm text-shell-muted">
                {['Drafts only say what the source says', 'Nothing is posted until you approve it', 'Approved drafts go to Typefully, unscheduled'].map((line) => (
                  <li key={line} className="flex items-center gap-2.5">
                    <span aria-hidden className="grid size-5 place-items-center rounded-full bg-lime text-ink">
                      <Icon name="check" size={11} strokeWidth={2.75} />
                    </span>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <div aria-hidden className="relative mt-auto -mr-9 -mb-9 overflow-hidden rounded-tl-[1.25rem] border-t border-l border-shell-line pt-0">
              <Image src={reviewShot} alt="" sizes="640px" className="h-[18rem] w-full object-cover object-left-top" />
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}
