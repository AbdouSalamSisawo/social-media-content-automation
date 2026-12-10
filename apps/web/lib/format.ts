import type { Tone } from './tone'

const PLATFORM_NAMES: Record<string, string> = { linkedin: 'LinkedIn', x: 'X', facebook: 'Facebook', instagram: 'Instagram' }
export const platformName = (platform: string) => PLATFORM_NAMES[platform] ?? platform

export function formatDateTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value))
}

export function relativeTime(value: string, now = Date.now()) {
  const seconds = Math.round((new Date(value).getTime() - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 60) return rtf.format(seconds, 'second')
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour')
  return rtf.format(Math.round(seconds / 86_400), 'day')
}

const SOURCE_TYPES: Record<string, string> = {
  url: 'Link',
  text: 'Pasted text',
  pdf: 'PDF',
  youtube: 'YouTube',
  image: 'Image',
  video: 'Video',
}
export const sourceTypeName = (type: string) => SOURCE_TYPES[type] ?? type

/** A YYYY-MM-DD calendar day, shown without any time-zone shift. */
export function formatDay(day: string) {
  return new Intl.DateTimeFormat('en-MY', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
}

export function dateRange(start: string | null, end: string | null) {
  if (start && end) return `${formatDay(start)} – ${formatDay(end)}`
  if (start) return `From ${formatDay(start)}`
  if (end) return `Until ${formatDay(end)}`
  return 'No dates set'
}

export const campaignStatus: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Planning', tone: 'neutral' },
  active: { label: 'Active', tone: 'success' },
  completed: { label: 'Completed', tone: 'info' },
  archived: { label: 'Archived', tone: 'neutral' },
}

export const materialStatus: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Queued', tone: 'neutral' },
  processing: { label: 'Importing', tone: 'info' },
  ready: { label: 'Ready', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
}

export const approvalStatus: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  awaiting_approval: { label: 'Awaiting approval', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  archived: { label: 'Archived', tone: 'neutral' },
}

export const runStatus: Record<string, { label: string; tone: Tone }> = {
  queued: { label: 'Queued', tone: 'neutral' },
  running: { label: 'Running', tone: 'info' },
  completed: { label: 'Done', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
}

/** Splits workflow step names like GenerateLinkedInDraft into words. */
export const stepLabel = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/Linked In/, 'LinkedIn')

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
