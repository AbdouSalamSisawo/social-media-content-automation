// Vitest global setup: starts a throwaway PostgreSQL 17 server (embedded-postgres,
// native binaries, no Docker), applies the migrations, and exposes its URL.
// Set TEST_DATABASE_URL to run against an existing server instead.

import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import type { TestProject } from 'vitest/node'
import { createDb, runMigrations } from '../../../services/ts/db/client'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo
      srv.close(() => resolve(port))
    })
  })
}

export default async function setup(project: TestProject) {
  let databaseUrl = process.env.TEST_DATABASE_URL
  let pg: EmbeddedPostgres | null = null
  let dataDir: string | null = null

  if (!databaseUrl) {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smca-pg-'))
    const port = await freePort()
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      port,
      user: 'postgres',
      password: 'postgres',
      persistent: false,
      // UTF-8 on every OS, as in production (initdb otherwise follows the OS code page).
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      autoRehydrateSymlinks: true,
      onLog: () => undefined,
    })
    await pg.initialise()
    await pg.start()
    await pg.createDatabase('smca_test')
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/smca_test`
  }

  const db = createDb(databaseUrl)
  await runMigrations(db)
  await db.close()

  project.provide('databaseUrl', databaseUrl)

  return async () => {
    if (pg) await pg.stop()
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true })
  }
}
