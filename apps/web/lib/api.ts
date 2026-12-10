// Server-side client for the Motia API. This module never reaches the
// browser: the session token travels only between this server and the API.

import 'server-only'
import { cookies } from 'next/headers'
import { SESSION_COOKIE } from './session-cookie'

const API_URL = (process.env.API_URL ?? `http://127.0.0.1:${process.env.MOTIA_PORT ?? '3111'}`).replace(/\/+$/, '')

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; issues?: Array<{ path: (string | number)[]; message: string }> }

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Defaults to the token in the session cookie. Pass null for unauthenticated calls. */
  token?: string | null
  /** Defaults to 15 s. Uploads need longer. */
  timeoutMs?: number
}

export async function sessionTokenFromCookie(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const token = options.token === undefined ? await sessionTokenFromCookie() : options.token
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    })
  } catch {
    return { ok: false, status: 503, error: 'The studio API is not reachable. Is `npm run dev` running?' }
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (response.ok) return { ok: true, status: response.status, data: data as T }
  return {
    ok: false,
    status: response.status,
    error: typeof data?.error === 'string' ? data.error : `The API returned HTTP ${response.status}`,
    issues: Array.isArray(data?.issues) ? (data.issues as Array<{ path: (string | number)[]; message: string }>) : undefined,
  }
}
