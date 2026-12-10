import { afterAll, describe, expect, it } from 'vitest'
import { CampaignRepository, MaterialRepository, MediaAssetRepository, createId } from '../../services/ts/db/repositories'
import { runMigrations } from '../../services/ts/db/client'
import { createOwner, testDb } from './helpers'

const db = testDb()
const campaigns = new CampaignRepository(db)
const materials = new MaterialRepository(db)
const media = new MediaAssetRepository(db)
afterAll(() => db.close())

describe('database encoding', () => {
  it('stores emoji and non-Latin text unchanged', async () => {
    const { encoding } = (await db.get<{ encoding: string }>(
      'SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = current_database()',
    ))!
    expect(encoding).toBe('UTF8')
    const text = 'Ship it 🚀 · مرحبا · 你好 · Ñandú'
    expect((await db.get<{ t: string }>('SELECT $1::text AS t', [text]))!.t).toBe(text)
  })
})

describe('migrations', () => {
  it('are idempotent', async () => {
    expect(await runMigrations(db)).toEqual([])
  })
})

describe('tenant isolation', () => {
  it('scopes repository reads to the workspace', async () => {
    const a = await createOwner(db)
    const b = await createOwner(db)
    const campaign = await campaigns.create({ workspaceId: a.workspaceId, ownerUserId: a.userId, title: 'Conference' })
    expect(await campaigns.getById(a.workspaceId, campaign.id)).not.toBeNull()
    expect(await campaigns.getById(b.workspaceId, campaign.id)).toBeNull()
    expect(await campaigns.update(b.workspaceId, campaign.id, { title: 'hijacked' })).toBeNull()
    expect(await campaigns.remove(b.workspaceId, campaign.id)).toBe(false)
  })

  it('prevents a row from referencing another workspace, at the database level', async () => {
    const a = await createOwner(db)
    const b = await createOwner(db)
    const campaignOfA = await campaigns.create({ workspaceId: a.workspaceId, ownerUserId: a.userId, title: 'A only' })
    await expect(
      materials.create({ workspaceId: b.workspaceId, ownerUserId: b.userId, campaignId: campaignOfA.id, sourceType: 'text' }),
    ).rejects.toThrow(/foreign key/)
  })

  it('keeps workspace_id when a referenced campaign is deleted', async () => {
    const a = await createOwner(db)
    const campaign = await campaigns.create({ workspaceId: a.workspaceId, ownerUserId: a.userId, title: 'Temp' })
    const material = await materials.create({
      workspaceId: a.workspaceId,
      ownerUserId: a.userId,
      campaignId: campaign.id,
      sourceType: 'text',
      rawText: 'notes',
    })
    await campaigns.remove(a.workspaceId, campaign.id)
    const after = await materials.getById(a.workspaceId, material.id)
    expect(after?.campaign_id).toBeNull()
    expect(after?.workspace_id).toBe(a.workspaceId)
  })
})

describe('constraints', () => {
  it('rejects invalid lifecycle states', async () => {
    const a = await createOwner(db)
    await expect(
      db.execute(
        "INSERT INTO campaigns (id, workspace_id, owner_user_id, title, status) VALUES ($1, $2, $3, 'x', 'bogus')",
        [createId('cmp'), a.workspaceId, a.userId],
      ),
    ).rejects.toThrow(/check constraint/)
  })

  it('rejects an asset marked both original and AI-generated', async () => {
    const a = await createOwner(db)
    await expect(
      media.create({
        workspaceId: a.workspaceId,
        ownerUserId: a.userId,
        kind: 'image',
        isOriginal: true,
        isAiGenerated: true,
        fileName: 'x.png',
        mimeType: 'image/png',
        byteSize: 1,
        storageProvider: 'local',
        storageKey: createId('key'),
        sha256: 'x',
      }),
    ).rejects.toThrow(/check constraint/)
  })

  it('rejects a campaign that ends before it starts', async () => {
    const a = await createOwner(db)
    await expect(
      campaigns.create({
        workspaceId: a.workspaceId,
        ownerUserId: a.userId,
        title: 'Backwards',
        startDate: '2026-12-10',
        endDate: '2026-12-01',
      }),
    ).rejects.toThrow(/check constraint/)
  })
})

describe('repositories', () => {
  it('round-trips JSONB arrays and applies partial updates', async () => {
    const a = await createOwner(db)
    const c = await campaigns.create({
      workspaceId: a.workspaceId,
      ownerUserId: a.userId,
      title: 'Launch',
      targetPlatforms: ['linkedin', 'instagram'],
      objectives: ['awareness'],
    })
    expect(c.target_platforms).toEqual(['linkedin', 'instagram'])
    const updated = await campaigns.update(a.workspaceId, c.id, { status: 'active', startDate: '2026-12-01' })
    expect(updated?.status).toBe('active')
    expect(updated?.title).toBe('Launch')
    expect(updated?.objectives).toEqual(['awareness'])
  })

  it('searches with LIKE wildcards treated literally', async () => {
    const a = await createOwner(db)
    await campaigns.create({ workspaceId: a.workspaceId, ownerUserId: a.userId, title: '100% Growth' })
    await campaigns.create({ workspaceId: a.workspaceId, ownerUserId: a.userId, title: '100 Growth' })
    const found = await campaigns.list(a.workspaceId, { search: '100%' })
    expect(found.map((c) => c.title)).toEqual(['100% Growth'])
  })

  it('reorders media in one statement', async () => {
    const a = await createOwner(db)
    const make = (name: string) =>
      media.create({
        workspaceId: a.workspaceId,
        ownerUserId: a.userId,
        kind: 'image',
        fileName: name,
        mimeType: 'image/png',
        byteSize: 10,
        storageProvider: 'local',
        storageKey: createId('key'),
        sha256: 'x',
      })
    const [x, y, z] = [await make('x.png'), await make('y.png'), await make('z.png')]
    await media.reorder(a.workspaceId, [z.id, x.id, y.id])
    const list = await media.list(a.workspaceId)
    expect(list.map((m) => m.file_name)).toEqual(['z.png', 'x.png', 'y.png'])
  })
})
