'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import type { FormState } from '../../actions'
import { PlatformMark } from '@/components/icons'
import { Alert, Button, Card, Field, Input, Select, Textarea, buttonClass, cx } from '@/components/ui'
import type { Campaign } from '@/lib/types'

const PLATFORMS = [
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'x', label: 'X' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'instagram', label: 'Instagram' },
]

// Brand colours identify each destination. Facebook and Instagram show a generic mark.
const PLATFORM_BG: Record<string, string> = { linkedin: 'bg-linkedin', x: 'bg-x-black', facebook: 'bg-[#1877f2]', instagram: 'bg-[#c13584]' }

const STATUSES = [
  { value: 'draft', label: 'Planning' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
]

export function CampaignForm({
  action: submit,
  campaign,
  categories,
  cancelHref,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>
  campaign?: Campaign
  categories: string[]
  cancelHref: string
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(submit, {})
  const errors = state.fieldErrors ?? {}
  // After a failed submit show what was sent; otherwise the stored campaign.
  const initial = (name: string, stored: string) => {
    const v = state.values?.[name]
    return typeof v === 'string' ? v : stored
  }
  const platforms = Array.isArray(state.values?.targetPlatforms) ? state.values.targetPlatforms : (campaign?.target_platforms ?? [])

  return (
    <form action={action} className="max-w-3xl space-y-6" noValidate>
      {state.error && <Alert>{state.error}</Alert>}

      <Card className="space-y-5 rounded-panel p-6 sm:p-7">
        <div>
          <h2 className="text-base font-semibold tracking-[-0.02em] text-ink">The brief</h2>
          <p className="mt-0.5 text-[0.8125rem] text-muted">What the campaign is for, kept with its sources and drafts. Drafts are written from each source alone.</p>
        </div>
        <Field label="Title" htmlFor="title" error={errors.title}>
          <Input id="title" name="title" required maxLength={200} invalid={Boolean(errors.title)} defaultValue={initial('title', campaign?.title ?? '')} />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description} optional hint="What the campaign is about, for you and for the AI.">
          <Textarea id="description" name="description" maxLength={5000} className="min-h-28" invalid={Boolean(errors.description)} defaultValue={initial('description', campaign?.description ?? '')} />
        </Field>
        <Field label="Objectives" htmlFor="objectives" error={errors.objectives} optional hint="One per line, up to 10.">
          <Textarea id="objectives" name="objectives" className="min-h-24" invalid={Boolean(errors.objectives)} defaultValue={initial('objectives', (campaign?.objectives ?? []).join('\n'))} />
        </Field>
        <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          <Field label="Category" htmlFor="category" error={errors.category} hint="For example: launch, hiring, event.">
            <Input id="category" name="category" list="campaign-categories" maxLength={50} invalid={Boolean(errors.category)} defaultValue={initial('category', campaign?.category ?? 'general')} />
            <datalist id="campaign-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Status" htmlFor="status" error={errors.status}>
            <Select id="status" name="status" defaultValue={initial('status', campaign?.status ?? 'draft')}>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Start date" htmlFor="startDate" error={errors.startDate}>
            <Input id="startDate" name="startDate" type="date" invalid={Boolean(errors.startDate)} defaultValue={initial('startDate', campaign?.start_date ?? '')} />
          </Field>
          <Field label="End date" htmlFor="endDate" error={errors.endDate}>
            <Input id="endDate" name="endDate" type="date" invalid={Boolean(errors.endDate)} defaultValue={initial('endDate', campaign?.end_date ?? '')} />
          </Field>
        </div>
      </Card>

      <Card className="rounded-panel p-6 sm:p-7">
        <fieldset aria-describedby={errors.targetPlatforms ? 'targetPlatforms-error' : undefined}>
          <legend className="text-base font-semibold tracking-[-0.02em] text-ink">Target platforms</legend>
          <p className="mt-0.5 text-[0.8125rem] text-muted">Drafts can be written for LinkedIn and X today. Facebook and Instagram come with native publishing.</p>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {PLATFORMS.map((p) => (
              <label
                key={p.value}
                className="flex cursor-pointer items-center gap-3 rounded-full border border-line-strong bg-surface py-2.5 pr-4 pl-2.5 text-sm transition-colors hover:bg-raised has-checked:border-lime-deep has-checked:bg-accent-soft has-checked:shadow-[0_0_0_1px_var(--color-lime-deep)] has-[:focus-visible]:shadow-focus"
              >
                <span className={cx('grid size-9 shrink-0 place-items-center rounded-full text-white', PLATFORM_BG[p.value])}>
                  <PlatformMark platform={p.value} size={15} />
                </span>
                <span className="flex-1">
                  <span className="block font-medium text-ink">{p.label}</span>
                  <span className="block text-xs text-muted">{p.value === 'linkedin' || p.value === 'x' ? 'Drafts available' : 'Planning only'}</span>
                </span>
                <input type="checkbox" name="targetPlatforms" value={p.value} defaultChecked={platforms.includes(p.value)} className="size-[1.125rem] accent-[#38a100]" />
              </label>
            ))}
          </div>
          {errors.targetPlatforms && (
            <p id="targetPlatforms-error" className="mt-2 text-sm text-danger">
              {errors.targetPlatforms}
            </p>
          )}
        </fieldset>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={pending} icon={pending ? 'loader' : 'check'}>
          {pending ? 'Saving…' : campaign ? 'Save changes' : 'Create campaign'}
        </Button>
        <Link href={cancelHref} className={buttonClass({ variant: 'secondary', size: 'lg' })}>
          Cancel
        </Link>
      </div>
    </form>
  )
}
