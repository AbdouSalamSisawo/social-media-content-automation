// Shared HTTP plumbing for API steps: cookies, session guard, CSRF guard,
// rate limiting and safe error responses.

import { AuthService, type SessionContext } from '../auth/service'
import { getConfig } from '../config'
import { getSharedDb } from '../db/client'

export const SESSION_COOKIE = 'smca_session'

type Headers = Record<string, string | string[] | undefined>

export interface HttpResult {
  status: number
  body: unknown
  headers?: Record<string, string>
}

export function header(headers: Headers, name: string): string | undefined {
  const value = headers[name.toLowerCase()] ?? headers[name]
  return Array.isArray(value) ? value[0] : value
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!cookieHeader) return cookies
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    try {
      cookies[key] = decodeURIComponent(part.slice(idx + 1).trim())
    } catch {
      // Ignore malformed cookie values rather than failing the request.
    }
  }
  return cookies
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = getConfig().isProd ? '; Secure' : ''
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`
}

export function clearedSessionCookie(): string {
  return sessionCookie('', 0)
}

export function sessionToken(headers: Headers): string | null {
  return parseCookies(header(headers, 'cookie'))[SESSION_COOKIE] || null
}

export type SessionCheck = { ok: true; session: SessionContext } | { ok: false; response: HttpResult }

/** Resolves the caller's session from the HttpOnly cookie. */
export async function requireSession(headers: Headers): Promise<SessionCheck> {
  const token = sessionToken(headers)
  if (!token) return { ok: false, response: { status: 401, body: { error: 'Authentication required' } } }
  const session = await new AuthService(getSharedDb()).verifySessionToken(token)
  if (!session) return { ok: false, response: { status: 401, body: { error: 'Session expired or invalid' } } }
  return { ok: true, session }
}

/**
 * Rejects cross-site state-changing requests. The session cookie is
 * SameSite=Lax; on top of that, mutations must be JSON (which a cross-site
 * HTML form cannot send without a CORS preflight) and, when the browser sends
 * an Origin, it must be the app's own origin.
 */
export function checkCsrf(method: string, headers: Headers): HttpResult | null {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return null
  const contentType = header(headers, 'content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return { status: 415, body: { error: 'Requests must use Content-Type: application/json' } }
  }
  const origin = header(headers, 'origin')
  if (origin && origin !== new URL(getConfig().appUrl).origin) {
    return { status: 403, body: { error: 'Cross-origin request rejected' } }
  }
  return null
}

/** Fixed-window in-memory rate limiter. Per process; enough for a single-user deployment. */
export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>()

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Returns true if the request is allowed. */
  hit(key: string, now = Date.now()): boolean {
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      if (this.buckets.size >= this.maxKeys) this.prune(now)
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs })
      return true
    }
    bucket.count += 1
    return bucket.count <= this.max
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key)
    }
    // Still full of live keys: drop the oldest rather than grow without bound.
    while (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next().value
      if (oldest === undefined) break
      this.buckets.delete(oldest)
    }
  }
}

/**
 * Converts an unexpected error into a 500 that reveals nothing internal. The
 * full error goes to the server log under an id the user can quote.
 */
export function internalError(
  err: unknown,
  logger: { error: (msg: string, meta?: Record<string, unknown>) => void },
): HttpResult {
  const errorId = crypto.randomUUID().slice(0, 8)
  logger.error('Unhandled error in API step', {
    errorId,
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  })
  return { status: 500, body: { error: 'Something went wrong. Please try again.', errorId } }
}
