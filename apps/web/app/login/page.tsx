import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Icon, PlatformMark } from '@/components/icons'
import { Logo } from '@/components/brand'
import { getSession } from '@/lib/session'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage() {
  if (await getSession()) redirect('/')
  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex items-center justify-center bg-surface px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3">
            <Logo className="size-9" />
            <span className="text-lg font-semibold tracking-[-0.01em]">Content Studio</span>
          </div>
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.025em]">Sign in</h1>
          <p className="mt-1.5 text-[0.9375rem] text-muted">Use the owner account created with npm run auth:seed.</p>
          <LoginForm />
        </div>
      </section>

      {/* What the studio does, drawn rather than described. */}
      <section aria-hidden className="relative hidden overflow-hidden bg-shell lg:flex lg:items-center lg:justify-center">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_20%,rgb(63_196_180/0.16),transparent_55%)]" />
        <div className="relative w-full max-w-md px-10">
          <p className="text-[1.75rem] leading-snug font-semibold tracking-[-0.02em] text-white">
            One source in. Drafts out that say only what it says.
          </p>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-shell-muted">Nothing leaves the studio until you approve it.</p>

          <div className="mt-10 space-y-3">
            <div className="flex items-center gap-3 rounded-card border border-shell-line bg-shell-raised px-4 py-3">
              <span className="grid size-8 place-items-center rounded-control bg-shell text-shell-muted ring-1 ring-shell-line">
                <Icon name="pdf" size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="h-2 w-2/3 rounded-full bg-shell-line" />
                <div className="mt-2 h-2 w-1/2 rounded-full bg-shell-line/70" />
              </div>
            </div>
            <div className="ml-6 flex gap-3">
              {(['linkedin', 'x'] as const).map((p) => (
                <div key={p} className="flex-1 rounded-card border border-[#2b2f6b] bg-[#161b3a] px-4 py-3">
                  <div className="flex items-center gap-2 text-[#b9bbf5]">
                    <PlatformMark platform={p} size={13} />
                    <Icon name="sparkles" size={12} />
                  </div>
                  <div className="mt-3 h-2 w-full rounded-full bg-[#2b2f6b]" />
                  <div className="mt-2 h-2 w-4/5 rounded-full bg-[#2b2f6b]" />
                  <div className="mt-2 h-2 w-3/5 rounded-full bg-[#2b2f6b]" />
                </div>
              ))}
            </div>
            <div className="ml-12 flex items-center gap-3 rounded-card border border-accent/40 bg-accent/15 px-4 py-3 text-sm font-medium text-accent-bright">
              <Icon name="circleCheck" size={17} />
              Approved, saved to Typefully
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
