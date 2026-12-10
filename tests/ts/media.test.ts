import { afterAll, describe, expect, it } from 'vitest'
import type { SessionContext } from '../../services/ts/auth/service'
import { deleteMedia, getMediaContent, listMedia, reorderMedia, updateMedia, uploadImage } from '../../services/ts/content/media'
import { CampaignRepository, createId } from '../../services/ts/db/repositories'
import { imageSize } from '../../services/ts/storage/image-size'
import type { MediaStorageProvider } from '../../services/ts/storage/provider'
import { createOwner, testDb } from './helpers'

const db = testDb()
afterAll(() => db.close())

// --- Minimal image headers, enough for type detection and size parsing ---

function png(width: number, height: number, salt = 0): Buffer {
  const ihdr = Buffer.alloc(25)
  ihdr.writeUInt32BE(13, 0)
  ihdr.write('IHDR', 4, 'latin1')
  ihdr.writeUInt32BE(width, 8)
  ihdr.writeUInt32BE(height, 12)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.from([salt])])
}

function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0', 'latin1'), 1, 1, 0, 0, 1, 0, 1, 0, 0])
  const sof = Buffer.alloc(19)
  sof.writeUInt16BE(0xffc2, 0) // progressive
  sof.writeUInt16BE(17, 2)
  sof[4] = 8
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, Buffer.from([0xff, 0xff]), sof, Buffer.alloc(8)])
}

function webp(kind: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Buffer {
  const b = Buffer.alloc(32)
  b.write('RIFF', 0, 'latin1')
  b.writeUInt32LE(24, 4)
  b.write('WEBP', 8, 'latin1')
  b.write(kind, 12, 'latin1')
  b.writeUInt32LE(12, 16)
  if (kind === 'VP8 ') {
    b.set([0x9d, 0x01, 0x2a], 23)
    b.writeUInt16LE(width, 26)
    b.writeUInt16LE(height, 28)
  } else if (kind === 'VP8L') {
    b[20] = 0x2f
    b.writeUInt32LE(((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14), 21)
  } else {
    b.writeUIntLE(width - 1, 24, 3)
    b.writeUIntLE(height - 1, 27, 3)
  }
  return b
}

describe('imageSize', () => {
  it('reads dimensions from PNG, JPEG and every WebP flavour', () => {
    expect(imageSize(png(1080, 1350), 'image/png')).toEqual({ width: 1080, height: 1350 })
    expect(imageSize(jpeg(1234, 567), 'image/jpeg')).toEqual({ width: 1234, height: 567 })
    expect(imageSize(webp('VP8 ', 640, 480), 'image/webp')).toEqual({ width: 640, height: 480 })
    expect(imageSize(webp('VP8L', 1200, 628), 'image/webp')).toEqual({ width: 1200, height: 628 })
    expect(imageSize(webp('VP8X', 5000, 3000), 'image/webp')).toEqual({ width: 5000, height: 3000 })
  })

  it('returns null for truncated or zero-sized headers instead of throwing', () => {
    expect(imageSize(png(100, 100).subarray(0, 20), 'image/png')).toBeNull()
    expect(imageSize(png(0, 100), 'image/png')).toBeNull()
    expect(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]), 'image/jpeg')).toBeNull()
    expect(imageSize(png(10, 10), 'image/gif')).toBeNull()
  })
})

// --- Service ---

async function session(role: SessionContext['role'] = 'owner'): Promise<SessionContext> {
  const owner = await createOwner(db)
  return {
    sessionId: 'ses_test',
    userId: owner.userId,
    workspaceId: owner.workspaceId,
    email: owner.email,
    name: 'Test Owner',
    role,
    timezone: 'Asia/Kuala_Lumpur',
  }
}

function memoryStorage(publicUrl = false): MediaStorageProvider & { objects: Map<string, Buffer> } {
  const objects = new Map<string, Buffer>()
  return {
    providerName: publicUrl ? 'r2' : 'local',
    objects,
    async putObject(key, data) {
      if (objects.has(key)) throw new Error('exists')
      objects.set(key, data)
    },
    async getObject(key) {
      const data = objects.get(key)
      if (!data) throw new Error('missing')
      return data
    },
    async deleteObject(key) {
      objects.delete(key)
    },
    async getAccessibleUrl(key) {
      return publicUrl ? `https://media.example.com/${key}` : null
    },
  }
}

type Asset = { id: string; width: number; height: number; alt_text: string; sort_order: number; status: string; campaign_id: string | null }
const upload = async (s: SessionContext, storage: MediaStorageProvider, data: Buffer, extra: Record<string, unknown> = {}) =>
  uploadImage(db, s, { fileName: 'C:\\fakepath\\hero.png', contentBase64: data.toString('base64'), ...extra }, { storage })
const assetOf = (res: { body: unknown }) => (res.body as { asset: Asset }).asset

describe('uploadImage', () => {
  it('stores the original with its real dimensions and never exposes the storage key', async () => {
    const s = await session()
    const storage = memoryStorage()
    const res = await upload(s, storage, png(1080, 1350), { altText: ' Team photo ' })
    expect(res.status).toBe(201)
    const asset = assetOf(res)
    expect(asset).toMatchObject({ width: 1080, height: 1350, alt_text: 'Team photo', sort_order: 0, status: 'active' })
    expect(asset).not.toHaveProperty('storage_key')
    expect(storage.objects.size).toBe(1)
    const row = await db.get('SELECT file_name, mime_type, kind, is_original FROM media_assets WHERE id = $1', [asset.id])
    expect(row).toEqual({ file_name: 'hero.png', mime_type: 'image/png', kind: 'image', is_original: true })
  })

  it('returns the existing asset when the same image is uploaded again', async () => {
    const s = await session()
    const storage = memoryStorage()
    const first = assetOf(await upload(s, storage, png(10, 10)))
    const again = await upload(s, storage, png(10, 10))
    expect(again.status).toBe(200)
    expect(again.body).toMatchObject({ duplicate: true, asset: { id: first.id } })
    expect(storage.objects.size).toBe(1)
    // A different image goes to the end of the order.
    expect(assetOf(await upload(s, storage, png(10, 10, 1))).sort_order).toBe(1)
  })

  it('refuses PDFs, unreadable and oversized images, and uploads without storage', async () => {
    const s = await session()
    const storage = memoryStorage()
    expect((await upload(s, storage, Buffer.from('%PDF-1.7\n'))).status).toBe(400)
    expect((await upload(s, storage, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).status).toBe(400)
    const huge = await upload(s, storage, png(20_000, 100))
    expect(huge.status).toBe(400)
    expect((huge.body as { error: string }).error).toMatch(/20000×100 pixels/)
    const limits = { maxImageUploadBytes: 8, maxPdfUploadBytes: 8, maxVideoUploadBytes: 8 }
    expect((await uploadImage(db, s, { fileName: 'a.png', contentBase64: png(5, 5).toString('base64') }, { storage, limits })).status).toBe(413)
    expect((await uploadImage(db, s, { fileName: 'a.png', contentBase64: png(5, 5).toString('base64') }, {})).status).toBe(503)
    expect((await upload(s, storage, png(5, 5), { campaignId: 'cmp_00000000000000000000' })).status).toBe(404)
    expect((await upload({ ...s, role: 'viewer' }, storage, png(5, 5))).status).toBe(403)
    expect(storage.objects.size).toBe(0)
  })
})

describe('library management', () => {
  it('lists by campaign and status, and archives and restores', async () => {
    const s = await session()
    const storage = memoryStorage()
    const campaign = await new CampaignRepository(db).create({ workspaceId: s.workspaceId, ownerUserId: s.userId, title: 'Launch' })
    const a = assetOf(await upload(s, storage, png(1, 1, 1), { campaignId: campaign.id }))
    const b = assetOf(await upload(s, storage, png(1, 1, 2), { altText: 'Product close-up' }))
    const ids = async (q: Record<string, string>) => ((await listMedia(db, s, q)).body as { assets: Asset[] }).assets.map((x) => x.id)

    expect(await ids({})).toEqual([a.id, b.id])
    expect(await ids({ campaign: campaign.id })).toEqual([a.id])
    expect(await ids({ campaign: 'none' })).toEqual([b.id])
    expect(await ids({ search: 'close-up' })).toEqual([b.id])

    expect((await updateMedia(db, s, a.id, { status: 'archived' })).status).toBe(200)
    expect(await ids({})).toEqual([b.id])
    expect(await ids({ status: 'archived' })).toEqual([a.id])
    expect(assetOf(await updateMedia(db, s, a.id, { status: 'active', altText: 'Hero', campaignId: null }))).toMatchObject({
      status: 'active',
      alt_text: 'Hero',
      campaign_id: null,
    })
    expect((await updateMedia(db, s, a.id, {})).status).toBe(400)
  })

  it('reorders only the caller’s images', async () => {
    const s = await session()
    const other = await session()
    const storage = memoryStorage()
    const a = assetOf(await upload(s, storage, png(1, 1, 3)))
    const b = assetOf(await upload(s, storage, png(1, 1, 4)))
    expect((await reorderMedia(db, s, { ids: [b.id, a.id] })).status).toBe(200)
    expect(((await listMedia(db, s, {})).body as { assets: Asset[] }).assets.map((x) => x.id)).toEqual([b.id, a.id])

    expect((await reorderMedia(db, other, { ids: [a.id, b.id] })).status).toBe(404)
    expect((await reorderMedia(db, s, { ids: [a.id, a.id] })).status).toBe(400)
  })

  it('deletes an unused image and its file, but not one a draft uses', async () => {
    const s = await session()
    const storage = memoryStorage()
    const used = assetOf(await upload(s, storage, png(2, 2, 5)))
    const unused = assetOf(await upload(s, storage, png(2, 2, 6)))
    await db.execute(
      `INSERT INTO drafts (id, workspace_id, owner_user_id, platform, media_asset_ids) VALUES ($1, $2, $3, 'linkedin', $4)`,
      [createId('drf'), s.workspaceId, s.userId, JSON.stringify([used.id])],
    )
    expect((await deleteMedia(db, s, used.id, { storage })).status).toBe(409)
    expect((await deleteMedia(db, s, unused.id, { storage })).status).toBe(200)
    expect(storage.objects.size).toBe(1)
    expect(await db.get('SELECT status FROM media_assets WHERE id = $1', [unused.id])).toEqual({ status: 'deleted' })
    expect((await deleteMedia(db, s, unused.id, { storage })).status).toBe(404)
    expect((await getMediaContent(db, s, unused.id, { storage })).status).toBe(404)
    // Uploading the same picture again after deleting it creates a new asset.
    expect((await upload(s, storage, png(2, 2, 6))).status).toBe(201)
  })
})

describe('getMediaContent', () => {
  it('returns the bytes for local storage and a URL for object storage, for the owner only', async () => {
    const s = await session()
    const other = await session()
    const local = memoryStorage()
    const image = png(3, 3, 7)
    const asset = assetOf(await upload(s, local, image))
    const inline = await getMediaContent(db, s, asset.id, { storage: local })
    expect(inline.body).toMatchObject({ mimeType: 'image/png', fileName: 'hero.png', contentBase64: image.toString('base64') })
    expect((await getMediaContent(db, other, asset.id, { storage: local })).status).toBe(404)

    const r2 = memoryStorage(true)
    const remote = assetOf(await upload(s, r2, png(3, 3, 8)))
    const res = await getMediaContent(db, s, remote.id, { storage: r2 })
    expect((res.body as { url: string }).url).toMatch(/^https:\/\/media\.example\.com\/originals\//)
    expect(res.body).not.toHaveProperty('contentBase64')
  })
})
