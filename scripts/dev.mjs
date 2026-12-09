// Starts the local development stack: the iii engine, which in turn launches
// the Node.js and Python Motia workers declared in iii-config.yaml.
//
// Usage: npm run dev        (Ctrl+C stops everything)
//        npm run stop       (cleans up if a previous run was killed abruptly)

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
}

const engine = spawn(iiiBin, ['-c', 'iii-config.yaml'], { cwd: rootDir, env, stdio: 'inherit' })
const port = env.MOTIA_PORT || '3111'
console.log(`\n[dev] iii engine starting; API on http://127.0.0.1:${port}\n`)

let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  if (engine.exitCode === null && engine.pid) {
    if (isWin) {
      // Kill the whole tree; Windows does not do this when a parent exits.
      spawnSync('taskkill', ['/PID', String(engine.pid), '/T', '/F'], { stdio: 'ignore' })
    } else {
      engine.kill('SIGTERM')
    }
  }
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
engine.on('exit', (code) => {
  stop()
  process.exit(code ?? 0)
})
