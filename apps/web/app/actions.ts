'use server'

// Server Actions: every mutation from the browser goes through here. Next.js
// rejects Server Action calls whose Origin does not match the host, which is
// the CSRF protection for the session cookie.

import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { apiRequest } from '@/lib/api'
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/session-cookie'
import { WORKSPACE_HOME } from '@/lib/routes'
import type { SessionUser } from '@/lib/types'

export interface FormState {
  error?: string
  /** A success message to show, for forms that stay on the page. */
  notice?: string
  fieldErrors?: Record<string, string>
  /** Submitted values, sent back so a failed submit does not clear the form. */
  values?: Record<string, string | string[]>
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email')
  const password = String(form.get('password') ?? '')
  if (!email || !password) return { error: 'Enter your email and password.', values: { email } }

  const res = await apiRequest<{ user: SessionUser; sessionToken: string; expiresAt: string }>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    token: null,
  })
  if (!res.ok) {
    return { error: res.status === 400 ? 'Enter a valid email and password.' : res.error, values: { email } }
  }

  ;(await cookies()).set(SESSION_COOKIE, res.data.sessionToken, sessionCookieOptions(new Date(res.data.expiresAt)))
  redirect(WORKSPACE_HOME)
}

export async function logout(): Promise<void> {
  const jar = await cookies()
  if (jar.get(SESSION_COOKIE)) {
    // Revoke server-side first; clear the cookie even if the API is down.
    await apiRequest('/api/auth/logout', { method: 'POST', body: {} })
    jar.delete(SESSION_COOKIE)
  }
  redirect('/login')
}

export async function generate(_prev: FormState, form: FormData): Promise<FormState> {
  const sourceType = text(form, 'sourceType')
  const platforms = form.getAll('platforms').map(String)
  const values = {
    sourceType,
    url: text(form, 'url'),
    title: text(form, 'title'),
    text: text(form, 'text'),
    campaignId: text(form, 'campaignId'),
    platforms,
  }
  if (!platforms.length) return { fieldErrors: { platforms: 'Choose at least one platform.' }, values }

  const campaignId = text(form, 'campaignId') || undefined
  let body: Record<string, unknown>
  if (sourceType === 'url' || sourceType === 'youtube') {
    body = { sourceType, url: text(form, 'url'), platforms, campaignId }
  } else if (sourceType === 'pdf') {
    const file = form.get('file')
    if (!(file instanceof File) || file.size === 0) return { fieldErrors: { file: 'Choose a PDF file.' }, values }
    const maxMb = Number.parseInt(process.env.MAX_PDF_UPLOAD_MB ?? '', 10) || 25
    if (file.size > maxMb * 1024 * 1024) return { fieldErrors: { file: `The file is larger than the ${maxMb} MB limit.` }, values }
    body = {
      sourceType: 'pdf',
      title: text(form, 'title') || undefined,
      fileName: file.name || 'upload.pdf',
      // The API checks the real type from the bytes; the browser's type is not trusted.
      contentBase64: Buffer.from(await file.arrayBuffer()).toString('base64'),
      platforms,
      campaignId,
    }
  } else {
    body = { sourceType: 'text', title: text(form, 'title'), text: text(form, 'text'), platforms, campaignId }
  }

  const res = await apiRequest<{ materialId: string }>('/api/content/generate', {
    method: 'POST',
    body,
    timeoutMs: sourceType === 'pdf' ? 120_000 : undefined,
  })
  if (res.status === 401) redirect('/login')
  if (!res.ok) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of res.issues ?? []) {
      const field = String(issue.path[0] ?? '')
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message
    }
    return { error: res.issues?.length ? 'Please check the highlighted fields.' : res.error, fieldErrors, values }
  }
  redirect(`/materials/${encodeURIComponent(res.data.materialId)}`)
}

// --- Campaigns ---

const CAMPAIGN_ID = /^cmp_[0-9a-f]{20}$/

function campaignFields(form: FormData) {
  return {
    title: text(form, 'title'),
    description: text(form, 'description'),
    category: text(form, 'category') || 'general',
    // One objective per line.
    objectives: text(form, 'objectives')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
    targetPlatforms: form.getAll('targetPlatforms').map(String),
    status: text(form, 'status') || 'draft',
    startDate: text(form, 'startDate') || null,
    endDate: text(form, 'endDate') || null,
  }
}

function formValues(form: FormData): FormState['values'] {
  return {
    title: text(form, 'title'),
    description: text(form, 'description'),
    category: text(form, 'category'),
    objectives: text(form, 'objectives'),
    targetPlatforms: form.getAll('targetPlatforms').map(String),
    status: text(form, 'status'),
    startDate: text(form, 'startDate'),
    endDate: text(form, 'endDate'),
  }
}

function fieldErrorsFrom(issues: Array<{ path: (string | number)[]; message: string }> | undefined) {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues ?? []) {
    const field = String(issue.path[0] ?? '')
    if (field && !fieldErrors[field]) fieldErrors[field] = issue.message
  }
  return fieldErrors
}

export async function createCampaign(_prev: FormState, form: FormData): Promise<FormState> {
  const res = await apiRequest<{ campaign: { id: string } }>('/api/campaigns', { method: 'POST', body: campaignFields(form) })
  if (res.status === 401) redirect('/login')
  if (!res.ok) {
    return { error: res.issues?.length ? 'Please check the highlighted fields.' : res.error, fieldErrors: fieldErrorsFrom(res.issues), values: formValues(form) }
  }
  redirect(`/campaigns/${res.data.campaign.id}`)
}

export async function updateCampaign(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (!CAMPAIGN_ID.test(id)) return { error: 'Campaign not found.' }
  const res = await apiRequest(`/api/campaigns/${id}`, { method: 'PATCH', body: campaignFields(form) })
  if (res.status === 401) redirect('/login')
  if (!res.ok) {
    return { error: res.issues?.length ? 'Please check the highlighted fields.' : res.error, fieldErrors: fieldErrorsFrom(res.issues), values: formValues(form) }
  }
  redirect(`/campaigns/${id}`)
}

const STATUSES = new Set(['draft', 'active', 'completed', 'archived'])

export async function setCampaignStatus(id: string, status: string): Promise<void> {
  if (!CAMPAIGN_ID.test(id) || !STATUSES.has(status)) return
  const res = await apiRequest(`/api/campaigns/${id}`, { method: 'PATCH', body: { status } })
  if (res.status === 401) redirect('/login')
  revalidatePath(`/campaigns/${id}`)
}

export async function deleteCampaign(id: string): Promise<void> {
  if (!CAMPAIGN_ID.test(id)) return
  const res = await apiRequest(`/api/campaigns/${id}`, { method: 'DELETE', body: {} })
  if (res.status === 401) redirect('/login')
  if (!res.ok) redirect(`/campaigns/${id}?error=${encodeURIComponent(res.error)}`)
  redirect('/campaigns')
}

// --- Draft review ---

export interface ReviewState {
  error?: string
}

const DRAFT_ID = /^drf_[0-9a-f]{20}$/
const MEDIA_ID = /^med_[0-9a-f]{20}$/
const MATERIAL_ID = /^mat_[0-9a-f]{20}$/
const REVIEW_ACTIONS = new Set(['edit', 'approve', 'reject', 'reopen', 'media'])

export async function reviewDraft(draftId: string, materialId: string, _prev: ReviewState, form: FormData): Promise<ReviewState> {
  const action = text(form, 'action')
  const revision = Number(text(form, 'revision'))
  if (!DRAFT_ID.test(draftId) || !MATERIAL_ID.test(materialId) || !REVIEW_ACTIONS.has(action) || !Number.isInteger(revision)) {
    return { error: 'This action is not valid.' }
  }
  const body: Record<string, unknown> = { action, revision }
  if (action === 'edit') {
    const posts = form.getAll('post').map((p) => String(p).trim())
    if (posts.length) body.thread = posts
    else body.body = text(form, 'body')
  }
  if (action === 'reject' && text(form, 'reason')) body.reason = text(form, 'reason')
  if (action === 'media') body.mediaIds = form.getAll('mediaId').map(String)

  const res = await apiRequest(`/api/drafts/${draftId}`, { method: 'PATCH', body })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.issues?.[0]?.message ?? res.error }
  revalidatePath(`/materials/${materialId}`)
  return {}
}

// --- Sources ---

export async function retryMaterial(materialId: string, _prev: ReviewState): Promise<ReviewState> {
  if (!MATERIAL_ID.test(materialId)) return { error: 'This source is not valid.' }
  const res = await apiRequest(`/api/materials/${materialId}/retry`, { method: 'POST', body: {} })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.error }
  revalidatePath(`/materials/${materialId}`)
  return {}
}

export async function moveMaterial(materialId: string, _prev: ReviewState, form: FormData): Promise<ReviewState> {
  if (!MATERIAL_ID.test(materialId)) return { error: 'This source is not valid.' }
  const campaignId = text(form, 'campaignId') || null
  const res = await apiRequest(`/api/materials/${materialId}`, { method: 'PATCH', body: { campaignId } })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.error }
  revalidatePath(`/materials/${materialId}`)
  return {}
}

// --- Media ---


export async function uploadImage(_prev: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file')
  const values = { altText: text(form, 'altText'), campaignId: text(form, 'campaignId') }
  if (!(file instanceof File) || file.size === 0) return { fieldErrors: { file: 'Choose an image.' }, values }
  const maxMb = Number.parseInt(process.env.MAX_IMAGE_UPLOAD_MB ?? '', 10) || 25
  if (file.size > maxMb * 1024 * 1024) return { fieldErrors: { file: `The image is larger than the ${maxMb} MB limit.` }, values }

  const res = await apiRequest<{ duplicate: boolean }>('/api/media', {
    method: 'POST',
    body: {
      fileName: file.name || 'image',
      // The API checks the real type from the bytes; the browser's type is not trusted.
      contentBase64: Buffer.from(await file.arrayBuffer()).toString('base64'),
      altText: values.altText || undefined,
      campaignId: values.campaignId || undefined,
    },
    timeoutMs: 120_000,
  })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.issues?.[0]?.message ?? res.error, values }
  revalidatePath('/media')
  return { notice: res.data.duplicate ? 'This image is already in the library.' : 'Image uploaded.' }
}

export async function updateMediaAsset(id: string, _prev: ReviewState, form: FormData): Promise<ReviewState> {
  if (!MEDIA_ID.test(id)) return { error: 'This image is not valid.' }
  const res = await apiRequest(`/api/media/${id}`, {
    method: 'PATCH',
    body: { altText: text(form, 'altText'), campaignId: text(form, 'campaignId') || null },
  })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.issues?.[0]?.message ?? res.error }
  revalidatePath('/media')
  return {}
}

export async function setMediaStatus(id: string, status: 'active' | 'archived'): Promise<void> {
  if (!MEDIA_ID.test(id)) return
  const res = await apiRequest(`/api/media/${id}`, { method: 'PATCH', body: { status } })
  if (res.status === 401) redirect('/login')
  revalidatePath('/media')
}

export async function reorderMediaAssets(ids: string[]): Promise<ReviewState> {
  if (!ids.length || !ids.every((id) => MEDIA_ID.test(id))) return { error: 'The order is not valid.' }
  const res = await apiRequest('/api/media/reorder', { method: 'POST', body: { ids } })
  if (res.status === 401) redirect('/login')
  if (!res.ok) return { error: res.error }
  revalidatePath('/media')
  return {}
}

export async function deleteMediaAsset(id: string): Promise<void> {
  if (!MEDIA_ID.test(id)) return
  const res = await apiRequest(`/api/media/${id}`, { method: 'DELETE', body: {} })
  if (res.status === 401) redirect('/login')
  if (!res.ok) redirect(`/media?error=${encodeURIComponent(res.error)}`)
  revalidatePath('/media')
}
