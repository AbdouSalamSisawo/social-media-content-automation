import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const venvDir = path.join(rootDir, '.venv')
const isWin = process.platform === 'win32'
const pythonCandidates = isWin ? ['python', 'py'] : ['python3', 'python']

function findSystemPython() {
  for (const cmd of pythonCandidates) {
    const args = cmd === 'py' ? ['-3', '--version'] : ['--version']
    const res = spawnSync(cmd, args, { stdio: 'pipe', encoding: 'utf8' })
    if (res.status === 0) {
      return { cmd, prefixArgs: cmd === 'py' ? ['-3'] : [] }
    }
  }
  throw new Error('Python 3.10+ was not found on PATH. Install Python and retry.')
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: rootDir, ...opts })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

const venvPython = isWin
  ? path.join(venvDir, 'Scripts', 'python.exe')
  : path.join(venvDir, 'bin', 'python')

if (!fs.existsSync(venvPython)) {
  const sysPy = findSystemPython()
  console.log(`Creating Python virtual environment at ${venvDir}...`)
  run(sysPy.cmd, [...sysPy.prefixArgs, '-m', 'venv', venvDir])
}

console.log('Installing Python dependencies from requirements.txt...')
run(venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip'])
run(venvPython, ['-m', 'pip', 'install', '-r', path.join(rootDir, 'requirements.txt')])
console.log('Python setup complete.')
