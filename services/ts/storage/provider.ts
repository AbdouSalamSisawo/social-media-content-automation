// Media storage: one interface over the local filesystem (development only)
// and S3-compatible object storage (Cloudflare R2, or S3) for production.
//
// Keys are always generated here, never taken from a request, and originals
// are written once: a put to an existing key fails instead of replacing it.

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getConfig, type AppConfig } from '../config'
import { repoRoot } from '../paths'

export type UploadCategory = 'image' | 'pdf' | 'video'

export interface DetectedUpload {
  mimeType: string
  category: UploadCategory
  extension: string
}

/** A file the user sent that the studio will not store. The message is safe to show. */
export class UploadRejectedError extends Error {
  constructor(
    message: string,
    readonly code: 'empty' | 'unsupported_type' | 'wrong_type' | 'too_large',
  ) {
    super(message)
    this.name = 'UploadRejectedError'
  }
}

export interface MediaStorageProvider {
  readonly providerName: 'local' | 'r2' | 's3'
  putObject(key: string, data: Buffer, mimeType: string): Promise<void>
  getObject(key: string): Promise<Buffer>
  deleteObject(key: string): Promise<void>
  /**
   * A URL a third party (a social platform, the browser) can fetch, or null
   * when the provider cannot serve one (local storage).
   */
  getAccessibleUrl(key: string, ttlSeconds?: number): Promise<string | null>
}

// ISO base-media brands that are video. Other ftyp brands (heic, mif1, avif…)
// are still images or audio and must not be accepted as video.
const VIDEO_BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4VH', 'dash', 'qt  '])

/** Identifies a file by its leading bytes. The client's declared type is never trusted. */
export function detectUpload(buf: Buffer): DetectedUpload | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', category: 'image', extension: 'jpg' }
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: 'image/png', category: 'image', extension: 'png' }
  }
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    return { mimeType: 'image/webp', category: 'image', extension: 'webp' }
  }
  if (buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-') {
    return { mimeType: 'application/pdf', category: 'pdf', extension: 'pdf' }
  }
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp') {
    const brand = buf.toString('latin1', 8, 12)
    if (brand === 'qt  ') return { mimeType: 'video/quicktime', category: 'video', extension: 'mov' }
    if (VIDEO_BRANDS.has(brand)) return { mimeType: 'video/mp4', category: 'video', extension: 'mp4' }
    return null
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mimeType: 'video/webm', category: 'video', extension: 'webm' }
  }
  return null
}

/** Checks an upload's real type and size. Throws UploadRejectedError. */
export function validateUpload(
  buf: Buffer,
  expected: UploadCategory | UploadCategory[],
  limits: AppConfig['limits'] = getConfig().limits,
): DetectedUpload {
  if (buf.length === 0) throw new UploadRejectedError('The file is empty.', 'empty')
  const detected = detectUpload(buf)
  if (!detected) {
    throw new UploadRejectedError('This file type is not supported. Use JPEG, PNG, WebP, PDF, MP4, MOV or WebM.', 'unsupported_type')
  }
  const allowed = Array.isArray(expected) ? expected : [expected]
  if (!allowed.includes(detected.category)) {
    throw new UploadRejectedError(`Expected ${allowed.join(' or ')}, but this file is ${detected.category === 'pdf' ? 'a PDF' : `a ${detected.category}`}.`, 'wrong_type')
  }
  const max =
    detected.category === 'image'
      ? limits.maxImageUploadBytes
      : detected.category === 'pdf'
        ? limits.maxPdfUploadBytes
        : limits.maxVideoUploadBytes
  if (buf.length > max) {
    throw new UploadRejectedError(`The file is larger than the ${Math.floor(max / (1024 * 1024))} MB limit.`, 'too_large')
  }
  return detected
}

export const sha256Hex = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex')

/** originals/<workspace>/<yyyy-mm-dd>/<random>.<ext>: unguessable and never reused. */
export function buildStorageKey(
  workspaceId: string,
  tier: 'originals' | 'derivatives',
  extension: string,
  now = new Date(),
): string {
  const ws = workspaceId.replace(/[^A-Za-z0-9_-]/g, '_')
  const ext = extension.replace(/[^A-Za-z0-9]/g, '').toLowerCase()
  return `${tier}/${ws}/${now.toISOString().slice(0, 10)}/${crypto.randomBytes(16).toString('hex')}.${ext}`
}

const KEY_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/

/** Rejects keys that could escape the storage root or address something unexpected. */
export function assertSafeKey(key: string): void {
  if (key.length > 512 || !KEY_PATTERN.test(key) || key.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error(`Invalid storage key: ${JSON.stringify(key.slice(0, 80))}`)
  }
}

export class LocalStorageProvider implements MediaStorageProvider {
  readonly providerName = 'local' as const
  readonly rootDir: string

  constructor(localDir: string = getConfig().storage.localDir) {
    this.rootDir = path.resolve(repoRoot(), localDir)
  }

  private resolve(key: string): string {
    assertSafeKey(key)
    const full = path.resolve(this.rootDir, ...key.split('/'))
    const rel = path.relative(this.rootDir, full)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Storage key escapes the storage root')
    return full
  }

  async putObject(key: string, data: Buffer): Promise<void> {
    const full = this.resolve(key)
    await fs.mkdir(path.dirname(full), { recursive: true })
    // 'wx' fails if the file exists: stored objects are never overwritten.
    await fs.writeFile(full, data, { flag: 'wx' })
  }

  async getObject(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key))
  }

  async deleteObject(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true })
  }

  async getAccessibleUrl(): Promise<string | null> {
    return null
  }
}

export class S3StorageProvider implements MediaStorageProvider {
  readonly providerName: 'r2' | 's3'
  private readonly client: S3Client
  private readonly bucket: string
  private readonly publicBaseUrl: string

  constructor(storage: AppConfig['storage'] = getConfig().storage) {
    this.providerName = storage.provider === 's3' ? 's3' : 'r2'
    this.bucket = storage.r2BucketName
    this.publicBaseUrl = storage.publicBaseUrl.replace(/\/+$/, '')
    const endpoint =
      storage.s3Endpoint || (storage.r2AccountId ? `https://${storage.r2AccountId}.r2.cloudflarestorage.com` : undefined)
    if (!storage.r2AccessKeyId || !storage.r2SecretAccessKey || !this.bucket || (this.providerName === 'r2' && !endpoint)) {
      throw new Error('Object storage needs R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME and R2_ACCOUNT_ID or S3_ENDPOINT')
    }
    this.client = new S3Client({
      region: storage.s3Region || 'auto',
      endpoint,
      // Custom endpoints (R2, MinIO) are addressed by path, not bucket subdomain.
      forcePathStyle: Boolean(endpoint),
      credentials: { accessKeyId: storage.r2AccessKeyId, secretAccessKey: storage.r2SecretAccessKey },
    })
  }

  async putObject(key: string, data: Buffer, mimeType: string): Promise<void> {
    assertSafeKey(key)
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: mimeType,
        // Supported by S3 and R2: refuse to replace an existing object.
        IfNoneMatch: '*',
      }),
    )
  }

  async getObject(key: string): Promise<Buffer> {
    assertSafeKey(key)
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }))
    const bytes = await res.Body?.transformToByteArray()
    if (!bytes) throw new Error(`Object not found: ${key}`)
    return Buffer.from(bytes)
  }

  async deleteObject(key: string): Promise<void> {
    assertSafeKey(key)
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
  }

  async getAccessibleUrl(key: string, ttlSeconds = 3600): Promise<string> {
    assertSafeKey(key)
    if (this.publicBaseUrl) return `${this.publicBaseUrl}/${key}`
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: Math.min(Math.max(ttlSeconds, 60), 7 * 24 * 3600),
    })
  }
}

export function createStorageProvider(cfg: AppConfig = getConfig()): MediaStorageProvider {
  return cfg.storage.provider === 'local' ? new LocalStorageProvider(cfg.storage.localDir) : new S3StorageProvider(cfg.storage)
}

let shared: MediaStorageProvider | null = null

/** The process-wide provider, created on first use. */
export function getStorage(): MediaStorageProvider {
  shared ??= createStorageProvider()
  return shared
}

/**
 * The shared provider, or undefined when storage is misconfigured. Lets an
 * endpoint answer 503 for uploads instead of failing every request.
 */
export function tryGetStorage(onError?: (message: string) => void): MediaStorageProvider | undefined {
  try {
    return getStorage()
  } catch (err) {
    onError?.(err instanceof Error ? err.message : String(err))
    return undefined
  }
}
