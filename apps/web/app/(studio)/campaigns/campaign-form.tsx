'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import type { FormState } from '../../actions'
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui'
import type { Campaign } from '@/lib/types'

const PLATFORMS = [
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'x', label: 'X' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'instagram', label: 'Instagram' },
]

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

      <Card className="space-y-4 p-5">
        <Field label="Title" htmlFor="title" error={errors.title}>
          <Input id="title" name="title" required maxLength={200} invalid={Boolean(errors.title)} defaultValue={initial('title', campaign?.title ?? '')} />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description} hint="What the campaign is about, for you and for the AI.">
          <Textarea id="description" name="description" maxLength={5000} className="min-h-28" invalid={Boolean(errors.description)} defaultValue={initial('description', campaign?.description ?? '')} />
        </Field>
        <Field label="Objectives" htmlFor="objectives" error={errors.objectives} hint="One per line, up to 10.">
          <Textarea id="objectives" name="objectives" className="min-h-24" invalid={Boolean(errors.objectives)} defaultValue={initial('objectives', (campaign?.objectives ?? []).join('\n'))} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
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

      <Card className="p-5">
        <fieldset aria-describedby={errors.targetPlatforms ? 'targetPlatforms-error' : undefined}>
          <legend className="text-sm font-semibold text-ink">Target platforms</legend>
          <p className="mt-1 text-sm text-muted">Drafts can be generated for LinkedIn and X today. Facebook and Instagram come with native publishing.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            {PLATFORMS.map((p) => (
              <label key={p.value} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line-strong px-3 py-2 text-sm has-checked:border-accent has-checked:bg-accent-soft">
                <input type="checkbox" name="targetPlatforms" value={p.value} defaultChecked={platforms.includes(p.value)} className="size-4 accent-accent" />
                {p.label}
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
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : campaign ? 'Save changes' : 'Create campaign'}
        </Button>
        <Link href={cancelHref} className="rounded-lg px-4 py-2 text-sm font-medium text-muted hover:bg-sunken hover:text-ink">
          Cancel
        </Link>
      </div>
    </form>
  )
}
