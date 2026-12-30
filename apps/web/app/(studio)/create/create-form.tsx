'use client'

import { useActionState, useState } from 'react'
import { generate, type FormState } from '../../actions'
import { Icon, PlatformMark, type IconName } from '@/components/icons'
import { Alert, Button, Field, Input, Select, Textarea, cx } from '@/components/ui'

type Source = 'url' | 'text' | 'pdf' | 'youtube'

const SOURCES: Array<{ value: Source; label: string; description: string; icon: IconName }> = [
  { value: 'url', label: 'Link', description: 'An article or web page', icon: 'link' },
  { value: 'text', label: 'Paste text', description: 'Notes, a transcript, a draft', icon: 'text' },
  { value: 'pdf', label: 'PDF', description: 'A report with selectable text', icon: 'pdf' },
  { value: 'youtube', label: 'YouTube', description: 'A video with captions', icon: 'youtube' },
]

const PLATFORMS = [
  { value: 'linkedin', label: 'LinkedIn', hint: 'One post, up to 3,000 characters' },
  { value: 'x', label: 'X', hint: 'A short thread, 280 characters a post' },
]

export function CreateForm({
  linkImportAvailable,
  aiAvailable,
  aiLocalOnly,
  campaigns,
  defaultCampaignId,
  maxPdfMb,
}: {
  linkImportAvailable: boolean
  aiAvailable: boolean
  aiLocalOnly: boolean
  campaigns: Array<{ id: string; title: string }>
  defaultCampaignId?: string
  maxPdfMb: number
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(generate, {})
  const [source, setSource] = useState<Source>(() => {
    const sent = state.values?.sourceType
    return sent === 'url' || sent === 'text' || sent === 'pdf' || sent === 'youtube' ? sent : linkImportAvailable ? 'url' : 'text'
  })
  const errors = state.fieldErrors ?? {}
  const value = (name: string) => {
    const v = state.values?.[name]
    return typeof v === 'string' ? v : ''
  }
  const chosen = state.values?.platforms
  const [platforms, setPlatforms] = useState<string[]>(() => (Array.isArray(chosen) ? chosen.map(String) : PLATFORMS.map((p) => p.value)))
  const togglePlatform = (p: string, on: boolean) => setPlatforms((all) => (on ? [...new Set([...all, p])] : all.filter((x) => x !== p)))
  const sourceLabel = SOURCES.find((s) => s.value === source)?.label ?? 'source'

  return (
    <form action={action} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-5">
        {!aiAvailable && (
          <Alert title="AI generation is not set up">Set OPENAI_API_KEY, or run Ollama locally, then restart the studio.</Alert>
        )}
        {aiAvailable && aiLocalOnly && (
          <Alert tone="warning" title="Using local Ollama">
            No OpenAI key is set, so drafts will be written by your local Ollama model. It must be running.
          </Alert>
        )}
        {state.error && <Alert>{state.error}</Alert>}

        <Step number={1} title="Choose a source" description="Drafts use this source as their only source of facts.">
          <input type="hidden" name="sourceType" value={source} />
          <div role="radiogroup" aria-label="Source type" className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
            {SOURCES.map((option) => {
              const disabled = option.value === 'url' && !linkImportAvailable
              const selected = source === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={disabled}
                  onClick={() => setSource(option.value)}
                  className={cx(
                    'group relative flex flex-col items-start gap-3 rounded-card border p-3.5 text-left transition-[border-color,background-color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50',
                    selected
                      ? 'border-accent bg-accent-soft/60 shadow-[0_0_0_1px_var(--color-accent)]'
                      : 'border-line-strong bg-surface hover:border-subtle hover:bg-raised',
                  )}
                >
                  <span
                    className={cx(
                      'grid size-9 place-items-center rounded-control ring-1 transition-colors',
                      selected ? 'bg-accent text-white ring-accent' : 'bg-raised text-muted ring-line group-hover:text-ink',
                    )}
                  >
                    <Icon name={option.icon} size={18} />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted">{option.description}</span>
                  </span>
                  {selected && (
                    <span className="absolute top-3 right-3 grid size-5 place-items-center rounded-full bg-accent text-white">
                      <Icon name="check" size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {!linkImportAvailable && (
            <p className="mt-2.5 flex items-center gap-1.5 text-[0.8125rem] text-muted">
              <Icon name="info" size={14} />
              Link import needs FIRECRAWL_API_KEY on the server. You can paste the text instead.
            </p>
          )}

          <div className="mt-5 space-y-4 border-t border-line pt-5">
            {source === 'pdf' ? (
              <>
                <Field
                  label="PDF file"
                  htmlFor="file"
                  error={errors.file}
                  hint={`Up to ${maxPdfMb} MB. The PDF needs selectable text: scanned pages cannot be read yet.`}
                >
                  <label
                    htmlFor="file"
                    className={cx(
                      'flex cursor-pointer flex-col items-center gap-2 rounded-card border border-dashed bg-raised px-4 py-6 text-center transition-colors hover:border-accent hover:bg-accent-soft/40 has-[:focus-visible]:border-accent',
                      errors.file ? 'border-danger' : 'border-line-strong',
                    )}
                  >
                    <Icon name="fileUp" size={22} className="text-subtle" />
                    <span className="text-sm text-muted">
                      <span className="font-medium text-accent">Choose a PDF</span> from your computer
                    </span>
                    <input
                      id="file"
                      name="file"
                      type="file"
                      accept="application/pdf,.pdf"
                      required
                      aria-invalid={Boolean(errors.file) || undefined}
                      aria-describedby={errors.file ? 'file-error' : undefined}
                      className="mt-1 block max-w-full text-[0.8125rem] text-muted file:mr-3 file:h-8 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3 file:text-[0.8125rem] file:font-medium file:text-ink hover:file:bg-raised"
                    />
                  </label>
                </Field>
                <Field label="Title" htmlFor="title" error={errors.title} optional hint="Defaults to the file name.">
                  <Input id="title" name="title" maxLength={200} invalid={Boolean(errors.title)} defaultValue={value('title')} />
                </Field>
              </>
            ) : source === 'youtube' ? (
              <Field
                key="youtube"
                label="YouTube video link"
                htmlFor="url"
                error={errors.url}
                hint="The video's captions are used as the source. Videos without captions cannot be used yet."
              >
                <Input
                  id="url"
                  name="url"
                  type="url"
                  inputMode="url"
                  placeholder="https://www.youtube.com/watch?v=…"
                  required
                  invalid={Boolean(errors.url)}
                  defaultValue={value('url')}
                />
              </Field>
            ) : source === 'url' ? (
              <Field key="link" label="Article or page link" htmlFor="url" error={errors.url} hint="The page text is imported, then used as the only source of facts.">
                <Input id="url" name="url" type="url" inputMode="url" placeholder="https://…" required invalid={Boolean(errors.url)} />
              </Field>
            ) : (
              <>
                <Field label="Title" htmlFor="title" error={errors.title}>
                  <Input id="title" name="title" maxLength={200} required invalid={Boolean(errors.title)} defaultValue={value('title')} />
                </Field>
                <Field label="Text" htmlFor="text" error={errors.text} hint="At least 50 characters. Notes, an article, a transcript: anything you want posts about.">
                  <Textarea id="text" name="text" minLength={50} maxLength={100000} required invalid={Boolean(errors.text)} defaultValue={value('text')} />
                </Field>
              </>
            )}
          </div>
        </Step>

        <Step number={2} title="Pick the platforms" description="One draft is written for each.">
          <fieldset aria-describedby={errors.platforms ? 'platforms-error' : undefined}>
            <legend className="sr-only">Platforms</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {PLATFORMS.map((platform) => (
                <label
                  key={platform.value}
                  className="flex cursor-pointer items-center gap-3 rounded-card border border-line-strong bg-surface p-3 transition-colors hover:bg-raised has-checked:border-accent has-checked:bg-accent-soft/60 has-checked:shadow-[0_0_0_1px_var(--color-accent)] has-[:focus-visible]:shadow-focus"
                >
                  <span className={cx('grid size-9 shrink-0 place-items-center rounded-control text-white', platform.value === 'linkedin' ? 'bg-linkedin' : 'bg-x-black')}>
                    <PlatformMark platform={platform.value} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{platform.label}</span>
                    <span className="block text-xs text-muted">{platform.hint}</span>
                  </span>
                  <input
                    type="checkbox"
                    name="platforms"
                    value={platform.value}
                    checked={platforms.includes(platform.value)}
                    onChange={(e) => togglePlatform(platform.value, e.target.checked)}
                    className="size-4 accent-accent"
                  />
                </label>
              ))}
            </div>
            {errors.platforms && (
              <p id="platforms-error" className="mt-2 flex items-center gap-1.5 text-[0.8125rem] text-danger">
                <Icon name="alert" size={14} />
                {errors.platforms}
              </p>
            )}
          </fieldset>
        </Step>

        {campaigns.length > 0 && (
          <Step number={3} title="File it under a campaign" description="Optional. The source and its drafts are kept together.">
            <Field label="Campaign" htmlFor="campaignId" error={errors.campaignId}>
              <Select id="campaignId" name="campaignId" defaultValue={value('campaignId') || defaultCampaignId || ''} className="sm:max-w-sm">
                <option value="">No campaign</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
          </Step>
        )}
      </div>

      {/* What will happen: a summary that follows the choices above. */}
      <aside className="space-y-4 lg:sticky lg:top-8">
        <div className="overflow-hidden rounded-panel border border-line bg-surface shadow-raised">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[0.9375rem] font-semibold text-ink">What you will get</h2>
            <p className="mt-0.5 text-[0.8125rem] text-muted">
              {platforms.length === 0
                ? 'Pick at least one platform.'
                : platforms.length === 1
                  ? 'One draft, waiting for your review.'
                  : `${platforms.length} drafts, each waiting for your review.`}
            </p>
          </div>
          <ol className="space-y-3 px-5 py-4">
            <Flow icon={SOURCES.find((s) => s.value === source)?.icon ?? 'link'} tone="neutral" title={`Your ${sourceLabel.toLowerCase()}`} text="Imported and kept as the record of what was said." />
            {PLATFORMS.filter((p) => platforms.includes(p.value)).map((p) => (
              <Flow key={p.value} platform={p.value} tone="ai" title={p.value === 'x' ? 'An X thread' : 'A LinkedIn post'} text="Written by AI from the source only." />
            ))}
            <Flow icon="circleCheck" tone="accent" title="Your approval" text="Edit, approve or reject. Approved drafts go to Typefully, unscheduled." last />
          </ol>
          <div className="border-t border-line bg-raised px-5 py-4">
            <Button type="submit" disabled={pending || !aiAvailable || platforms.length === 0} icon={pending ? 'loader' : 'sparkles'} className="w-full">
              {pending ? (source === 'pdf' ? 'Uploading…' : 'Starting…') : platforms.length > 1 ? 'Create drafts' : 'Create draft'}
            </Button>
            <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-muted">
              <Icon name="lock" size={12} />
              Nothing is posted automatically.
            </p>
          </div>
        </div>
      </aside>
    </form>
  )
}

function Step({ number, title, description, children }: { number: number; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby={`step-${number}`}>
      <div className="mb-4 flex items-start gap-3">
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-shell text-xs font-semibold text-accent-bright tabular-nums">
          {number}
        </span>
        <div>
          <h2 id={`step-${number}`} className="text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[0.8125rem] text-muted">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

function Flow({
  icon,
  platform,
  tone,
  title,
  text,
  last,
}: {
  icon?: IconName
  platform?: string
  tone: 'neutral' | 'ai' | 'accent'
  title: string
  text: string
  last?: boolean
}) {
  const tones = { neutral: 'bg-raised text-muted ring-line', ai: 'bg-ai-soft text-ai ring-ai/20', accent: 'bg-accent-soft text-accent-strong ring-accent/20' }
  return (
    <li className="relative flex gap-3">
      {!last && <span aria-hidden className="absolute top-9 bottom-[-0.75rem] left-[0.9375rem] w-px bg-line" />}
      <span className={cx('relative grid size-8 shrink-0 place-items-center rounded-control ring-1', tones[tone])}>
        {platform ? <PlatformMark platform={platform} size={14} /> : icon && <Icon name={icon} size={16} />}
        {tone === 'ai' && (
          <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-ai text-white ring-2 ring-surface">
            <Icon name="sparkles" size={9} strokeWidth={2.5} />
          </span>
        )}
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs leading-relaxed text-muted">{text}</p>
      </div>
    </li>
  )
}
