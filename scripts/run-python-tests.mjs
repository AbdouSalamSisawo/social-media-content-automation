import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'
const venvPython = isWin
  ? path.join(rootDir, '.venv', 'Scripts', 'python.exe')
  : path.join(rootDir, '.venv', 'bin', 'python')

const pythonCmd = fs.existsSync(venvPython) ? venvPython : (isWin ? 'python' : 'python3')
const result = spawnSync(pythonCmd, ['-m', 'pytest', 'tests/py', '-v'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: { ...process.env, PYTHONPATH: rootDir },
})

process.exit(result.status ?? 1)
