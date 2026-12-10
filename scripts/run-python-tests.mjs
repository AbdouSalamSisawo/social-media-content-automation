// Runs the Python test suite against a throwaway PostgreSQL (embedded-postgres),
// migrated with the same runner the app uses. Set TEST_DATABASE_URL to use an
// existing server instead. Extra arguments are passed to pytest.
//
// Usage: npm run test:py [-- -k some_test]

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import EmbeddedPostgres from 'embedded-postgres'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const venvPython = isWin
  ? path.join(rootDir, '.venv', 'Scripts', 'python.exe')
  : path.join(rootDir, '.venv', 'bin', 'python')
if (!fs.existsSync(venvPython)) {
  console.error('.venv not found. Run `npm run setup:py` first.')
  process.exit(1)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

let pg = null
let dataDir = null
let databaseUrl = process.env.TEST_DATABASE_URL
let status = 1

try {
  if (!databaseUrl) {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smca-pypg-'))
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
      onLog: () => {},
    })
    await pg.initialise()
    await pg.start()
    await pg.createDatabase('smca_pytest')
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/smca_pytest`
  }

  const tsxCli = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  const migrate = spawnSync(process.execPath, [tsxCli, 'scripts/migrate.ts'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
  if (migrate.status !== 0) throw new Error('Migrations failed')

  const res = spawnSync(venvPython, ['-m', 'pytest', 'tests/py', ...process.argv.slice(2)], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, PYTHONPATH: rootDir, TEST_DATABASE_URL: databaseUrl },
  })
  status = res.status ?? 1
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
} finally {
  if (pg) await pg.stop()
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true })
}
// Let pending exit hooks run instead of calling process.exit().
process.exitCode = status
