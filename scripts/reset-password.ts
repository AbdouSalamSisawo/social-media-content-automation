// Sets a user's password from the command line and signs out all their sessions.
// This is the password-recovery path for the private single-user deployment:
// whoever can run commands on the server can recover the account.
//
// Usage: npm run auth:reset-password -- user@example.com

import { AuthService } from '../services/ts/auth/service'
import { getConfig } from '../services/ts/config'
import { createDb } from '../services/ts/db/client'
import { fail, promptNewPassword } from './lib/cli'

const email = process.argv[2] ?? getConfig().auth.adminEmail
if (!email) fail('Usage: npm run auth:reset-password -- <email>')

const db = createDb()
try {
  const password = await promptNewPassword(process.env.NEW_PASSWORD)
  const ok = await new AuthService(db).setPassword(email, password)
  if (!ok) fail(`No user with email ${email}`)
  console.log(`Password updated for ${email}; all of its sessions were signed out.`)
} catch (err) {
  fail(err)
} finally {
  await db.close()
}
