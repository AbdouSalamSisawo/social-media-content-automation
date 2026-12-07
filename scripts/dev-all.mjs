import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

const motia = spawn(process.execPath, [path.join(rootDir, 'scripts', 'run-motia.mjs'), 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
})

const web = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['--prefix', path.join(rootDir, 'apps', 'web'), 'run', 'dev'],
  { cwd: rootDir, stdio: 'inherit' },
)

function shutdown() {
  motia.kill()
  web.kill()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
