// Runs a persistent PostgreSQL 17 for local development, without Docker or an
// installer (embedded-postgres, already used by the tests). Data lives in
// data/postgres/ (git-ignored) and survives restarts.
//
// Usage: npm run db:local          (keep it running; Ctrl+C stops it)
// Then set in .env: DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/smca
//
// The server listens on 127.0.0.1 only. The password is a fixed local default:
// never expose this port.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import EmbeddedPostgres from 'embedded-postgres'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(rootDir, 'data', 'postgres')
const port = Number.parseInt(process.env.LOCAL_PG_PORT ?? '', 10) || 5433
const database = process.env.LOCAL_PG_DATABASE || 'smca'

const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'))
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  port,
  user: 'postgres',
  password: 'postgres',
  persistent: true,
  // Without these, initdb uses the OS code page (WIN1252 on Windows), which
  // cannot store emoji or most non-Latin text.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: () => {},
})

if (firstRun) {
  console.log(`Creating a new PostgreSQL data directory in ${dataDir}...`)
  await pg.initialise()
}
await pg.start()

const client = pg.getPgClient()
await client.connect()
const existing = await client.query('SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = $1', [database])
if (!existing.rowCount) {
  // From template0, so the database is UTF-8 even in a cluster made before UTF-8 was the default here.
  await client.query(`CREATE DATABASE "${database.replace(/"/g, '""')}" TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`)
} else if (existing.rows[0].encoding !== 'UTF8') {
  console.warn(
    `Warning: database "${database}" uses ${existing.rows[0].encoding}, which cannot store emoji or most non-Latin text.\n` +
      `Set LOCAL_PG_DATABASE to a new name to get a UTF-8 database (then migrate and seed it), or drop "${database}" and restart.`,
  )
}
await client.end()

console.log(`PostgreSQL is running on 127.0.0.1:${port}.`)
console.log(`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:${port}/${database}`)
console.log('Press Ctrl+C to stop it.')

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await pg.stop()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
// Keep the process alive while the server runs.
setInterval(() => {}, 1 << 30)
