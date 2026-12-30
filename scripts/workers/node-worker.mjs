// Node.js worker for the iii engine: in development it bundles the TypeScript
// steps with Motia's build first; in production it runs the prebuilt bundle.
// Either way the bundle runs in this same process.
//
// Running the bundle in-process (rather than spawning `node dist/index-dev.js`)
// matters on Windows: when the engine restarts or stops a worker it terminates
// this process, and a spawned grandchild would survive holding the engine's
// inherited listening sockets.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exitWhenParentDies } from './parent-watch.mjs'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
process.chdir(rootDir)

// In production the bundle is built once, ahead of time (npm run build), so a
// worker restart never compiles code on the server.
const production = process.env.NODE_ENV === 'production'
const bundle = path.join(rootDir, 'dist', production ? 'index-production.js' : 'index-dev.js')

if (production) {
  if (!fs.existsSync(bundle)) {
    console.error('[node-worker] dist/index-production.js is missing. Run `npm run build` before starting.')
    process.exit(1)
  }
} else {
  const motiaCli = path.join(rootDir, 'node_modules', 'motia', 'dist', 'new', 'cli.mjs')
  const build = spawnSync(process.execPath, [motiaCli, 'dev'], { cwd: rootDir, stdio: 'inherit' })
  if (build.status !== 0) {
    console.error('[node-worker] Motia build failed; fix the errors above and save to retry.')
    process.exit(build.status ?? 1)
  }
}

exitWhenParentDies()
if (production) {
  // The production bundle is an ES module that inlines CommonJS packages
  // (dotenv, pg, ...). Their require() calls go through a shim that falls back
  // to a global require, which ES modules do not have; give it one.
  globalThis.require ??= createRequire(bundle)
}
await import(pathToFileURL(bundle).href)
