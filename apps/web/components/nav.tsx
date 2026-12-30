'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'
import { cx } from './ui'

const GROUPS: Array<{ label: string; items: Array<{ href: string; label: string; icon: IconName }> }> = [
  { label: 'Workspace', items: [{ href: '/', label: 'Overview', icon: 'overview' }] },
  {
    label: 'Library',
    items: [
      { href: '/campaigns', label: 'Campaigns', icon: 'campaigns' },
      { href: '/materials', label: 'Sources', icon: 'sources' },
      { href: '/media', label: 'Media', icon: 'media' },
    ],
  },
]

export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <rect width="32" height="32" rx="9" fill="#0b7d72" />
      <path d="M9 11h14M9 16h10M9 21h6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="23" cy="21" r="2.25" fill="#8fe3d6" />
    </svg>
  )
}

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
}

/** The studio frame: a dark sidebar on wide screens, a top bar with a menu on small ones. */
export function Shell({ user, signOut, children }: { user: { name: string; email: string; role: string }; signOut: ReactNode; children: ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  // Close the mobile menu after navigating.
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const sidebar = (
    <div className="flex h-full flex-col [&_*:focus-visible]:outline-accent-bright">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <Logo className="size-8" />
        <div className="leading-tight">
          <p className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-shell-text">Content Studio</p>
          <p className="text-xs text-shell-muted">Review-first drafts</p>
        </div>
      </div>

      <div className="px-3 pb-2">
        <Link
          href="/create"
          aria-current={isActive(pathname, '/create') ? 'page' : undefined}
          className={cx(
            'flex h-10 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors',
            isActive(pathname, '/create')
              ? 'bg-accent-bright text-shell'
              : 'bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] hover:bg-[#0d8f83]',
          )}
        >
          <Icon name="plus" size={16} strokeWidth={2} />
          Create drafts
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
        {GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 pb-1.5 text-xs font-medium text-shell-muted/80">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(pathname, item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'group relative flex h-9 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors',
                        active ? 'bg-shell-raised text-white' : 'text-shell-muted hover:bg-shell-raised/60 hover:text-shell-text',
                      )}
                    >
                      {active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-accent-bright" />}
                      <Icon name={item.icon} size={17} className={active ? 'text-accent-bright' : 'text-shell-muted group-hover:text-shell-text'} />
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-shell-line p-3">
        <div className="flex items-center gap-3 rounded-control px-2 py-2">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-shell-raised text-xs font-semibold text-accent-bright ring-1 ring-shell-line">
            {initials || '?'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-shell-text">{user.name}</p>
            <p className="truncate text-xs text-shell-muted">{user.email}</p>
          </div>
          {signOut}
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      {/* Wide screens: a fixed sidebar. */}
      <aside className="sticky top-0 hidden h-screen bg-shell lg:block">{sidebar}</aside>

      {/* Small screens: a top bar, and the same sidebar as a drawer. */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-shell px-4 lg:hidden">
        <Link href="/" className="flex items-center gap-2.5 text-[0.9375rem] font-semibold text-shell-text">
          <Logo className="size-7" />
          Content Studio
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen(true)}
          className="grid size-10 place-items-center rounded-control text-shell-text hover:bg-shell-raised"
        >
          <Icon name="menu" size={20} aria-label="Open menu" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" id="mobile-nav" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-shell/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[17rem] max-w-[85vw] bg-shell shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-4 right-3 grid size-9 place-items-center rounded-control text-shell-muted hover:bg-shell-raised hover:text-shell-text"
            >
              <Icon name="x" size={18} aria-label="Close menu" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <main id="main" className="min-w-0">
        <div className="mx-auto w-full max-w-[76rem] px-4 py-7 sm:px-6 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  )
}
