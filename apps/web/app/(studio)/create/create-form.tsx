'use client'

import { useActionState, useState } from 'react'
import { generate, type FormState } from '../../actions'
import { Alert, Button, Card, Field, Input, Select, Textarea, cx } from '@/components/ui'

type Source = 'url' | 'text' | 'pdf' | 'youtube'

const PLATFORMS = [
  { value: 'linkedin', label: 'LinkedIn', hint: 'One post' },
  { value: 'x', label: 'X', hint: 'A short thread' },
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

  return (
    <form action={action} className="max-w-3xl space-y-6">
      {!aiAvailable && (
        <Alert title="AI generation is not configured">Set OPENAI_API_KEY, or run Ollama locally, then restart the studio.</Alert>
      )}
      {aiAvailable && aiLocalOnly && (
        <Alert tone="warning" title="Using local Ollama">
          No OpenAI key is set, so drafts will be written by your local Ollama model. It must be running.
        </Alert>
      )}
      {state.error && <Alert>{state.error}</Alert>}

      <Card className="p-5">
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Source</legend>
          <input type="hidden" name="sourceType" value={source} />
          <div role="radiogroup" aria-label="Source type" className="mt-3 grid grid-cols-2 gap-2 sm:max-w-lg sm:grid-cols-4">
            {(
              [
                { value: 'url', label: 'Link', disabled: !linkImportAvailable },
                { value: 'text', label: 'Paste text', disabled: false },
                { value: 'pdf', label: 'PDF', disabled: false },
                { value: 'youtube', label: 'YouTube', disabled: false },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={source === option.value}
                disabled={option.disabled}
                onClick={() => setSource(option.value)}
                className={cx(
                  'rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  source === option.value
                    ? 'border-accent bg-accent-soft text-accent-strong'
                    : 'border-line-strong bg-surface text-muted hover:text-ink',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          {!linkImportAvailable && (
            <p className="mt-2 text-sm text-muted">Link import needs FIRECRAWL_API_KEY on the server. You can paste the text instead.</p>
          )}
        </fieldset>

        <div className="mt-5 space-y-4">
          {source === 'pdf' ? (
            <>
              <Field
                label="PDF file"
                htmlFor="file"
                error={errors.file}
                hint={`Up to ${maxPdfMb} MB. The PDF needs selectable text: scanned pages cannot be read yet.`}
              >
                <input
                  id="file"
                  name="file"
                  type="file"
                  accept="application/pdf,.pdf"
                  required
                  aria-invalid={Boolean(errors.file) || undefined}
                  aria-describedby={errors.file ? 'file-error' : undefined}
                  className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink hover:file:bg-sunken"
                />
              </Field>
              <Field label="Title" htmlFor="title" error={errors.title} hint="Optional. Defaults to the file name.">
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
      </Card>

      {campaigns.length > 0 && (
        <Card className="p-5">
          <Field label="Campaign" htmlFor="campaignId" error={errors.campaignId} hint="Optional. The source and its drafts are filed under this campaign.">
            <Select id="campaignId" name="campaignId" defaultValue={value('campaignId') || defaultCampaignId || ''} className="sm:max-w-sm">
              <option value="">No campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          </Field>
        </Card>
      )}

      <Card className="p-5">
        <fieldset aria-describedby={errors.platforms ? 'platforms-error' : undefined}>
          <legend className="text-sm font-semibold text-ink">Platforms</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {PLATFORMS.map((platform) => (
              <label
                key={platform.value}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-strong px-3 py-2.5 has-checked:border-accent has-checked:bg-accent-soft"
              >
                <input type="checkbox" name="platforms" value={platform.value} defaultChecked={Array.isArray(chosen) ? chosen.includes(platform.value) : true} className="mt-0.5 size-4 accent-accent" />
                <span>
                  <span className="block text-sm font-medium text-ink">{platform.label}</span>
                  <span className="block text-xs text-muted">{platform.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.platforms && (
            <p id="platforms-error" className="mt-2 text-sm text-danger">
              {errors.platforms}
            </p>
          )}
        </fieldset>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || !aiAvailable}>
          {pending ? (source === 'pdf' ? 'Uploading…' : 'Starting…') : 'Create drafts'}
        </Button>
        <p className="text-sm text-muted">Drafts wait for your approval. Nothing is posted automatically.</p>
      </div>
    </form>
  )
}
