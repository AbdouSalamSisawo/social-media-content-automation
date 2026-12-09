// Node.js worker for the iii engine: bundles the TypeScript steps with Motia's
// build, then runs the bundle in this same process.
//
// Running the bundle in-process (rather than spawning `node dist/index-dev.js`)
// matters on Windows: when the engine restarts or stops a worker it terminates
// this process, and a spawned grandchild would survive holding the engine's
// inherited listening sockets.

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exitWhenParentDies } from './parent-watch.mjs'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
process.chdir(rootDir)

const motiaCli = path.join(rootDir, 'node_modules', 'motia', 'dist', 'new', 'cli.mjs')
const build = spawnSync(process.execPath, [motiaCli, 'dev'], { cwd: rootDir, stdio: 'inherit' })
if (build.status !== 0) {
  console.error('[node-worker] Motia build failed; fix the errors above and save to retry.')
  process.exit(build.status ?? 1)
}

exitWhenParentDies()
await import(pathToFileURL(path.join(rootDir, 'dist', 'index-dev.js')).href)
