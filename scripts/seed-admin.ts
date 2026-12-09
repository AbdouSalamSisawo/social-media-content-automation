// Creates the private owner account and its workspace (registration is disabled).
// Usage: npm run auth:seed
// Reads ADMIN_EMAIL and ADMIN_NAME from .env. The password comes from
// ADMIN_PASSWORD if set (e.g. in CI), otherwise it is prompted for, hidden.

import { AuthService } from '../services/ts/auth/service'
import { getConfig } from '../services/ts/config'
import { createDb, runMigrations } from '../services/ts/db/client'
import { fail, promptNewPassword } from './lib/cli'

const cfg = getConfig()
if (!cfg.auth.adminEmail) fail('Set ADMIN_EMAIL in .env first.')

const db = createDb()
try {
  await runMigrations(db)
  const auth = new AuthService(db)
  const existing = await db.get('SELECT 1 FROM users WHERE lower(email) = lower($1)', [cfg.auth.adminEmail])
  if (existing) {
    console.log(`Owner account ${cfg.auth.adminEmail} already exists. Use npm run auth:reset-password to change its password.`)
  } else {
    const password = await promptNewPassword(process.env.ADMIN_PASSWORD)
    const res = await auth.ensureOwner({ email: cfg.auth.adminEmail, name: cfg.auth.adminName, password })
    console.log(`Created owner account ${cfg.auth.adminEmail} (workspace ${res.workspaceId}).`)
  }
} catch (err) {
  fail(err)
} finally {
  await db.close()
}
