// Starts the local development stack: the iii engine (which launches the
// Node.js and Python Motia workers declared in iii-config.yaml) and the
// Next.js web app, the only client of the API.
//
// Usage: npm run dev                (Ctrl+C stops everything)
//        npm run dev -- --api-only  (engine and workers, no web app)
//        npm run stop               (cleans up if a previous run was killed abruptly)

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const iiiBin = path.join(rootDir, '.tools', 'iii', isWin ? 'iii.exe' : 'iii')

dotenv.config({ path: path.join(rootDir, '.env') })

if (!fs.existsSync(iiiBin)) {
  console.error('The iii engine is not installed. Run `npm run setup:iii` first.')
  process.exit(1)
}
if (!fs.existsSync(path.join(rootDir, '.venv'))) {
  console.error('The Python environment is missing. Run `npm run setup:py` first.')
  process.exit(1)
}

fs.mkdirSync(path.join(rootDir, 'data', 'iii'), { recursive: true })

const env = {
  ...process.env,
  // iii sends anonymous usage telemetry unless told not to.
  III_TELEMETRY_ENABLED: process.env.III_TELEMETRY_ENABLED ?? 'false',
  // Next.js does the same.
  NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED ?? '1',
}

const apiOnly = process.argv.includes('--api-only')
const children = []

const engine = spawn(iiiBin, ['-c', 'iii-config.yaml'], { cwd: rootDir, env, stdio: 'inherit' })
children.push(engine)
const port = env.MOTIA_PORT || '3111'
console.log(`\n[dev] iii engine starting; API on http://127.0.0.1:${port} (called by the web app, not the browser)`)

if (!apiOnly) {
  const nextBin = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next')
  const webPort = env.WEB_PORT || '3001'
  const web = spawn(process.execPath, [nextBin, 'dev', '--port', webPort, '--hostname', '127.0.0.1'], {
    cwd: path.join(rootDir, 'apps', 'web'),
    env,
    stdio: 'inherit',
  })
  children.push(web)
  console.log(`[dev] web app starting on http://127.0.0.1:${webPort}\n`)
}

let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue
    if (isWin) {
      // Kill the whole tree; Windows does not do this when a parent exits.
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } else {
      child.kill('SIGTERM')
    }
  }
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const child of children) {
  child.on('exit', (code) => {
    stop()
    process.exit(code ?? 0)
  })
}
