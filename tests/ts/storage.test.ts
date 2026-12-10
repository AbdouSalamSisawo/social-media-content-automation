import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { loadConfig } from '../../services/ts/config'
import {
  LocalStorageProvider,
  S3StorageProvider,
  UploadRejectedError,
  assertSafeKey,
  buildStorageKey,
  detectUpload,
  sha256Hex,
  validateUpload,
} from '../../services/ts/storage/provider'

const bytes = (...parts: Array<number[] | string>) =>
  Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))))

const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], 'rest of a jpeg')
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'IHDR')
const WEBP = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ')
const PDF = bytes('%PDF-1.7\n')
const MP4 = bytes([0, 0, 0, 0x18], 'ftypisom', [0, 0, 0, 0])
const MOV = bytes([0, 0, 0, 0x14], 'ftypqt  ', [0, 0, 0, 0])
const HEIC = bytes([0, 0, 0, 0x18], 'ftypheic', [0, 0, 0, 0])
const WEBM = bytes([0x1a, 0x45, 0xdf, 0xa3, 0x01])

const limits = { maxImageUploadBytes: 64, maxPdfUploadBytes: 64, maxVideoUploadBytes: 64 }

describe('detectUpload', () => {
  it('identifies supported files by their leading bytes', () => {
    expect(detectUpload(JPEG)).toMatchObject({ mimeType: 'image/jpeg', category: 'image' })
    expect(detectUpload(PNG)).toMatchObject({ mimeType: 'image/png', category: 'image' })
    expect(detectUpload(WEBP)).toMatchObject({ mimeType: 'image/webp', category: 'image' })
    expect(detectUpload(PDF)).toMatchObject({ mimeType: 'application/pdf', category: 'pdf' })
    expect(detectUpload(MP4)).toMatchObject({ mimeType: 'video/mp4', category: 'video' })
    expect(detectUpload(MOV)).toMatchObject({ mimeType: 'video/quicktime', extension: 'mov' })
    expect(detectUpload(WEBM)).toMatchObject({ mimeType: 'video/webm', category: 'video' })
  })

  it('does not accept other ISO media brands, HTML or scripts', () => {
    expect(detectUpload(HEIC)).toBeNull()
    expect(detectUpload(Buffer.from('<html><script>alert(1)</script>'))).toBeNull()
    expect(detectUpload(Buffer.from('#!/bin/sh'))).toBeNull()
    expect(detectUpload(Buffer.alloc(0))).toBeNull()
  })
})

describe('validateUpload', () => {
  it('returns the detected type when the category and size are allowed', () => {
    expect(validateUpload(PDF, 'pdf', limits).extension).toBe('pdf')
    expect(validateUpload(PNG, ['image', 'video'], limits).category).toBe('image')
  })

  it('rejects empty, unknown, mismatched and oversized files with a code', () => {
    const code = (fn: () => unknown) => {
      try {
        fn()
      } catch (err) {
        expect(err).toBeInstanceOf(UploadRejectedError)
        return (err as UploadRejectedError).code
      }
      return 'accepted'
    }
    expect(code(() => validateUpload(Buffer.alloc(0), 'pdf', limits))).toBe('empty')
    expect(code(() => validateUpload(Buffer.from('plain text'), 'pdf', limits))).toBe('unsupported_type')
    expect(code(() => validateUpload(JPEG, 'pdf', limits))).toBe('wrong_type')
    expect(code(() => validateUpload(Buffer.concat([PDF, Buffer.alloc(64)]), 'pdf', limits))).toBe('too_large')
  })
})

describe('storage keys', () => {
  it('builds unguessable keys scoped to the workspace and date', () => {
    const key = buildStorageKey('ws_ab/../c', 'originals', '.PDF', new Date('2026-12-10T00:00:00Z'))
    expect(key).toMatch(/^originals\/ws_ab____c\/2026-12-10\/[0-9a-f]{32}\.pdf$/)
    expect(() => assertSafeKey(key)).not.toThrow()
    expect(buildStorageKey('ws', 'originals', 'pdf')).not.toBe(buildStorageKey('ws', 'originals', 'pdf'))
  })

  it('rejects traversal, absolute and odd keys', () => {
    for (const key of ['../etc/passwd', 'a/../../b', '/abs/key', 'C:\\x', 'a//b', 'a/./b', '', 'a b']) {
      expect(() => assertSafeKey(key), key).toThrow()
    }
  })
})

describe('LocalStorageProvider', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'smca-storage-'))
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
  const storage = new LocalStorageProvider(root)

  it('stores, reads and deletes an object', async () => {
    const key = buildStorageKey('ws_1', 'originals', 'pdf')
    await storage.putObject(key, PDF)
    expect((await storage.getObject(key)).equals(PDF)).toBe(true)
    expect(await storage.getAccessibleUrl()).toBeNull()
    await storage.deleteObject(key)
    await expect(storage.getObject(key)).rejects.toThrow()
    await expect(storage.deleteObject(key)).resolves.toBeUndefined()
  })

  it('never overwrites an existing object', async () => {
    const key = buildStorageKey('ws_1', 'originals', 'png')
    await storage.putObject(key, PNG)
    await expect(storage.putObject(key, JPEG)).rejects.toThrow()
    expect((await storage.getObject(key)).equals(PNG)).toBe(true)
  })

  it('refuses keys outside its root, including sibling folders with the same prefix', async () => {
    await expect(storage.getObject('../outside.txt')).rejects.toThrow()
    await expect(storage.getObject(`../${path.basename(root)}-evil/x.txt`)).rejects.toThrow()
  })
})

describe('S3StorageProvider', () => {
  const storage = (extra: Record<string, string> = {}) =>
    new S3StorageProvider(
      loadConfig({
        STORAGE_PROVIDER: 'r2',
        R2_ACCOUNT_ID: 'acct123',
        R2_ACCESS_KEY_ID: 'AKIDEXAMPLE',
        R2_SECRET_ACCESS_KEY: 'secret',
        R2_BUCKET_NAME: 'media',
        ...extra,
      }).storage,
    )

  it('requires credentials and a bucket', () => {
    expect(() => new S3StorageProvider(loadConfig({ STORAGE_PROVIDER: 'r2' }).storage)).toThrow(/R2_ACCESS_KEY_ID/)
  })

  it('uses the public origin when one is configured', async () => {
    const url = await storage({ R2_PUBLIC_BASE_URL: 'https://media.example.com/' }).getAccessibleUrl('originals/ws/2026-12-10/a.png')
    expect(url).toBe('https://media.example.com/originals/ws/2026-12-10/a.png')
  })

  it('otherwise signs a short-lived URL against the R2 endpoint, offline', async () => {
    const url = new URL(await storage().getAccessibleUrl('originals/ws/2026-12-10/a.png', 120))
    expect(url.hostname).toBe('acct123.r2.cloudflarestorage.com')
    expect(url.pathname).toBe('/media/originals/ws/2026-12-10/a.png')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('120')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
  })
})

it('hashes content as lowercase hex SHA-256', () => {
  expect(sha256Hex(Buffer.from('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
