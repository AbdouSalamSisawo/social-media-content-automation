'use client'

import { useActionState, useRef, useState, type DragEvent } from 'react'
import { uploadImage, type FormState } from '../../actions'
import { Icon } from '@/components/icons'
import { Alert, Button, Card, CardHeader, Field, Select, Textarea, cx } from '@/components/ui'
import { formatBytes } from '@/lib/format'

export function UploadForm({ campaigns, maxMb }: { campaigns: Array<{ id: string; title: string }>; maxMb: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(uploadImage, {})
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const [shown, setShown] = useState(state)
  // A finished upload resets the form, so forget the chosen file with it.
  if (shown !== state) {
    setShown(state)
    if (state.notice) setFile(null)
  }

  const drop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setOver(false)
    const files = e.dataTransfer.files
    if (!input.current || !files.length) return
    input.current.files = files
    setFile(files.item(0))
  }
  const value = (name: string) => {
    const v = state.values?.[name]
    return typeof v === 'string' ? v : ''
  }

  return (
    <Card className="self-start lg:sticky lg:top-28">
      <CardHeader icon="upload" title="Upload an image" description={`JPEG, PNG or WebP, up to ${maxMb} MB.`} />
      {/* Keyed by the result so a successful upload clears the form. */}
      <form key={state.notice ?? 'form'} action={action} className="space-y-4 px-6 py-5">
        {state.error && <Alert>{state.error}</Alert>}
        {state.notice && <Alert tone="success">{state.notice}</Alert>}
        <Field label="Image" htmlFor="file" error={state.fieldErrors?.file}>
          <label
            htmlFor="file"
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
            className={cx(
              'flex cursor-pointer flex-col items-center gap-2.5 rounded-card border-2 border-dashed px-4 py-7 text-center transition-colors has-[:focus-visible]:border-lime-deep has-[:focus-visible]:shadow-focus',
              over ? 'border-lime-deep bg-accent-soft' : 'border-line-strong bg-raised hover:border-lime-deep hover:bg-accent-soft/50',
            )}
          >
            <span className={cx('grid size-11 place-items-center rounded-full transition-colors', over || file ? 'bg-lime text-ink' : 'bg-surface text-subtle shadow-card')}>
              <Icon name={file ? 'check' : 'upload'} size={18} />
            </span>
            {file ? (
              <span className="max-w-full text-[0.8125rem]">
                <span className="block truncate font-medium text-ink">{file.name}</span>
                <span className="text-xs text-muted">{formatBytes(file.size)} · choose another to replace it</span>
              </span>
            ) : (
              <span className="text-[0.8125rem] text-muted">
                <span className="font-medium text-ink">Drop an image here</span> or click to choose
              </span>
            )}
            <input
              ref={input}
              id="file"
              name="file"
              type="file"
              required
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
              className="sr-only"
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
        <Button type="submit" size="lg" disabled={pending} icon={pending ? 'loader' : 'upload'} className="w-full">
          {pending ? 'Uploading…' : 'Upload'}
        </Button>
      </form>
    </Card>
  )
}
