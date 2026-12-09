import type { ReactNode } from 'react'
import { logout } from '../actions'
import { Nav } from '@/components/nav'
import { Button } from '@/components/ui'
import { requireSession } from '@/lib/session'

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const user = await requireSession()
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-3 px-4 py-4 md:px-5 md:py-5">
          <span className="flex items-center gap-2.5 font-semibold tracking-tight">
            <svg aria-hidden viewBox="0 0 32 32" className="size-7">
              <rect width="32" height="32" rx="8" className="fill-accent" />
              <path d="M9 11h14M9 16h10M9 21h6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            Content Studio
          </span>
        </div>
        <div className="px-3 pb-3 md:flex-1">
          <Nav />
        </div>
        <div className="hidden border-t border-line px-5 py-4 md:block">
          <p className="truncate text-sm font-medium text-ink">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
          <form action={logout} className="mt-3">
            <Button variant="secondary" type="submit" className="w-full">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">{children}</main>
      <form action={logout} className="border-t border-line px-4 py-4 md:hidden">
        <Button variant="secondary" type="submit" className="w-full">
          Sign out ({user.email})
        </Button>
      </form>
    </div>
  )
}
