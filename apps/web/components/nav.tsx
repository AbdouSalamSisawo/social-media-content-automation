'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Logo, Wordmark } from './brand'
import { Icon, type IconName } from './icons'
import { cx } from './ui'

export { Logo }

const NAV: Array<{ href: string; label: string; icon: IconName }> = [
  { href: '/', label: 'Overview', icon: 'overview' },
  { href: '/create', label: 'Create', icon: 'plus' },
  { href: '/campaigns', label: 'Campaigns', icon: 'campaigns' },
  { href: '/materials', label: 'Sources', icon: 'sources' },
  { href: '/media', label: 'Media', icon: 'media' },
]

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
}

type User = { name: string; email: string; role: string }

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?'

/** Closes on Escape and on a click outside `ref`. */
function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close()
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open, close, ref])
}

function UserMenu({ user, signOut }: { user: User; signOut: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, () => setOpen(false), ref)
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface pr-2.5 pl-1 transition-colors hover:border-ink/20"
      >
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-lime">
          {initialsOf(user.name)}
        </span>
        <span className="hidden max-w-32 truncate text-sm font-medium text-ink xl:inline">{user.name}</span>
        <Icon name="chevronDown" size={15} className={cx('text-subtle transition-transform', open && 'rotate-180')} aria-label="Account menu" />
      </button>
      {open && (
        <div role="menu" className="absolute top-12 right-0 z-50 w-64 overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-raised">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[0.8125rem] text-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          {signOut}
        </div>
      )}
    </div>
  )
}

/** The studio frame: a floating top bar with pill tabs, and a drawer on small screens. */
export function Shell({ user, signOut, children }: { user: User; signOut: ReactNode; children: ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const drawer = useRef<HTMLDivElement>(null)

  // Close the drawer after navigating.
  useEffect(() => setOpen(false), [pathname])
  useDismiss(open, () => setOpen(false), drawer)

  return (
    <div className="min-h-screen glow-lime-faint bg-no-repeat">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white">
        Skip to content
      </a>

      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="mx-auto flex h-16 max-w-[78rem] items-center gap-3 rounded-full border border-line bg-surface/85 pr-2.5 pl-4 shadow-raised backdrop-blur-md sm:pl-5">
          <Link href="/" aria-label="Content Studio, overview" className="shrink-0 rounded-full">
            <Wordmark />
          </Link>

          <nav aria-label="Main" className="mx-auto hidden lg:block">
            <ul className="flex items-center gap-1 rounded-full border border-line bg-raised p-1">
              {NAV.map((item) => {
                const active = isActive(pathname, item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'flex h-9 items-center rounded-full px-4 text-sm font-medium transition-colors',
                        active ? 'bg-ink text-white shadow-[0_1px_2px_rgb(17_17_17/0.25)]' : 'text-muted hover:bg-surface hover:text-ink',
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <Link
              href="/create"
              className="hidden h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-[#2a2a2a] sm:flex"
            >
              <Icon name="plus" size={16} strokeWidth={2.25} />
              Create content
            </Link>
            <div className="hidden lg:block">
              <UserMenu user={user} signOut={signOut} />
            </div>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen(true)}
              className="grid size-10 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-raised lg:hidden"
            >
              <Icon name="menu" size={18} aria-label="Open menu" />
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" id="mobile-nav" role="dialog" aria-modal="true" aria-label="Menu">
          <div aria-hidden className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" />
          <div ref={drawer} className="absolute inset-y-3 right-3 flex w-[19rem] max-w-[calc(100vw-1.5rem)] flex-col rounded-panel border border-line bg-surface p-4 shadow-raised">
            <div className="flex items-center justify-between pb-4">
              <Wordmark />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-full border border-line text-muted hover:bg-raised hover:text-ink"
              >
                <Icon name="x" size={17} aria-label="Close menu" />
              </button>
            </div>
            <nav aria-label="Main" className="flex-1">
              <ul className="space-y-1">
                {NAV.map((item) => {
                  const active = isActive(pathname, item.href)
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={cx(
                          'flex h-11 items-center gap-3 rounded-full px-4 text-[0.9375rem] font-medium transition-colors',
                          active ? 'bg-ink text-white' : 'text-ink hover:bg-raised',
                        )}
                      >
                        <Icon name={item.icon} size={17} className={active ? 'text-lime' : 'text-subtle'} />
                        {item.label}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>
            <div className="mt-4 rounded-card border border-line bg-raised p-3">
              <div className="flex items-center gap-3 px-1 pb-2">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-lime">
                  {initialsOf(user.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                  <p className="truncate text-[0.8125rem] text-muted">{user.email}</p>
                </div>
              </div>
              {signOut}
            </div>
          </div>
        </div>
      )}

      <main id="main" className="min-w-0">
        <div className="mx-auto w-full max-w-[78rem] px-4 pt-8 pb-16 sm:px-6 lg:px-8 lg:pt-10">{children}</div>
      </main>
    </div>
  )
}
