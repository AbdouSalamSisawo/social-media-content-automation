import { describe, expect, it } from 'vitest'
import { RateLimiter, checkCsrf, sessionToken } from '../../services/ts/http'

describe('session token', () => {
  const token = 'abcdefghijklmnopqrstuvwxyz012345-_AB'

  it('reads only a well-formed bearer token', () => {
    expect(sessionToken({ authorization: `Bearer ${token}` })).toBe(token)
    expect(sessionToken({ authorization: `  Bearer  ${token} ` })).toBe(token)
    expect(sessionToken({ authorization: `Basic ${token}` })).toBeNull()
    expect(sessionToken({ authorization: 'Bearer short' })).toBeNull()
    expect(sessionToken({ authorization: 'Bearer has spaces in it, not a token' })).toBeNull()
  })

  it('ignores cookies: browsers never hold the API token', () => {
    expect(sessionToken({ cookie: `smca_session=${token}` })).toBeNull()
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
