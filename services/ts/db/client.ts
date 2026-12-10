import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { getConfig } from '../config'
import { repoRoot } from '../paths'

export type SqlParam = string | number | boolean | Date | null | readonly unknown[] | Record<string, unknown>

/** Anything that can run a query: the pool, or a client inside a transaction. */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T[]>
  get<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]): Promise<T | null>
  execute(sql: string, params?: readonly SqlParam[]): Promise<number>
}

export interface Db extends Queryable {
  /** Runs fn in a transaction; rolls back if it throws. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}

// Return NUMERIC and BIGINT as JS numbers. Every such column here (costs, byte
// sizes) fits safely in a double.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v))
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v))
// Return DATE as its 'YYYY-MM-DD' text. The default parser builds a Date at
// local midnight, which serialises as the previous day east of UTC
// (Asia/Kuala_Lumpur is UTC+8).
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)

function wrap(runner: { query: pg.Pool['query'] }): Queryable {
  return {
    async query<T>(sql: string, params: readonly SqlParam[] = []) {
      const res = await runner.query(sql, params as unknown[])
      return res.rows as T[]
    },
    async get<T>(sql: string, params: readonly SqlParam[] = []) {
      const res = await runner.query(sql, params as unknown[])
      return (res.rows[0] as T | undefined) ?? null
    },
    async execute(sql: string, params: readonly SqlParam[] = []) {
      const res = await runner.query(sql, params as unknown[])
      return res.rowCount ?? 0
    },
  }
}

export function createDb(databaseUrl: string | undefined = getConfig().databaseUrl): Db {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. See .env.example and DEVELOPMENT_GUIDE.md.')
  }
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string (postgresql://...)')
  }
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 })
  // An idle client losing its connection must not crash the worker process.
  pool.on('error', (err) => console.error('[db] idle client error:', err.message))

  return {
    ...wrap(pool),
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await fn(wrap(client))
        await client.query('COMMIT')
        return result
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw err
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

// Arbitrary constant identifying this app's migration lock.
const MIGRATION_LOCK_ID = 7_316_002

/**
 * Applies pending migrations in filename order, each in its own transaction.
 * An advisory lock stops two processes from migrating at the same time.
 */
export async function runMigrations(
  db: Db,
  migrationsDir: string = path.join(repoRoot(), 'db', 'migrations'),
): Promise<string[]> {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  return db.transaction(async (tx) => {
    await tx.execute('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID])
    await tx.execute(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    )
    const done = new Set(
      (await tx.query<{ version: string }>('SELECT version FROM schema_migrations')).map((r) => r.version),
    )
    const applied: string[] = []
    for (const file of files) {
      if (done.has(file)) continue
      await tx.execute(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
      await tx.execute('INSERT INTO schema_migrations (version) VALUES ($1)', [file])
      applied.push(file)
    }
    return applied
  })
}

let sharedDb: Db | null = null

/** The process-wide connection pool used by steps. */
export function getSharedDb(): Db {
  if (!sharedDb) sharedDb = createDb()
  return sharedDb
}
