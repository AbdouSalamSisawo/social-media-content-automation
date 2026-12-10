// Installs the iii engine (and its console UI) pinned to the version Motia 1.0 supports.
//
// Motia 1.0.4-rc.1 only works with iii 0.9.0 (see TECHNOLOGY_DECISIONS.md, ADR-009).
// The iii install registry no longer serves that version, so we download the
// GitHub release directly and verify each archive against the SHA-256 digests
// pinned below. Binaries go to .tools/iii/, which is git-ignored.
//
// Usage: node scripts/setup-iii.mjs [--force]

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const III_VERSION = '0.9.0'
const RELEASE_BASE = `https://github.com/iii-hq/iii/releases/download/iii/v${III_VERSION}`

// Digests copied from the GitHub release metadata for iii/v0.9.0.
const DIGESTS = {
  'iii-x86_64-pc-windows-msvc.zip': '007e969918332a7f5d991cdf47aa01b1791afb5a85b45aaf75122022e078fa38',
  'iii-aarch64-pc-windows-msvc.zip': '76ccfa537ec6498b905cd15b695f9043167a49b9a13981406d06b1597f8a4b79',
  'iii-x86_64-unknown-linux-gnu.tar.gz': '49259dc13bff64d72ebe9a5913667387e511f0636dcdd1608f6078540e60d8ea',
  'iii-aarch64-unknown-linux-gnu.tar.gz': 'cf5c4c4527fa8c0cb71fa59c1e51659e4766d3c2139f3de4bcc1ccacf00b04aa',
  'iii-x86_64-apple-darwin.tar.gz': '1b9e7a600f9a0f62557132ffad453aa1badc0c6d5c0ac9073ac8b38b7c520b75',
  'iii-aarch64-apple-darwin.tar.gz': '3a12e611ed20b48714bc7b94aadd55c5d44bc2d69b7505cff6f87f5b1558015c',
  'iii-console-x86_64-pc-windows-msvc.zip': 'cfe3c1b469139230b1cfabce71a8356a4433c86eaddcbe4483a2e858b3521e74',
  'iii-console-aarch64-pc-windows-msvc.zip': 'b133354a314a4dea9f7cd24d1003fb7eb8a1ea970dd253d492894c303bf38136',
  'iii-console-x86_64-unknown-linux-gnu.tar.gz': 'fb74ec966874aeb658e38f78e66c9b9e1267fde3630aca2ccb8fd4d61b882b3e',
  'iii-console-aarch64-unknown-linux-gnu.tar.gz': '6ee0ccf462ee19dbfdc66e7c6e6a554f5382102e9c79c0383ad9329f43283cfd',
  'iii-console-x86_64-apple-darwin.tar.gz': '952123dc6ecd352e79b0299168041282dd5951de0f907ef00148b76b6653cc5b',
  'iii-console-aarch64-apple-darwin.tar.gz': '9217b699644ac6690c73f7b10c2644cd3365078e1aa921ac59c6be1248edf325',
}

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const toolsDir = path.join(rootDir, '.tools', 'iii')
const isWin = process.platform === 'win32'
const exe = (name) => (isWin ? `${name}.exe` : name)

function targetTriple() {
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]
  const platform = { win32: 'pc-windows-msvc', linux: 'unknown-linux-gnu', darwin: 'apple-darwin' }[process.platform]
  if (!arch || !platform) {
    throw new Error(`iii ${III_VERSION} has no pinned build for ${process.platform}/${process.arch}`)
  }
  return `${arch}-${platform}`
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  fs.writeFileSync(dest, buf)
  return buf
}

function extract(archive, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  // bsdtar ships with Windows 10+ and reads both .zip and .tar.gz. Call it by
  // its full path: from Git Bash, the `tar` on PATH is GNU tar, which reads
  // "C:\..." as host "C" and cannot open zip files anyway.
  const tarBin = isWin ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
  const res = spawnSync(tarBin, ['-xf', archive, '-C', destDir], { stdio: 'inherit' })
  if (res.status !== 0) throw new Error(`Failed to extract ${archive}`)
}

function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const found = findFile(full, name)
      if (found) return found
    } else if (entry.name === name) {
      return full
    }
  }
  return null
}

export function installedVersion(binary = path.join(toolsDir, exe('iii'))) {
  if (!fs.existsSync(binary)) return null
  const res = spawnSync(binary, ['--version'], { encoding: 'utf8' })
  return res.status === 0 ? res.stdout.trim().split(/\s+/).pop() : null
}

async function installComponent(component, triple) {
  const ext = isWin ? 'zip' : 'tar.gz'
  const asset = `${component}-${triple}.${ext}`
  const expected = DIGESTS[asset]
  if (!expected) throw new Error(`No pinned digest for ${asset}`)

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iii-setup-'))
  try {
    const archive = path.join(tmp, asset)
    console.log(`Downloading ${asset}...`)
    const buf = await download(`${RELEASE_BASE}/${asset}`, archive)
    const actual = createHash('sha256').update(buf).digest('hex')
    if (actual !== expected) {
      throw new Error(`Checksum mismatch for ${asset}: expected ${expected}, got ${actual}`)
    }
    extract(archive, path.join(tmp, 'x'))
    const binary = findFile(path.join(tmp, 'x'), exe(component))
    if (!binary) throw new Error(`${exe(component)} not found inside ${asset}`)
    fs.mkdirSync(toolsDir, { recursive: true })
    fs.copyFileSync(binary, path.join(toolsDir, exe(component)))
    if (!isWin) fs.chmodSync(path.join(toolsDir, exe(component)), 0o755)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

async function main() {
  const force = process.argv.includes('--force')
  const current = installedVersion()
  if (current === III_VERSION && !force) {
    console.log(`iii ${III_VERSION} is already installed at ${toolsDir}`)
    return
  }
  const triple = targetTriple()
  await installComponent('iii', triple)
  try {
    await installComponent('iii-console', triple)
  } catch (err) {
    // The console is a convenience UI; the engine works without it.
    console.warn(`Skipping iii-console: ${err instanceof Error ? err.message : err}`)
  }
  const installed = installedVersion()
  if (installed !== III_VERSION) {
    throw new Error(`Installed iii reports version ${installed}, expected ${III_VERSION}`)
  }
  console.log(`Installed iii ${III_VERSION} to ${toolsDir}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
