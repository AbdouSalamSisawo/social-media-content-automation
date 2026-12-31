// Studio design system primitives. Server-safe: no client hooks here.

import Link from 'next/link'
import type { Tone } from '@/lib/tone'
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { Icon, PlatformMark, type IconName } from './icons'

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ')

/* ---------- Buttons ---------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse' | 'lime'
type Size = 'sm' | 'md' | 'lg'

/* Every button is a pill. Primary is near-black; lime is kept for the rare
   call to action that sits on a dark surface. */
const buttonVariants: Record<Variant, string> = {
  primary: 'bg-ink text-white shadow-[0_1px_2px_rgb(17_17_17/0.2)] hover:bg-[#2a2a2a] disabled:bg-line-strong disabled:text-white disabled:shadow-none',
  secondary: 'bg-surface text-ink border border-line-strong shadow-card hover:border-ink/25 hover:bg-raised disabled:text-subtle disabled:hover:bg-surface',
  ghost: 'text-muted hover:text-ink hover:bg-sunken disabled:text-subtle disabled:hover:bg-transparent',
  danger: 'bg-danger text-white hover:bg-[#9f1239] disabled:bg-line-strong',
  inverse: 'bg-white text-ink hover:bg-white/90',
  lime: 'bg-lime text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.4)] hover:bg-[#5fd312]',
}
const buttonSizes: Record<Size, string> = {
  sm: 'h-8 px-3.5 text-[0.8125rem] gap-1.5',
  md: 'h-10 px-5 text-sm gap-2',
  lg: 'h-12 px-6 text-[0.9375rem] gap-2',
}
const buttonBase =
  'inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0'

export function buttonClass({ variant = 'primary', size = 'md', className }: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cx(buttonBase, buttonSizes[size], buttonVariants[variant], className)
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: IconName }

export function Button({ variant = 'primary', size = 'md', icon, className, children, ...props }: ButtonProps) {
  return (
    <button className={buttonClass({ variant, size, className })} {...props}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} className={icon === 'loader' ? 'motion-safe:animate-spin' : undefined} />}
      {children}
    </button>
  )
}

/** A link that looks like a button: for navigation, never for actions. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  icon,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; icon?: IconName }) {
  return (
    <Link className={buttonClass({ variant, size, className })} {...props}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </Link>
  )
}

/* ---------- Surfaces ---------- */

export function Card({ children, className, as: Tag = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' }) {
  return <Tag className={cx('rounded-card border border-line bg-surface shadow-card', className)}>{children}</Tag>
}

export function CardHeader({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  icon?: IconName
  className?: string
}) {
  return (
    <div className={cx('flex items-start justify-between gap-4 border-b border-line px-6 py-4', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-ink ring-1 ring-line">
            <Icon name={icon} size={15} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-[-0.02em] text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[0.8125rem] text-muted">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  action,
  back,
  leading,
  eyebrow,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  /** A link back to the parent page. */
  back?: { href: string; label: string }
  /** Shown before the title, such as an icon tile. */
  leading?: ReactNode
  /** A small pill label above the title. */
  eyebrow?: ReactNode
}) {
  return (
    <header className="mb-8">
      {back && (
        <Link
          href={back.href}
          className="mb-4 inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface pr-3.5 pl-2.5 text-[0.8125rem] font-medium text-muted shadow-card transition-colors hover:text-ink"
        >
          <Icon name="arrowLeft" size={14} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-start gap-4">
          {leading}
          <div className="min-w-0">
            {eyebrow && <Eyebrow className="mb-3">{eyebrow}</Eyebrow>}
            <h1 className="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.04em] text-ink sm:text-[2.375rem]">{title}</h1>
            {description && <div className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">{description}</div>}
          </div>
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
    </header>
  )
}

/** A small square holding an icon; the tone says what kind of thing it is. */
export function IconTile({
  name,
  tone = 'neutral',
  size = 'md',
  className,
}: {
  name: IconName
  tone?: Tone | 'ai' | 'shell' | 'lime'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-raised text-ink ring-line',
    accent: 'bg-lime-soft text-accent-strong ring-lime/40',
    lime: 'bg-lime text-ink ring-lime-deep/20',
    success: 'bg-success-soft text-success ring-success/15',
    warning: 'bg-warning-soft text-warning ring-warning/15',
    danger: 'bg-danger-soft text-danger ring-danger/15',
    info: 'bg-info-soft text-info ring-info/15',
    ai: 'bg-ai-soft text-ai ring-ai/15',
    shell: 'bg-shell text-lime ring-shell',
  }
  const sizes = { sm: 'size-8 rounded-full', md: 'size-10 rounded-full', lg: 'size-14 rounded-[1.125rem]' }
  const icon = { sm: 14, md: 17, lg: 24 }
  return (
    <span className={cx('grid shrink-0 place-items-center ring-1', sizes[size], tones[tone], className)}>
      <Icon name={name} size={icon[size]} />
    </span>
  )
}

const SOURCE_ICONS: Record<string, IconName> = { url: 'link', text: 'text', pdf: 'pdf', youtube: 'youtube', image: 'image', video: 'youtube' }
export const sourceIcon = (type: string): IconName => SOURCE_ICONS[type] ?? 'pdf'

export function SourceTile({ type, size = 'md' }: { type: string; size?: 'sm' | 'md' | 'lg' }) {
  return <IconTile name={sourceIcon(type)} size={size} />
}

/** A platform's mark on its own colour: where a draft is headed. */
export function PlatformBadge({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' }) {
  const colour = platform === 'linkedin' ? 'bg-linkedin' : platform === 'x' ? 'bg-x-black' : 'bg-subtle'
  return (
    <span className={cx('grid shrink-0 place-items-center text-white', colour, size === 'sm' ? 'size-5 rounded-full' : 'size-9 rounded-full')}>
      <PlatformMark platform={platform} size={size === 'sm' ? 11 : 15} />
    </span>
  )
}

/* ---------- Status ---------- */

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-sunken text-muted',
  accent: 'bg-accent-soft text-accent-strong',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
}
/* Badges are bordered pills with a status dot; the dot carries the colour. */
const badgeClasses: Record<Tone, string> = {
  neutral: 'border-line-strong bg-surface text-muted',
  accent: 'border-lime/50 bg-accent-soft text-accent-strong',
  success: 'border-lime/50 bg-accent-soft text-accent-strong',
  warning: 'border-[#f2c98a] bg-warning-soft text-warning',
  danger: 'border-[#f7b9c6] bg-danger-soft text-danger',
  info: 'border-[#bcd2f3] bg-info-soft text-info',
}
const dotClasses: Record<Tone, string> = {
  neutral: 'bg-subtle/70',
  accent: 'bg-lime-deep',
  success: 'bg-lime-deep',
  warning: 'bg-[#e08a12]',
  danger: 'bg-danger',
  info: 'bg-info',
}

export function Badge({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        badgeClasses[tone],
      )}
    >
      {dot && <span aria-hidden className={cx('size-1.5 rounded-full', dotClasses[tone])} />}
      {children}
    </span>
  )
}

/** Marks content the AI wrote, with the model when it is known. */
export function AiChip({ model }: { model?: string | null }) {
  return (
    <span title="Written by AI" className="inline-flex h-6 items-center gap-1.5 rounded-full border border-ai/20 bg-ai-soft px-2.5 text-xs font-medium whitespace-nowrap text-ai-strong">
      <Icon name="sparkles" size={12} />
      <span className="sr-only">Written by AI: </span>
      {model ?? 'AI draft'}
    </span>
  )
}

/** A small pill label with a lime dot, used above headings. */
export function Eyebrow({ children, className, tone = 'light' }: { children: ReactNode; className?: string; tone?: 'light' | 'dark' }) {
  return (
    <span
      className={cx(
        'inline-flex h-7 items-center gap-2 rounded-full border px-3 text-[0.8125rem] font-medium',
        tone === 'dark' ? 'border-shell-line bg-shell-raised text-shell-text' : 'border-line bg-surface text-ink shadow-card',
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-lime shadow-[0_0_0_3px_rgb(106_230_25/0.2)]" />
      {children}
    </span>
  )
}

/** A platform as a pill with its mark and name. */
export function PlatformChip({ platform, label }: { platform: string; label?: string }) {
  const name = label ?? (platform === 'linkedin' ? 'LinkedIn' : platform === 'x' ? 'X' : platform)
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface pr-3 pl-1 text-[0.8125rem] font-medium text-ink">
      <PlatformBadge platform={platform} size="sm" />
      {name}
    </span>
  )
}

const ALERT_ICON: Record<string, IconName> = { danger: 'alert', warning: 'warning', success: 'circleCheck', info: 'info' }

export function Alert({ tone = 'danger', title, children }: { tone?: Exclude<Tone, 'neutral' | 'accent'>; title?: ReactNode; children?: ReactNode }) {
  const border: Record<string, string> = {
    danger: 'border-danger/20',
    warning: 'border-warning/20',
    success: 'border-success/20',
    info: 'border-info/20',
  }
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-card border px-5 py-3.5 text-sm', toneClasses[tone], border[tone])}>
      <Icon name={ALERT_ICON[tone] ?? 'info'} size={17} className="mt-px" />
      <div className="min-w-0 flex-1 leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx('text-ink/80', Boolean(title) && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  )
}

/* ---------- Form controls ---------- */

const fieldBase =
  'block w-full rounded-control border bg-surface px-3.5 text-sm text-ink transition-[border-color,box-shadow] placeholder:text-subtle hover:border-ink/25 focus:border-lime-deep focus:shadow-focus focus:outline-none disabled:bg-raised disabled:text-subtle'

export function Field({
  label,
  hint,
  error,
  htmlFor,
  optional,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: string
  htmlFor: string
  optional?: boolean
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-2 text-[0.8125rem] font-medium text-ink">
        {label}
        {optional && <span className="font-normal text-subtle">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-1.5 flex items-center gap-1.5 text-[0.8125rem] text-danger">
          <Icon name="alert" size={14} />
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted">{hint}</p>
      )}
    </div>
  )
}

export function Input({ invalid, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
      className={cx(fieldBase, 'h-11', invalid ? 'border-danger' : 'border-line-strong', className)}
      {...props}
    />
  )
}

export function Textarea({ invalid, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
      className={cx(fieldBase, 'py-2.5 leading-relaxed', !className?.includes('min-h-') && 'min-h-48', invalid ? 'border-danger' : 'border-line-strong', className)}
      {...props}
    />
  )
}

/** A native select with the studio's chevron. className sizes the control. */
export function Select({ invalid, className, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <span className={cx('relative block', className)}>
      <select
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && props.id ? `${props.id}-error` : undefined}
        className={cx(fieldBase, 'h-11 appearance-none pr-9', invalid ? 'border-danger' : 'border-line-strong')}
        {...props}
      />
      <Icon name="chevronDown" size={15} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-subtle" />
    </span>
  )
}

/** Search, filters and a submit button, laid out as one toolbar. */
export function FilterBar({ children, action, label }: { children: ReactNode; action: string; label: string }) {
  return (
    <form role="search" aria-label={label} action={action} className="mb-6 flex flex-wrap items-center gap-2 rounded-[1.5rem] border border-line bg-surface p-1.5 shadow-card sm:rounded-full [&_select]:h-10 [&_select]:rounded-full">
      {children}
    </form>
  )
}

export function SearchInput(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, className, ...rest } = props
  return (
    <label className={cx('relative min-w-48 flex-1', className)}>
      <span className="sr-only">{label}</span>
      <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
      <input type="search" className={cx(fieldBase, 'h-10 rounded-full border-transparent bg-raised pl-9 hover:border-line focus:border-lime-deep')} {...rest} />
    </label>
  )
}

/** Pill tabs that navigate: one dark pill marks the current choice. */
export function SegmentedLinks({ items, label, className }: { items: Array<{ href: string; label: ReactNode; current: boolean; count?: number }>; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cx('inline-flex items-center gap-1 rounded-full border border-line bg-surface p-1 shadow-card', className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          className={cx(
            'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-medium transition-colors',
            item.current ? 'bg-ink text-white' : 'text-muted hover:bg-sunken hover:text-ink',
          )}
        >
          {item.label}
          {item.count !== undefined && (
            <span className={cx('rounded-full px-1.5 text-[0.6875rem] tabular-nums', item.current ? 'bg-white/15' : 'bg-sunken')}>{item.count}</span>
          )}
        </Link>
      ))}
    </nav>
  )
}

/** A key number in a bento card. */
export function Stat({
  label,
  value,
  href,
  hint,
  icon,
  tone = 'neutral',
  children,
}: {
  label: ReactNode
  value: ReactNode
  href?: string
  hint?: ReactNode
  icon?: IconName
  tone?: 'neutral' | 'lime' | 'warning' | 'ai'
  children?: ReactNode
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2 sm:items-center sm:gap-3">
        <p className="pt-1.5 text-[0.8125rem] leading-snug font-medium text-muted sm:pt-0">{label}</p>
        {icon && <IconTile name={icon} size="sm" tone={tone === 'neutral' ? 'neutral' : tone} />}
      </div>
      <p className="mt-3 text-[1.875rem] leading-none font-semibold tracking-[-0.045em] text-ink tabular-nums sm:text-[2.25rem]">{value}</p>
      {hint && <div className="mt-2 text-xs leading-snug text-muted sm:text-[0.8125rem]">{hint}</div>}
      {children}
    </>
  )
  const cls = 'block rounded-card border border-line bg-surface p-4 shadow-card sm:p-5'
  return href ? (
    <Link href={href} className={cx(cls, 'transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-ink/20 hover:shadow-raised')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** A small area chart of real counts. Draws nothing when there is no data. */
export function Sparkline({ values, label, className }: { values: number[]; label: string; className?: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null
  const w = 160
  const h = 40
  const max = Math.max(...values)
  const step = w / (values.length - 1)
  const pts = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 8)] as const)
  const id = `spark-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} className={cx('h-10 w-full', className)}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#6ae619" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#6ae619" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="#38a100" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/* ---------- Empty, loading ---------- */

export function EmptyState({
  title,
  children,
  icon = 'inbox',
  action,
  compact,
}: {
  title: ReactNode
  children?: ReactNode
  icon?: IconName
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={cx('flex flex-col items-center px-6 text-center', compact ? 'py-8' : 'py-14')}>
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-lime-soft text-accent-strong ring-8 ring-lime-soft/40">
        <Icon name={icon} size={20} />
      </span>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[0.8125rem] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** A label and value pair for detail panels. */
export function Detail({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-[0.8125rem]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-ink">{children}</dd>
    </div>
  )
}

/** Inline metadata items, spaced rather than joined with separators. */
export function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted', className)}>{children}</span>
}

export { cx, Icon }
export type { Tone, IconName }
