import crypto from 'node:crypto'
import { getConfig } from '../config'
import { sha256Hex } from '../crypto/tokens'
import { DbClient } from '../db/client'
import { createId, writeAuditLog } from '../db/repositories'

export interface UserRecord {
  id: string
  email: string
  name: string
  password_hash: string
  role: string
  is_active: number
  created_at: string
  updated_at: string
}

export interface SessionContext {
  sessionId: string
  userId: string
  workspaceId: string
  email: string
  name: string
  role: string
  timezone: string
}

export function hashPassword(password: string): string {
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters long')
  }
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, salt, expectedHex] = parts
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(expectedHex, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

export class AuthService {
  constructor(private readonly db: DbClient) {}

  async ensureOwnerBootstrap(opts: {
    email: string
    name: string
    password: string
    workspaceName?: string
  }): Promise<{ userId: string; workspaceId: string; created: boolean }> {
    const normalizedEmail = opts.email.trim().toLowerCase()
    const existing = await this.db.get<UserRecord>(
      'SELECT * FROM users WHERE email = ?',
      [normalizedEmail],
    )
    if (existing) {
      const ws = await this.db.get<{ id: string }>(
        'SELECT id FROM workspaces WHERE owner_user_id = ? ORDER BY created_at ASC LIMIT 1',
        [existing.id],
      )
      return { userId: existing.id, workspaceId: ws?.id ?? '', created: false }
    }

    const now = new Date().toISOString()
    const userId = createId('usr')
    const workspaceId = createId('ws')
    const memberId = createId('wsm')
    const cfg = getConfig()

    await this.db.execute(
      `INSERT INTO users (id, email, name, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'owner', 1, ?, ?)`,
      [userId, normalizedEmail, opts.name.trim() || 'Studio Owner', hashPassword(opts.password), now, now],
    )

    await this.db.execute(
      `INSERT INTO workspaces (
        id, name, slug, owner_user_id, timezone, autopilot_enabled, autopilot_emergency_pause, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [
        workspaceId,
        opts.workspaceName || 'Personal Content Studio',
        `studio-${userId.slice(-6)}`,
        userId,
        cfg.defaultTimezone,
        now,
        now,
      ],
    )

    await this.db.execute(
      `INSERT INTO workspace_members (id, workspace_id, user_id, role, created_at)
       VALUES (?, ?, ?, 'owner', ?)`,
      [memberId, workspaceId, userId, now],
    )

    await writeAuditLog(this.db, {
      workspaceId,
      userId,
      action: 'user.bootstrap',
      resourceType: 'user',
      resourceId: userId,
      details: { email: normalizedEmail },
    })

    return { userId, workspaceId, created: true }
  }

  async registerUser(opts: {
    email: string
    name: string
    password: string
  }): Promise<{ userId: string; workspaceId: string }> {
    if (!getConfig().auth.allowRegistration) {
      throw new Error('Registration is disabled in private single-user mode')
    }
    const existing = await this.db.get<UserRecord>(
      'SELECT * FROM users WHERE email = ?',
      [opts.email.trim().toLowerCase()],
    )
    if (existing) {
      throw new Error('An account with this email already exists')
    }
    const res = await this.ensureOwnerBootstrap({
      email: opts.email,
      name: opts.name,
      password: opts.password,
      workspaceName: `${opts.name}'s Workspace`,
    })
    return { userId: res.userId, workspaceId: res.workspaceId }
  }

  async login(opts: {
    email: string
    password: string
    ipAddress?: string | null
    userAgent?: string | null
  }): Promise<{ token: string; session: SessionContext }> {
    const email = opts.email.trim().toLowerCase()
    const user = await this.db.get<UserRecord>('SELECT * FROM users WHERE email = ?', [email])
    if (!user || !user.is_active || !verifyPassword(opts.password, user.password_hash)) {
      await writeAuditLog(this.db, {
        action: 'auth.login_failed',
        resourceType: 'user',
        details: { email },
        ipAddress: opts.ipAddress ?? null,
      })
      throw new Error('Invalid email or password')
    }

    const workspace = await this.db.get<{ id: string; timezone: string }>(
      `SELECT w.id, w.timezone FROM workspaces w
       INNER JOIN workspace_members m ON m.workspace_id = w.id
       WHERE m.user_id = ?
       ORDER BY w.created_at ASC LIMIT 1`,
      [user.id],
    )
    if (!workspace) {
      throw new Error('No workspace assigned to this account')
    }

    const rawToken = crypto.randomBytes(32).toString('base64url')
    const tokenHash = sha256Hex(rawToken)
    const ttlHours = getConfig().auth.sessionTtlHours
    const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString()
    const sessionId = createId('ses')
    const now = new Date().toISOString()

    await this.db.execute(
      `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, ip_address, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [sessionId, user.id, workspace.id, tokenHash, expiresAt, opts.ipAddress ?? null, opts.userAgent ?? null, now],
    )

    await writeAuditLog(this.db, {
      workspaceId: workspace.id,
      userId: user.id,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: sessionId,
      ipAddress: opts.ipAddress ?? null,
    })

    return {
      token: rawToken,
      session: {
        sessionId,
        userId: user.id,
        workspaceId: workspace.id,
        email: user.email,
        name: user.name,
        role: user.role,
        timezone: workspace.timezone,
      },
    }
  }

  async verifySessionToken(rawToken: string): Promise<SessionContext | null> {
    if (!rawToken) return null
    const tokenHash = sha256Hex(rawToken)
    const row = await this.db.get<{
      session_id: string
      user_id: string
      workspace_id: string
      expires_at: string
      revoked_at: string | null
      email: string
      name: string
      role: string
      is_active: number
      timezone: string
    }>(
      `SELECT
        s.id AS session_id, s.user_id, s.workspace_id, s.expires_at, s.revoked_at,
        u.email, u.name, u.role, u.is_active,
        w.timezone
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       INNER JOIN workspaces w ON w.id = s.workspace_id
       WHERE s.token_hash = ?`,
      [tokenHash],
    )

    if (!row || row.revoked_at || !row.is_active) return null
    if (new Date(row.expires_at).getTime() <= Date.now()) return null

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

  async logout(rawToken: string): Promise<void> {
    if (!rawToken) return
    const tokenHash = sha256Hex(rawToken)
    await this.db.execute(
      'UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL',
      [new Date().toISOString(), tokenHash],
    )
  }

  async createPasswordReset(email: string): Promise<{ token: string; expiresAt: string } | null> {
    const user = await this.db.get<UserRecord>(
      'SELECT * FROM users WHERE email = ?',
      [email.trim().toLowerCase()],
    )
    if (!user) return null

    const rawToken = crypto.randomBytes(24).toString('base64url')
    const tokenHash = sha256Hex(rawToken)
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString()

    await this.db.execute(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [createId('rst'), user.id, tokenHash, expiresAt, new Date().toISOString()],
    )

    await writeAuditLog(this.db, {
      userId: user.id,
      action: 'auth.password_reset_requested',
      resourceType: 'user',
      resourceId: user.id,
    })

    return { token: rawToken, expiresAt }
  }

  async redeemPasswordReset(rawToken: string, newPassword: string): Promise<boolean> {
    const tokenHash = sha256Hex(rawToken)
    const row = await this.db.get<{
      id: string
      user_id: string
      expires_at: string
      used_at: string | null
    }>('SELECT * FROM password_reset_tokens WHERE token_hash = ?', [tokenHash])

    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      return false
    }

    const now = new Date().toISOString()
    await this.db.execute(
      'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
      [hashPassword(newPassword), now, row.user_id],
    )
    await this.db.execute(
      'UPDATE password_reset_tokens SET used_at = ? WHERE id = ?',
      [now, row.id],
    )
    await this.db.execute(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
      [now, row.user_id],
    )

    await writeAuditLog(this.db, {
      userId: row.user_id,
      action: 'auth.password_reset_completed',
      resourceType: 'user',
      resourceId: row.user_id,
    })

    return true
  }
}
