import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'
const venvBinDir = isWin
  ? path.join(rootDir, '.venv', 'Scripts')
  : path.join(rootDir, '.venv', 'bin')

const env = { ...process.env }
if (fs.existsSync(venvBinDir)) {
  const delimiter = isWin ? ';' : ':'
  env.PATH = `${venvBinDir}${delimiter}${env.PATH ?? ''}`
}

const motiaCli = path.join(rootDir, 'node_modules', 'motia', 'dist', 'cjs', 'cli.js')
const args = process.argv.slice(2)

const child = fs.existsSync(motiaCli)
  ? spawn(process.execPath, [motiaCli, ...args], { cwd: rootDir, env, stdio: 'inherit' })
  : spawn(isWin ? 'npx.cmd' : 'npx', ['motia', ...args], { cwd: rootDir, env, stdio: 'inherit' })

child.on('exit', (code) => {
  process.exit(code ?? 0)
})
