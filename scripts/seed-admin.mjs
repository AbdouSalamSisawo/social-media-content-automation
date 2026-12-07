import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const tsxBin = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx')

const runner = `
import { getConfig } from './services/ts/config'
import { createDbClient, runMigrations } from './services/ts/db/client'
import { AuthService } from './services/ts/auth/service'

const cfg = getConfig()
const password = cfg.auth.adminPassword || process.env.ADMIN_PASSWORD || 'ChangeMeNow123!'
const db = createDbClient()
await runMigrations(db)
const auth = new AuthService(db)
const res = await auth.ensureOwnerBootstrap({
  email: cfg.auth.adminEmail,
  name: cfg.auth.adminName,
  password,
})
console.log(res.created
  ? 'Bootstrapped owner account: ' + cfg.auth.adminEmail + ' (workspace: ' + res.workspaceId + ')'
  : 'Owner account already exists: ' + cfg.auth.adminEmail + ' (workspace: ' + res.workspaceId + ')')
await db.close()
`

const res = spawnSync(tsxBin, ['-e', runner], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

process.exit(res.status ?? 1)
