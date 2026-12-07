import { ApiRequest } from 'motia'
import { getSharedDb } from '../db/client'
import { AuthService, SessionContext } from './service'

export const SESSION_COOKIE_NAME = 'smca_session'

function parseCookieHeader(cookieHeader: string | string[] | undefined): Record<string, string> {
  if (!cookieHeader) return {}
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader
  const cookies: Record<string, string> = {}
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const value = part.slice(idx + 1).trim()
    if (key) {
      cookies[key] = decodeURIComponent(value)
    }
  }
  return cookies
}

export function extractSessionToken(req: Pick<ApiRequest<unknown>, 'headers'>): string | null {
  const authHeader = req.headers['authorization'] ?? req.headers['Authorization']
  const rawAuth = Array.isArray(authHeader) ? authHeader[0] : authHeader
  if (typeof rawAuth === 'string' && rawAuth.toLowerCase().startsWith('bearer ')) {
    return rawAuth.slice(7).trim()
  }

  const cookies = parseCookieHeader(req.headers['cookie'] ?? req.headers['Cookie'])
  return cookies[SESSION_COOKIE_NAME] || null
}

export async function requireSession(
  req: Pick<ApiRequest<unknown>, 'headers'>,
): Promise<{ ok: true; session: SessionContext } | { ok: false; status: 401; body: { error: string } }> {
  const token = extractSessionToken(req)
  if (!token) {
    return { ok: false, status: 401, body: { error: 'Authentication required' } }
  }

  const auth = new AuthService(getSharedDb())
  const session = await auth.verifySessionToken(token)
  if (!session) {
    return { ok: false, status: 401, body: { error: 'Invalid or expired session' } }
  }

  return { ok: true, session }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>()

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): boolean {
  const now = Date.now()
  const existing = rateBuckets.get(key)
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (existing.count >= maxRequests) {
    return false
  }
  existing.count += 1
  return true
}
