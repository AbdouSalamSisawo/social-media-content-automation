import { describe, expect, it } from 'vitest'
import { RateLimiter, checkCsrf, parseCookies, sessionCookie, sessionToken } from '../../services/ts/http'

describe('cookies', () => {
  it('parses cookies and ignores malformed values', () => {
    expect(parseCookies('a=1; smca_session=abc%20def; bad=%E0%A4%A')).toEqual({ a: '1', smca_session: 'abc def' })
    expect(parseCookies(undefined)).toEqual({})
  })

  it('reads the session token only from the cookie', () => {
    expect(sessionToken({ cookie: 'smca_session=tok' })).toBe('tok')
    expect(sessionToken({ authorization: 'Bearer tok' })).toBeNull()
  })

  it('sets HttpOnly and SameSite=Lax on the session cookie', () => {
    const cookie = sessionCookie('tok', 60)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Max-Age=60')
  })
})

describe('CSRF guard', () => {
  const json = { 'content-type': 'application/json' }

  it('lets safe methods through', () => {
    expect(checkCsrf('GET', {})).toBeNull()
  })

  it('requires JSON for state-changing requests', () => {
    expect(checkCsrf('POST', { 'content-type': 'application/x-www-form-urlencoded' })?.status).toBe(415)
    expect(checkCsrf('POST', json)).toBeNull()
  })

  it('rejects a foreign Origin and accepts the app origin', () => {
    expect(checkCsrf('POST', { ...json, origin: 'https://evil.example' })?.status).toBe(403)
    expect(checkCsrf('POST', { ...json, origin: 'http://localhost:3001' })).toBeNull()
  })
})

describe('RateLimiter', () => {
  it('allows up to the limit within a window, then resets', () => {
    const rl = new RateLimiter(2, 1000)
    expect([rl.hit('k', 0), rl.hit('k', 1), rl.hit('k', 2)]).toEqual([true, true, false])
    expect(rl.hit('k', 1001)).toBe(true)
  })

  it('stays bounded in memory', () => {
    const rl = new RateLimiter(1, 60_000, 3)
    for (let i = 0; i < 10; i++) rl.hit(`k${i}`, 0)
    expect((rl as unknown as { buckets: Map<string, unknown> }).buckets.size).toBeLessThanOrEqual(3)
  })
})
