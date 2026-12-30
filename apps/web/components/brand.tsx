import { cx } from './ui'

/** The studio mark: lines of text on a lime disc, with a dot for the approved post. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <circle cx="16" cy="16" r="16" fill="#6ae619" />
      <path d="M9.5 11.5h13M9.5 16h9M9.5 20.5h5" stroke="#111" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="21.5" cy="20.5" r="2.1" fill="#111" />
    </svg>
  )
}

/** The mark with the product name beside it. */
export function Wordmark({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <Logo className="size-8" />
      <span className={cx('text-[1.0625rem] font-semibold tracking-[-0.03em]', tone === 'dark' ? 'text-ink' : 'text-white')}>Content Studio</span>
    </span>
  )
}
