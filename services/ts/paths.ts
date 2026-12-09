import fs from 'node:fs'
import path from 'node:path'

let cachedRoot: string | null = null

/**
 * The repository root: the nearest directory at or above the working directory
 * that contains iii-config.yaml.
 *
 * Steps run from an esbuild bundle in dist/, so __dirname and import.meta.url do
 * not point at the source tree. Every entry point (npm scripts, the worker
 * launchers, vitest) runs with the repository root, or a folder inside it, as
 * the working directory.
 */
export function repoRoot(): string {
  if (cachedRoot) return cachedRoot
  let dir = process.cwd()
  while (true) {
    if (fs.existsSync(path.join(dir, 'iii-config.yaml'))) {
      cachedRoot = dir
      return dir
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      throw new Error(`Could not find the repository root (iii-config.yaml) above ${process.cwd()}`)
    }
    dir = parent
  }
}
