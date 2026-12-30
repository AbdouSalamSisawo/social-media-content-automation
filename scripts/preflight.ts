// Checks that a server is ready to start: the configuration is valid for its
// NODE_ENV, the database answers, the schema is fully migrated and the owner
// account exists. Prints warnings for optional integrations.
//
// Usage: npm run preflight            (exit code 1 when something blocks startup)
//        npm run preflight -- --migrate  (apply pending migrations first)

import { getConfig, validateStartupConfig } from '../services/ts/config'
import { createDb, runMigrations } from '../services/ts/db/client'
import { fail } from './lib/cli'

const cfg = getConfig()
const problems: string[] = []

let warnings: string[] = []
try {
  warnings = validateStartupConfig(cfg).warnings
} catch (err) {
  problems.push(err instanceof Error ? err.message : String(err))
}
if (cfg.isProd && !/^https:\/\//.test(cfg.appUrl)) {
  problems.push(`APP_URL must be the studio's https:// address in production (it is ${cfg.appUrl})`)
}

if (cfg.databaseUrl) {
  const db = createDb()
  try {
    if (process.argv.includes('--migrate')) {
      const applied = await runMigrations(db)
      console.log(applied.length ? `[preflight] applied migrations: ${applied.join(', ')}` : '[preflight] schema is up to date')
    }
    const encoding = await db.get<{ name: string }>(
      'SELECT pg_encoding_to_char(encoding) AS name FROM pg_database WHERE datname = current_database()',
    )
    if (encoding?.name !== 'UTF8') {
      problems.push(`the database encoding is ${encoding?.name}; create it with ENCODING 'UTF8'`)
    }
    const owner = await db
      .get<{ users: number }>('SELECT count(*)::int AS users FROM users')
      .catch(() => null)
    if (!owner) problems.push('the schema is missing; run npm run db:migrate (or start with --migrate)')
    else if (owner.users === 0) warnings.push('no owner account yet; run npm run auth:seed to create it')
  } catch (err) {
    problems.push(`the database is unreachable: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    await db.close()
  }
}

for (const w of warnings) console.warn(`[preflight] warning: ${w}`)
if (problems.length) fail(`Not ready to start:\n- ${problems.join('\n- ')}`)
console.log(`[preflight] ready (${cfg.env})`)
