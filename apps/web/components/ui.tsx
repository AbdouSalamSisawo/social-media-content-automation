// Studio design system primitives (Signal). Server-safe: no client hooks here.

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

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse'
type Size = 'sm' | 'md'

const buttonVariants: Record<Variant, string> = {
  primary:
    'bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(8_100_91/0.3)] hover:bg-accent-strong disabled:bg-line-strong disabled:text-white disabled:shadow-none',
  secondary: 'bg-surface text-ink border border-line-strong shadow-card hover:bg-raised hover:border-subtle/60 disabled:text-subtle disabled:hover:bg-surface',
  ghost: 'text-muted hover:text-ink hover:bg-sunken/70 disabled:text-subtle disabled:hover:bg-transparent',
  danger: 'bg-danger text-white hover:bg-[#931f18] disabled:bg-line-strong',
  inverse: 'bg-shell-raised text-shell-text border border-shell-line hover:bg-shell-line',
}
const buttonSizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[0.8125rem] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
}
const buttonBase =
  'inline-flex items-center justify-center rounded-control font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0'

export function buttonClass({ variant = 'primary', size = 'md', className }: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cx(buttonBase, buttonSizes[size], buttonVariants[variant], className)
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: IconName }

export function Button({ variant = 'primary', size = 'md', icon, className, children, ...props }: ButtonProps) {
  return (
    <button className={buttonClass({ variant, size, className })} {...props}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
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
    <div className={cx('flex items-start justify-between gap-4 border-b border-line px-5 py-3.5', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 grid size-7 place-items-center rounded-control bg-raised text-muted ring-1 ring-line">
            <Icon name={icon} size={15} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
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
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  /** A link back to the parent page. */
  back?: { href: string; label: string }
  /** Shown before the title, such as an icon tile. */
  leading?: ReactNode
}) {
  return (
    <header className="mb-7">
      {back && (
        <Link
          href={back.href}
          className="mb-3 inline-flex items-center gap-1.5 rounded-control text-[0.8125rem] font-medium text-muted hover:text-ink"
        >
          <Icon name="arrowLeft" size={14} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-start gap-4">
          {leading}
          <div className="min-w-0">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.025em] text-ink">{title}</h1>
            {description && <div className="mt-1.5 max-w-2xl text-[0.9375rem] leading-relaxed text-muted">{description}</div>}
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
  tone?: Tone | 'ai' | 'shell'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-raised text-muted ring-line',
    accent: 'bg-accent-soft text-accent-strong ring-accent/15',
    success: 'bg-success-soft text-success ring-success/15',
    warning: 'bg-warning-soft text-warning ring-warning/15',
    danger: 'bg-danger-soft text-danger ring-danger/15',
    info: 'bg-info-soft text-info ring-info/15',
    ai: 'bg-ai-soft text-ai ring-ai/15',
    shell: 'bg-shell text-accent-bright ring-shell',
  }
  const sizes = { sm: 'size-7 rounded-[0.4rem]', md: 'size-9 rounded-control', lg: 'size-12 rounded-card' }
  const icon = { sm: 14, md: 17, lg: 22 }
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
    <span className={cx('grid shrink-0 place-items-center text-white', colour, size === 'sm' ? 'size-5 rounded-[0.3rem]' : 'size-8 rounded-control')}>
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
const dotClasses: Record<Tone, string> = {
  neutral: 'bg-subtle',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
}

export function Badge({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap',
        toneClasses[tone],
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
    <span title="Written by AI" className="inline-flex h-6 items-center gap-1.5 rounded-full bg-ai-soft px-2.5 text-xs font-medium whitespace-nowrap text-ai-strong">
      <Icon name="sparkles" size={12} />
      <span className="sr-only">Written by AI: </span>
      {model ?? 'AI draft'}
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
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-card border px-4 py-3 text-sm', toneClasses[tone], border[tone])}>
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
  'block w-full rounded-control border bg-surface px-3 text-sm text-ink shadow-[inset_0_1px_1px_rgb(15_31_41/0.04)] transition-[border-color,box-shadow] placeholder:text-subtle hover:border-subtle/70 focus:border-accent focus:shadow-focus focus:outline-none disabled:bg-raised disabled:text-subtle'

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
      className={cx(fieldBase, 'h-10', invalid ? 'border-danger' : 'border-line-strong', className)}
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
        className={cx(fieldBase, 'h-10 appearance-none pr-9', invalid ? 'border-danger' : 'border-line-strong')}
        {...props}
      />
      <Icon name="chevronDown" size={15} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-subtle" />
    </span>
  )
}

/** Search, filters and a submit button, laid out as one toolbar. */
export function FilterBar({ children, action, label }: { children: ReactNode; action: string; label: string }) {
  return (
    <form role="search" aria-label={label} action={action} className="mb-5 flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-2 shadow-card">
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
      <input type="search" className={cx(fieldBase, 'h-10 border-transparent pl-9 shadow-none hover:border-line focus:border-accent')} {...rest} />
    </label>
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
      <span className="mb-3 grid size-11 place-items-center rounded-full bg-raised text-subtle ring-1 ring-line">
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
