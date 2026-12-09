import { afterAll, describe, expect, it } from 'vitest'
import { AuthError, AuthService, hashPassword, verifyPassword } from '../../services/ts/auth/service'
import { createOwner, testDb } from './helpers'

const db = testDb()
const auth = new AuthService(db)
afterAll(() => db.close())

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('a sufficiently long password')
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(await verifyPassword('a sufficiently long password', hash)).toBe(true)
    expect(await verifyPassword('a different long password', hash)).toBe(false)
  })

  it('rejects passwords shorter than 12 characters', async () => {
    await expect(hashPassword('short-pw')).rejects.toBeInstanceOf(AuthError)
  })

  it('treats malformed stored hashes as non-matching', async () => {
    expect(await verifyPassword('anything at all here', 'plaintext')).toBe(false)
  })
})

describe('owner bootstrap', () => {
  it('is idempotent and creates an owner membership', async () => {
    const owner = await createOwner(db)
    const again = await auth.ensureOwner({ email: owner.email.toUpperCase(), name: 'x', password: 'irrelevant-but-long' })
    expect(again).toEqual({ userId: owner.userId, workspaceId: owner.workspaceId, created: false })
    const member = await db.get<{ role: string }>(
      'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
      [owner.workspaceId, owner.userId],
    )
    expect(member?.role).toBe('owner')
  })
})

describe('login and sessions', () => {
  it('logs in, verifies, and revokes a session', async () => {
    const owner = await createOwner(db)
    const { token, session } = await auth.login({ email: owner.email, password: owner.password })
    expect(session.workspaceId).toBe(owner.workspaceId)
    expect(session.role).toBe('owner')

    // Only the hash of the token is stored.
    const stored = await db.get<{ token_hash: string }>('SELECT token_hash FROM sessions WHERE id = $1', [session.sessionId])
    expect(stored?.token_hash).not.toBe(token)

    expect((await auth.verifySessionToken(token))?.userId).toBe(owner.userId)
    await auth.logout(token)
    expect(await auth.verifySessionToken(token)).toBeNull()
  })

  it('gives the same error for an unknown email and a wrong password', async () => {
    const owner = await createOwner(db)
    const wrongPassword = auth.login({ email: owner.email, password: 'not the right password' })
    const unknownEmail = auth.login({ email: 'nobody@example.test', password: 'not the right password' })
    await expect(wrongPassword).rejects.toThrow('Invalid email or password')
    await expect(unknownEmail).rejects.toThrow('Invalid email or password')
  })

  it('rejects expired sessions and sessions of deactivated users', async () => {
    const owner = await createOwner(db)
    const a = await auth.login({ email: owner.email, password: owner.password })
    await db.execute("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1", [a.session.sessionId])
    expect(await auth.verifySessionToken(a.token)).toBeNull()

    const b = await auth.login({ email: owner.email, password: owner.password })
    await db.execute('UPDATE users SET is_active = false WHERE id = $1', [owner.userId])
    expect(await auth.verifySessionToken(b.token)).toBeNull()
  })

  it('rejects an empty or unknown token', async () => {
    expect(await auth.verifySessionToken('')).toBeNull()
    expect(await auth.verifySessionToken('not-a-real-token')).toBeNull()
  })
})

describe('password reset', () => {
  it('redeems a token once, changes the password, and revokes sessions', async () => {
    const owner = await createOwner(db)
    const { token: sessionToken } = await auth.login({ email: owner.email, password: owner.password })
    const reset = await auth.createPasswordReset(owner.email)
    expect(reset).not.toBeNull()

    expect(await auth.redeemPasswordReset(reset!.token, 'a brand new long password')).toBe(true)
    expect(await auth.redeemPasswordReset(reset!.token, 'yet another long password')).toBe(false)
    expect(await auth.verifySessionToken(sessionToken)).toBeNull()
    await expect(auth.login({ email: owner.email, password: owner.password })).rejects.toThrow()
    await expect(auth.login({ email: owner.email, password: 'a brand new long password' })).resolves.toBeDefined()
  })

  it('lets only one of two concurrent redemptions succeed', async () => {
    const owner = await createOwner(db)
    const reset = await auth.createPasswordReset(owner.email)
    const results = await Promise.all([
      auth.redeemPasswordReset(reset!.token, 'first concurrent password'),
      auth.redeemPasswordReset(reset!.token, 'second concurrent password'),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
  })

  it('rejects expired tokens and returns null for unknown emails', async () => {
    const owner = await createOwner(db)
    const reset = await auth.createPasswordReset(owner.email)
    await db.execute("UPDATE password_reset_tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1", [
      owner.userId,
    ])
    expect(await auth.redeemPasswordReset(reset!.token, 'too late but long enough')).toBe(false)
    expect(await auth.createPasswordReset('nobody@example.test')).toBeNull()
  })

  it('sets a password from the CLI path and signs out sessions', async () => {
    const owner = await createOwner(db)
    const { token } = await auth.login({ email: owner.email, password: owner.password })
    expect(await auth.setPassword(owner.email, 'cli recovery password')).toBe(true)
    expect(await auth.verifySessionToken(token)).toBeNull()
    expect(await auth.setPassword('nobody@example.test', 'cli recovery password')).toBe(false)
  })
})
