'use server'

// Server Actions: every mutation from the browser goes through here. Next.js
// rejects Server Action calls whose Origin does not match the host, which is
// the CSRF protection for the session cookie.

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { apiRequest } from '@/lib/api'
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/session-cookie'
import type { SessionUser } from '@/lib/types'

export interface FormState {
  error?: string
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
  redirect('/')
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
  const values = { sourceType, url: text(form, 'url'), title: text(form, 'title'), text: text(form, 'text'), platforms }
  if (!platforms.length) return { fieldErrors: { platforms: 'Choose at least one platform.' }, values }

  const body =
    sourceType === 'url'
      ? { sourceType, url: text(form, 'url'), platforms }
      : { sourceType: 'text', title: text(form, 'title'), text: text(form, 'text'), platforms }

  const res = await apiRequest<{ materialId: string }>('/api/content/generate', { method: 'POST', body })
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
