// Applies pending SQL migrations from db/migrations/ to DATABASE_URL.
// Usage: npm run db:migrate

import { createDb, runMigrations } from '../services/ts/db/client'
import { fail } from './lib/cli'

const db = createDb()
try {
  const applied = await runMigrations(db)
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database schema is up to date.')
} catch (err) {
  fail(err)
} finally {
  await db.close()
}
