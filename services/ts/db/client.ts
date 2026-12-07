import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Pool } from 'pg'
import { getConfig } from '../config'

export type SqlParam = string | number | null

export interface DbClient {
  engine: 'postgresql' | 'sqlite'
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>
  execute(sql: string, params?: SqlParam[]): Promise<{ changes: number }>
  execScript(sql: string): Promise<void>
  close(): Promise<void>
}

export function rewritePlaceholdersForPg(sql: string): string {
  let index = 0
  let inSingleQuote = false
  let out = ''

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote
      out += ch
      continue
    }
    if (ch === '?' && !inSingleQuote) {
      index += 1
      out += `$${index}`
      continue
    }
    out += ch
  }
  return out
}

function resolveSqliteFilePath(databaseUrl: string): string {
  const raw = databaseUrl.replace(/^sqlite:(\/\/)?/, '').replace(/^file:/, '')
  if (raw === ':memory:') return raw
  const repoRoot = path.resolve(__dirname, '..', '..', '..')
  const resolved = path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw)
  fs.mkdirSync(path.dirname(resolved), { recursive: true })
  return resolved
}

export function createDbClient(databaseUrl: string = getConfig().databaseUrl): DbClient {
  if (databaseUrl.startsWith('postgresql://') || databaseUrl.startsWith('postgres://')) {
    const pool = new Pool({ connectionString: databaseUrl })
    return {
      engine: 'postgresql',
      async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
        const res = await pool.query(rewritePlaceholdersForPg(sql), params)
        return res.rows as T[]
      },
      async get<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
        const res = await pool.query(rewritePlaceholdersForPg(sql), params)
        return (res.rows[0] as T | undefined) ?? null
      },
      async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
        const res = await pool.query(rewritePlaceholdersForPg(sql), params)
        return { changes: res.rowCount ?? 0 }
      },
      async execScript(sql: string): Promise<void> {
        await pool.query(sql)
      },
      async close(): Promise<void> {
        await pool.end()
      },
    }
  }

  const filePath = resolveSqliteFilePath(databaseUrl)
  const db = new DatabaseSync(filePath)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')

  return {
    engine: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const stmt = db.prepare(sql)
      return stmt.all(...params) as T[]
    },
    async get<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      const stmt = db.prepare(sql)
      return (stmt.get(...params) as T | undefined) ?? null
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
      const stmt = db.prepare(sql)
      const info = stmt.run(...params)
      return { changes: Number(info.changes ?? 0) }
    },
    async execScript(sql: string): Promise<void> {
      db.exec(sql)
    },
    async close(): Promise<void> {
      db.close()
    },
  }
}

export async function runMigrations(
  db: DbClient,
  migrationsDir: string = path.resolve(__dirname, '..', '..', '..', 'migrations'),
): Promise<string[]> {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort()

  const applied: string[] = []
  await db.execScript(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL);',
  )

  for (const file of files) {
    const existing = await db.get<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = ?',
      [file],
    )
    if (existing) continue

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    await db.execScript(sql)
    await db.execute(
      'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
      [file, new Date().toISOString()],
    )
    applied.push(file)
  }

  return applied
}

let sharedDb: DbClient | null = null

export function getSharedDb(): DbClient {
  if (!sharedDb) {
    sharedDb = createDbClient()
  }
  return sharedDb
}
