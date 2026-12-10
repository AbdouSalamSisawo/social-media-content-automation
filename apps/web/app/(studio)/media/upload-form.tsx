'use client'

import { useActionState } from 'react'
import { uploadImage, type FormState } from '../../actions'
import { Alert, Button, Card, CardHeader, Field, Select, Textarea } from '@/components/ui'

export function UploadForm({ campaigns, maxMb }: { campaigns: Array<{ id: string; title: string }>; maxMb: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(uploadImage, {})
  const value = (name: string) => {
    const v = state.values?.[name]
    return typeof v === 'string' ? v : ''
  }

  return (
    <Card className="self-start">
      <CardHeader title="Upload an image" description={`JPEG, PNG or WebP, up to ${maxMb} MB.`} />
      {/* Keyed by the result so a successful upload clears the form. */}
      <form key={state.notice ?? 'form'} action={action} className="space-y-4 px-5 py-4">
        {state.error && <Alert>{state.error}</Alert>}
        {state.notice && <Alert tone="success">{state.notice}</Alert>}
        <Field label="Image" htmlFor="file" error={state.fieldErrors?.file}>
          <input
            id="file"
            name="file"
            type="file"
            required
            accept="image/jpeg,image/png,image/webp"
            className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:text-ink hover:file:bg-sunken"
          />
        </Field>
        <Field label="Alt text" hint="Describe the image for people using screen readers." htmlFor="altText">
          <Textarea id="altText" name="altText" rows={3} maxLength={1000} defaultValue={value('altText')} />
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
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? 'Uploading…' : 'Upload'}
        </Button>
      </form>
    </Card>
  )
}
