import Link from 'next/link'
import { Wordmark } from '../brand'
import { buttonClass } from '../ui'
import { Container } from './primitives'

const LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#formats', label: 'Formats' },
  { href: '#faq', label: 'FAQ' },
]

export function LandingNav() {
  return (
    <header className="sticky top-0 z-40 pt-3 sm:pt-4">
      <Container>
        <nav
          aria-label="Main"
          className="flex h-14 items-center justify-between gap-4 rounded-full border border-line/80 bg-surface/85 pr-2 pl-4 shadow-raised backdrop-blur-md sm:h-16 sm:pl-5"
        >
          <Link href="/" aria-label="Content Studio, home" className="shrink-0 rounded-full">
            <Wordmark />
          </Link>
          <ul className="hidden items-center gap-1 md:flex">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-full px-3.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-1.5">
            <Link href="/login" className={buttonClass({ variant: 'ghost', size: 'md', className: 'max-sm:hidden' })}>
              Sign in
            </Link>
            <Link href="/login" className={buttonClass({ size: 'md' })}>
              Get started
            </Link>
          </div>
        </nav>
      </Container>
    </header>
  )
}
