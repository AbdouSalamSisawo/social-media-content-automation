// Python worker for the iii engine: runs the Motia Python runtime from the
// project virtual environment, through a bootstrap that exits when this
// launcher dies (see python_bootstrap.py).

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { exitWhenParentDies } from './parent-watch.mjs'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const isWin = process.platform === 'win32'
const venvPython = isWin
  ? path.join(rootDir, '.venv', 'Scripts', 'python.exe')
  : path.join(rootDir, '.venv', 'bin', 'python')
const python = process.env.PYTHON_BIN || venvPython

if (!process.env.PYTHON_BIN && !fs.existsSync(venvPython)) {
  console.error('[python-worker] .venv not found. Run `npm run setup:py` first.')
  process.exit(1)
}

const child = spawn(
  python,
  [path.join(rootDir, 'scripts', 'workers', 'python_bootstrap.py'), 'run', '--dir', 'steps'],
  {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, PYTHONPATH: rootDir, PYTHONUNBUFFERED: '1' },
  },
)

const stop = () => child.kill()
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('exit', stop)
child.on('exit', (code) => process.exit(code ?? 0))
exitWhenParentDies()
