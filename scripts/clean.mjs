import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const targets = ['dist', '.motia', '.mermaid', 'apps/web/.next']

for (const rel of targets) {
  const full = path.join(rootDir, rel)
  if (fs.existsSync(full)) {
    fs.rmSync(full, { recursive: true, force: true })
    console.log(`Removed ${rel}`)
  }
}
