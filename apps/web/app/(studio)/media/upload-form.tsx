'use client'

import { useActionState } from 'react'
import { uploadImage, type FormState } from '../../actions'
import { Icon } from '@/components/icons'
import { Alert, Button, Card, CardHeader, Field, Select, Textarea } from '@/components/ui'

export function UploadForm({ campaigns, maxMb }: { campaigns: Array<{ id: string; title: string }>; maxMb: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(uploadImage, {})
  const value = (name: string) => {
    const v = state.values?.[name]
    return typeof v === 'string' ? v : ''
  }

  return (
    <Card className="self-start lg:sticky lg:top-8">
      <CardHeader icon="upload" title="Upload an image" description={`JPEG, PNG or WebP, up to ${maxMb} MB.`} />
      {/* Keyed by the result so a successful upload clears the form. */}
      <form key={state.notice ?? 'form'} action={action} className="space-y-4 px-5 py-4">
        {state.error && <Alert>{state.error}</Alert>}
        {state.notice && <Alert tone="success">{state.notice}</Alert>}
        <Field label="Image" htmlFor="file" error={state.fieldErrors?.file}>
          <label
            htmlFor="file"
            className="flex cursor-pointer flex-col items-center gap-2 rounded-card border border-dashed border-line-strong bg-raised px-3 py-5 text-center transition-colors hover:border-accent hover:bg-accent-soft/40 has-[:focus-visible]:border-accent"
          >
            <Icon name="image" size={22} className="text-subtle" />
            <span className="text-[0.8125rem] text-muted">
              <span className="font-medium text-accent">Choose an image</span> to add to the library
            </span>
            <input
              id="file"
              name="file"
              type="file"
              required
              accept="image/jpeg,image/png,image/webp"
              className="block max-w-full text-xs text-muted file:mr-2 file:h-7 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-2.5 file:text-xs file:font-medium file:text-ink hover:file:bg-raised"
            />
          </label>
        </Field>
        <Field label="Alt text" hint="Describe the image for people using screen readers." htmlFor="altText">
          <Textarea id="altText" name="altText" rows={3} maxLength={1000} defaultValue={value('altText')} className="min-h-24" />
        </Field>
        {campaigns.length > 0 && (
          <Field label="Campaign" htmlFor="upload-campaign">
            <Select id="upload-campaign" name="campaignId" defaultValue={value('campaignId')}>
              <option value="">No campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Button type="submit" disabled={pending} icon={pending ? 'loader' : 'upload'} className="w-full">
          {pending ? 'Uploading…' : 'Upload'}
        </Button>
      </form>
    </Card>
  )
}
