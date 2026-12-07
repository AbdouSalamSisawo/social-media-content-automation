import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const tsxBin = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx')

const runner = `
import { createDbClient, runMigrations } from './services/ts/db/client'

const db = createDbClient()
const applied = await runMigrations(db)
console.log(applied.length ? 'Applied migrations: ' + applied.join(', ') : 'Database schema is up to date.')
await db.close()
`

const res = spawnSync(tsxBin, ['-e', runner], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

process.exit(res.status ?? 1)
