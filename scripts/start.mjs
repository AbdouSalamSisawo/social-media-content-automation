// Starts the production stack: a preflight check, then the iii engine (which
// launches the Node.js and Python workers from iii-config.production.yaml) and
// the built Next.js studio. If any part exits, everything stops with its exit
// code, so a process manager (Docker, systemd) can restart the whole stack.
//
// Usage: npm start                  (needs `npm run build` and `npm run build:web` first)
//        npm start -- --migrate     (apply pending database migrations first)
//
// WEB_HOST sets the studio's listen address: 127.0.0.1 (the default) behind a
// reverse proxy on the same host, 0.0.0.0 inside a container.

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const iiiBin = process.env.III_BIN || path.join(rootDir, '.tools', 'iii', isWin ? 'iii.exe' : 'iii')

dotenv.config({ path: path.join(rootDir, '.env'), quiet: true })

const env = {
  ...process.env,
  NODE_ENV: process.env.NODE_ENV || 'production',
  III_TELEMETRY_ENABLED: process.env.III_TELEMETRY_ENABLED ?? 'false',
  NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED ?? '1',
}

const missing = [
  [iiiBin, 'the iii engine (npm run setup:iii)'],
  [path.join(rootDir, 'dist', 'index-production.js'), 'the API bundle (npm run build)'],
  [path.join(rootDir, 'apps', 'web', '.next', 'BUILD_ID'), 'the studio build (npm run build:web)'],
].filter(([file]) => !fs.existsSync(file))
if (missing.length) {
  console.error(`[start] missing ${missing.map(([, what]) => what).join(', ')}`)
  process.exit(1)
}

// Fail before anything listens, with a message that says what to fix.
const tsx = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const preflightArgs = [tsx, path.join(rootDir, 'scripts', 'preflight.ts')]
if (process.argv.includes('--migrate')) preflightArgs.push('--migrate')
const preflight = spawnSync(process.execPath, preflightArgs, { cwd: rootDir, env, stdio: 'inherit' })
if (preflight.status !== 0) process.exit(preflight.status ?? 1)

fs.mkdirSync(path.join(rootDir, 'data', 'iii'), { recursive: true })

const children = []
const engine = spawn(iiiBin, ['-c', 'iii-config.production.yaml'], { cwd: rootDir, env, stdio: 'inherit' })
children.push(engine)

const nextBin = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next')
const webPort = env.WEB_PORT || '3001'
const webHost = env.WEB_HOST || '127.0.0.1'
const web = spawn(process.execPath, [nextBin, 'start', '--port', webPort, '--hostname', webHost], {
  cwd: path.join(rootDir, 'apps', 'web'),
  env,
  stdio: 'inherit',
})
children.push(web)
console.log(`[start] studio on http://${webHost}:${webPort}; API on 127.0.0.1:${env.MOTIA_PORT || '3111'} (private)`)

let stopping = false
let exitCode = 0
function stop(code = 0) {
  if (stopping) return
  stopping = true
  exitCode = code
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue
    if (isWin) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  }
  // Give the children a moment to close connections, then leave regardless.
  setTimeout(() => process.exit(exitCode), 10_000).unref()
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
let exited = 0
for (const child of children) {
  child.on('exit', (code, signal) => {
    if (!stopping) console.error(`[start] ${child === engine ? 'engine' : 'studio'} exited (${signal ?? code}); stopping`)
    stop(stopping ? 0 : code || 1)
    if (++exited === children.length) process.exit(exitCode)
  })
}
