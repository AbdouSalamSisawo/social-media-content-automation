import type { ReactNode } from 'react'
import { Icon } from '../icons'
import { Eyebrow, cx } from '../ui'

/** The page's content width, shared by every section. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto w-full max-w-[78rem] px-5 sm:px-8', className)}>{children}</div>
}

/** A section's eyebrow, heading and lede. */
export function SectionIntro({
  eyebrow,
  title,
  lede,
  id,
  align = 'center',
  className,
}: {
  eyebrow: string
  title: ReactNode
  lede?: ReactNode
  id: string
  align?: 'center' | 'left'
  className?: string
}) {
  return (
    <div className={cx(align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-xl', className)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 id={id} className="mt-5 text-[2rem] leading-[1.05] font-semibold tracking-[-0.045em] text-ink sm:text-[2.75rem]">
        {title}
      </h2>
      {lede && <p className="mt-4 text-base leading-relaxed text-muted sm:text-[1.0625rem]">{lede}</p>}
    </div>
  )
}

/** A browser window around a real screenshot of the studio. */
export function BrowserFrame({ children, path, className }: { children: ReactNode; path: string; className?: string }) {
  return (
    <div className={cx('rounded-[1.5rem] border border-white/70 bg-white/55 p-1.5 shadow-raised backdrop-blur-sm sm:p-2', className)}>
      <div className="overflow-hidden rounded-[1.125rem] border border-line bg-surface">
        <div aria-hidden className="flex items-center gap-3 border-b border-line bg-raised px-3.5 py-2.5">
          <span className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
          </span>
          <span className="mx-auto flex h-6 w-full max-w-[16rem] items-center justify-center gap-1.5 rounded-full border border-line bg-surface text-[0.6875rem] text-subtle">
            <Icon name="lock" size={11} />
            your-studio{path}
          </span>
          <span className="w-[2.625rem]" />
        </div>
        {children}
      </div>
    </div>
  )
}

/** A small check-marked line, for lists of facts. */
export function Check({ children, tone = 'lime' }: { children: ReactNode; tone?: 'lime' | 'muted' }) {
  return (
    <li className="flex gap-3 text-[0.9375rem] leading-relaxed text-ink/85">
      <span
        aria-hidden
        className={cx(
          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
          tone === 'lime' ? 'bg-lime text-ink' : 'bg-sunken text-muted',
        )}
      >
        <Icon name={tone === 'lime' ? 'check' : 'x'} size={12} strokeWidth={2.5} />
      </span>
      <span>{children}</span>
    </li>
  )
}
