// Stops a local dev stack that was not shut down cleanly: the iii engine, any
// worker processes still holding the engine's ports, and the web app.
//
// Usage: npm run stop

import { spawnSync } from 'node:child_process'
import dotenv from 'dotenv'

dotenv.config()

const ports = [process.env.MOTIA_PORT || '3111', process.env.STREAMS_PORT || '3112', '49134', process.env.WEB_PORT || '3001']
const isWin = process.platform === 'win32'

function listenerPids() {
  if (isWin) {
    const script = `Get-NetTCPConnection -LocalPort ${ports.join(',')} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique`
    const res = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
    return res.stdout.split(/\s+/).filter(Boolean)
  }
  const res = spawnSync('lsof', ['-ti', ...ports.flatMap((p) => ['-i', `tcp:${p}`]), '-sTCP:LISTEN'], {
    encoding: 'utf8',
  })
  return res.stdout.split(/\s+/).filter(Boolean)
}

function killTree(pid) {
  if (isWin) {
    spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' })
  } else {
    spawnSync('kill', ['-TERM', pid], { stdio: 'ignore' })
  }
}

if (isWin) {
  // A socket can still be reported under an engine pid that has already exited,
  // while the real holder is a surviving worker; match workers by command line too.
  const script = String.raw`Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'iii.exe' -or $_.CommandLine -match 'scripts[\\/]workers[\\/]|python_bootstrap\.py|dist[\\/]index-dev\.js' } | Select-Object -ExpandProperty ProcessId`
  const res = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
  for (const pid of res.stdout.split(/\s+/).filter(Boolean)) killTree(pid)
}

for (const pid of listenerPids()) killTree(pid)

const remaining = listenerPids()
if (remaining.length) {
  console.error(`Ports ${ports.join(', ')} are still held by: ${remaining.join(', ')}`)
  process.exit(1)
}
console.log('Local dev stack stopped.')
