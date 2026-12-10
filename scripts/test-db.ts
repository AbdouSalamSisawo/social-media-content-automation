// Checks that DATABASE_URL is reachable and reports the server version.
// Usage: npm run db:test

import { createDb } from '../services/ts/db/client'
import { fail } from './lib/cli'

const db = createDb()
try {
  const row = await db.get<{ version: string; db: string; encoding: string }>(
    `SELECT current_setting('server_version') AS version, current_database() AS db,
            pg_encoding_to_char(encoding) AS encoding
       FROM pg_database WHERE datname = current_database()`,
  )
  const major = Number(row?.version.split('.')[0])
  console.log(`Connected to database "${row?.db}" on PostgreSQL ${row?.version}.`)
  if (major < 15) fail('PostgreSQL 15 or newer is required (the schema uses ON DELETE SET NULL (column)).')
  if (row?.encoding !== 'UTF8') {
    fail(`The database uses ${row?.encoding}; it must be UTF8 to store emoji and non-Latin text. Create it with ENCODING 'UTF8'.`)
  }
} catch (err) {
  fail(err)
} finally {
  await db.close()
}
