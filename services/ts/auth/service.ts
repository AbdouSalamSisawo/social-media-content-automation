import crypto from 'node:crypto'
import { getConfig } from '../config'
import { sha256Hex } from '../crypto/tokens'
import type { Db } from '../db/client'
import { createId, writeAuditLog } from '../db/repositories'

export const MIN_PASSWORD_LENGTH = 12
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000
const SCRYPT_KEYLEN = 64

export interface SessionContext {
  sessionId: string
  userId: string
  workspaceId: string
  email: string
  name: string
  role: 'owner' | 'admin' | 'editor' | 'viewer'
  timezone: string
}

export class AuthError extends Error {}

export function validatePasswordStrength(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
  }
}

function scrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  validatePasswordStrength(password)
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = await scrypt(password, salt)
  return `scrypt$${salt}$${derived.toString('hex')}`
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [scheme, salt, expectedHex] = storedHash.split('$')
  if (scheme !== 'scrypt' || !salt || !expectedHex) return false
  const expected = Buffer.from(expectedHex, 'hex')
  const derived = await scrypt(password, salt)
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected)
}

// Hash of a random password, so failed logins for unknown emails take as long
// as failed logins for real ones (no user enumeration by timing).
let dummyHash: Promise<string> | null = null
const getDummyHash = () => (dummyHash ??= hashPassword(crypto.randomBytes(24).toString('hex')))

const newToken = (bytes: number) => crypto.randomBytes(bytes).toString('base64url')

export class AuthService {
  constructor(private readonly db: Db) {}

  /**
   * Creates the owner account and its workspace if no user has that email.
   * Idempotent: returns the existing ids when the owner already exists.
   */
  async ensureOwner(opts: {
    email: string
    name: string
    password: string
    workspaceName?: string
  }): Promise<{ userId: string; workspaceId: string; created: boolean }> {
    const email = opts.email.trim().toLowerCase()
    const existing = await this.db.get<{ id: string; workspace_id: string | null }>(
      `SELECT u.id, (SELECT m.workspace_id FROM workspace_members m WHERE m.user_id = u.id
                     ORDER BY m.created_at LIMIT 1) AS workspace_id
       FROM users u WHERE lower(u.email) = $1`,
      [email],
    )
    if (existing) return { userId: existing.id, workspaceId: existing.workspace_id ?? '', created: false }

    const passwordHash = await hashPassword(opts.password)
    const userId = createId('usr')
    const workspaceId = createId('ws')

    await this.db.transaction(async (tx) => {
      await tx.execute('INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)', [
        userId,
        email,
        opts.name.trim() || 'Studio Owner',
        passwordHash,
      ])
      await tx.execute(
        'INSERT INTO workspaces (id, name, slug, owner_user_id, timezone) VALUES ($1, $2, $3, $4, $5)',
        [workspaceId, opts.workspaceName ?? 'Personal Content Studio', `studio-${workspaceId.slice(-8)}`, userId, getConfig().defaultTimezone],
      )
      await tx.execute("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [
        workspaceId,
        userId,
      ])
      await writeAuditLog(tx, {
        workspaceId,
        userId,
        action: 'user.bootstrap',
        resourceType: 'user',
        resourceId: userId,
      })
    })
    return { userId, workspaceId, created: true }
  }

  async login(opts: {
    email: string
    password: string
    ipAddress?: string | null
    userAgent?: string | null
  }): Promise<{ token: string; expiresAt: Date; session: SessionContext }> {
    const email = opts.email.trim().toLowerCase()
    const user = await this.db.get<{ id: string; email: string; name: string; password_hash: string; is_active: boolean }>(
      'SELECT id, email, name, password_hash, is_active FROM users WHERE lower(email) = $1',
      [email],
    )
    const passwordOk = await verifyPassword(opts.password, user?.password_hash ?? (await getDummyHash()))

    if (!user || !user.is_active || !passwordOk) {
      await writeAuditLog(this.db, {
        userId: user?.id ?? null,
        action: 'auth.login_failed',
        resourceType: 'user',
        ipAddress: opts.ipAddress ?? null,
      })
      throw new AuthError('Invalid email or password')
    }

    const membership = await this.db.get<{ workspace_id: string; role: SessionContext['role']; timezone: string }>(
      `SELECT m.workspace_id, m.role, w.timezone
       FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.user_id = $1 ORDER BY m.created_at LIMIT 1`,
      [user.id],
    )
    if (!membership) throw new AuthError('This account has no workspace')

    const token = newToken(32)
    const sessionId = createId('ses')
    const expiresAt = new Date(Date.now() + getConfig().auth.sessionTtlHours * 3_600_000)
    await this.db.execute(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [sessionId, user.id, membership.workspace_id, sha256Hex(token), expiresAt, opts.ipAddress ?? null, opts.userAgent ?? null],
    )
    await writeAuditLog(this.db, {
      workspaceId: membership.workspace_id,
      userId: user.id,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: sessionId,
      ipAddress: opts.ipAddress ?? null,
    })

    return {
      token,
      expiresAt,
      session: {
        sessionId,
        userId: user.id,
        workspaceId: membership.workspace_id,
        email: user.email,
        name: user.name,
        role: membership.role,
        timezone: membership.timezone,
      },
    }
  }

  async verifySessionToken(token: string): Promise<SessionContext | null> {
    if (!token) return null
    const row = await this.db.get<{
      session_id: string
      user_id: string
      workspace_id: string
      email: string
      name: string
      role: SessionContext['role'] | null
      timezone: string
    }>(
      `SELECT s.id AS session_id, s.user_id, s.workspace_id, u.email, u.name, m.role, w.timezone
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspaces w ON w.id = s.workspace_id
       LEFT JOIN workspace_members m ON m.workspace_id = s.workspace_id AND m.user_id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.is_active`,
      [sha256Hex(token)],
    )
    // A session whose user has lost workspace membership is no longer valid.
    if (!row || !row.role) return null
    return {
      sessionId: row.session_id,
      userId: row.user_id,
      workspaceId: row.workspace_id,
      email: row.email,
      name: row.name,
      role: row.role,
      timezone: row.timezone,
    }
  }

  async logout(token: string): Promise<void> {
    if (!token) return
    await this.db.execute('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [
      sha256Hex(token),
    ])
  }

  /**
   * Issues a single-use reset token. Returns null for unknown emails; callers
   * must respond identically either way so the endpoint cannot reveal which
   * emails have accounts.
   */
  async createPasswordReset(email: string): Promise<{ token: string; expiresAt: Date } | null> {
    const user = await this.db.get<{ id: string }>('SELECT id FROM users WHERE lower(email) = $1 AND is_active', [
      email.trim().toLowerCase(),
    ])
    if (!user) return null
    const token = newToken(32)
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS)
    await this.db.execute(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [createId('rst'), user.id, sha256Hex(token), expiresAt],
    )
    await writeAuditLog(this.db, {
      userId: user.id,
      action: 'auth.password_reset_requested',
      resourceType: 'user',
      resourceId: user.id,
    })
    return { token, expiresAt }
  }

  /** Redeems a reset token once, sets the new password, and revokes all sessions. */
  async redeemPasswordReset(token: string, newPassword: string): Promise<boolean> {
    const passwordHash = await hashPassword(newPassword)
    return this.db.transaction(async (tx) => {
      // Claiming the token in the same statement that checks it means two
      // concurrent redemptions cannot both succeed.
      const claimed = await tx.get<{ user_id: string }>(
        `UPDATE password_reset_tokens SET used_at = now()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         RETURNING user_id`,
        [sha256Hex(token)],
      )
      if (!claimed) return false
      await this.setPasswordIn(tx, claimed.user_id, passwordHash)
      await writeAuditLog(tx, {
        userId: claimed.user_id,
        action: 'auth.password_reset_completed',
        resourceType: 'user',
        resourceId: claimed.user_id,
      })
      return true
    })
  }

  /** Sets a password directly (CLI recovery) and revokes all of the user's sessions. */
  async setPassword(email: string, newPassword: string): Promise<boolean> {
    const passwordHash = await hashPassword(newPassword)
    return this.db.transaction(async (tx) => {
      const user = await tx.get<{ id: string }>('SELECT id FROM users WHERE lower(email) = $1', [
        email.trim().toLowerCase(),
      ])
      if (!user) return false
      await this.setPasswordIn(tx, user.id, passwordHash)
      await writeAuditLog(tx, {
        userId: user.id,
        action: 'auth.password_set_by_cli',
        resourceType: 'user',
        resourceId: user.id,
      })
      return true
    })
  }

  private async setPasswordIn(tx: Parameters<Parameters<Db['transaction']>[0]>[0], userId: string, hash: string) {
    await tx.execute('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, userId])
    await tx.execute('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
  }
}
