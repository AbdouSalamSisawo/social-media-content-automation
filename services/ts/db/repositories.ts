import crypto from 'node:crypto'
import { DbClient, SqlParam } from './client'

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

export interface CampaignRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  title: string
  description: string
  category: string
  objectives_json: string
  target_platforms_json: string
  status: string
  start_date: string | null
  end_date: string | null
  created_at: string
  updated_at: string
}

export interface MaterialRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  campaign_id: string | null
  source_type: string
  title: string
  source_url: string | null
  raw_text: string | null
  extracted_text: string | null
  summary: string | null
  metadata_json: string
  status: string
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface MediaAssetRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  campaign_id: string | null
  material_id: string | null
  parent_asset_id: string | null
  kind: string
  is_original: number
  is_ai_generated: number
  file_name: string
  mime_type: string
  byte_size: number
  width: number | null
  height: number | null
  duration_seconds: number | null
  storage_provider: string
  storage_key: string
  sha256: string
  alt_text: string
  vision_context_json: string
  sort_order: number
  status: string
  created_at: string
  updated_at: string
}

export async function writeAuditLog(
  db: DbClient,
  entry: {
    workspaceId?: string | null
    userId?: string | null
    action: string
    resourceType: string
    resourceId?: string | null
    details?: Record<string, unknown>
    ipAddress?: string | null
  },
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (
      id, workspace_id, user_id, action, resource_type, resource_id, details_json, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      createId('aud'),
      entry.workspaceId ?? null,
      entry.userId ?? null,
      entry.action,
      entry.resourceType,
      entry.resourceId ?? null,
      JSON.stringify(entry.details ?? {}),
      entry.ipAddress ?? null,
      new Date().toISOString(),
    ],
  )
}

export async function recordWorkflowRun(
  db: DbClient,
  entry: {
    workspaceId: string
    traceId: string
    flowName: string
    stepName: string
    resourceType?: string | null
    resourceId?: string | null
    status: 'queued' | 'running' | 'completed' | 'failed'
    progressPct: number
    message: string
    errorMessage?: string | null
  },
): Promise<string> {
  const id = createId('run')
  const now = new Date().toISOString()
  const completedAt = entry.status === 'completed' || entry.status === 'failed' ? now : null
  await db.execute(
    `INSERT INTO workflow_runs (
      id, workspace_id, trace_id, flow_name, step_name,
      resource_type, resource_id, status, progress_pct,
      message, error_message, started_at, completed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      entry.workspaceId,
      entry.traceId,
      entry.flowName,
      entry.stepName,
      entry.resourceType ?? null,
      entry.resourceId ?? null,
      entry.status,
      entry.progressPct,
      entry.message,
      entry.errorMessage ?? null,
      now,
      completedAt,
      now,
    ],
  )
  return id
}

export class CampaignRepository {
  constructor(private readonly db: DbClient) {}

  async list(
    workspaceId: string,
    filters: { status?: string; category?: string; search?: string } = {},
  ): Promise<CampaignRecord[]> {
    const clauses = ['workspace_id = ?']
    const params: SqlParam[] = [workspaceId]

    if (filters.status) {
      clauses.push('status = ?')
      params.push(filters.status)
    }
    if (filters.category) {
      clauses.push('category = ?')
      params.push(filters.category)
    }
    if (filters.search) {
      clauses.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ?)')
      const term = `%${filters.search.toLowerCase()}%`
      params.push(term, term)
    }

    return this.db.query<CampaignRecord>(
      `SELECT * FROM campaigns WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
      params,
    )
  }

  async getById(workspaceId: string, id: string): Promise<CampaignRecord | null> {
    return this.db.get<CampaignRecord>(
      'SELECT * FROM campaigns WHERE id = ? AND workspace_id = ?',
      [id, workspaceId],
    )
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    title: string
    description?: string
    category?: string
    objectives?: string[]
    targetPlatforms?: string[]
    status?: string
    startDate?: string | null
    endDate?: string | null
  }): Promise<CampaignRecord> {
    const id = createId('cmp')
    const now = new Date().toISOString()
    await this.db.execute(
      `INSERT INTO campaigns (
        id, workspace_id, owner_user_id, title, description, category,
        objectives_json, target_platforms_json, status, start_date, end_date,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.workspaceId,
        input.ownerUserId,
        input.title,
        input.description ?? '',
        input.category ?? 'general',
        JSON.stringify(input.objectives ?? []),
        JSON.stringify(input.targetPlatforms ?? ['linkedin', 'x']),
        input.status ?? 'draft',
        input.startDate ?? null,
        input.endDate ?? null,
        now,
        now,
      ],
    )
    const created = await this.getById(input.workspaceId, id)
    if (!created) throw new Error('Failed to load created campaign')
    return created
  }

  async update(
    workspaceId: string,
    id: string,
    patch: {
      title?: string
      description?: string
      category?: string
      objectives?: string[]
      targetPlatforms?: string[]
      status?: string
      startDate?: string | null
      endDate?: string | null
    },
  ): Promise<CampaignRecord | null> {
    const existing = await this.getById(workspaceId, id)
    if (!existing) return null

    const now = new Date().toISOString()
    await this.db.execute(
      `UPDATE campaigns SET
        title = ?, description = ?, category = ?, objectives_json = ?,
        target_platforms_json = ?, status = ?, start_date = ?, end_date = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        patch.title ?? existing.title,
        patch.description ?? existing.description,
        patch.category ?? existing.category,
        patch.objectives ? JSON.stringify(patch.objectives) : existing.objectives_json,
        patch.targetPlatforms ? JSON.stringify(patch.targetPlatforms) : existing.target_platforms_json,
        patch.status ?? existing.status,
        patch.startDate !== undefined ? patch.startDate : existing.start_date,
        patch.endDate !== undefined ? patch.endDate : existing.end_date,
        now,
        id,
        workspaceId,
      ],
    )
    return this.getById(workspaceId, id)
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.db.execute(
      'DELETE FROM campaigns WHERE id = ? AND workspace_id = ?',
      [id, workspaceId],
    )
    return res.changes > 0
  }
}

export class MaterialRepository {
  constructor(private readonly db: DbClient) {}

  async list(
    workspaceId: string,
    filters: { campaignId?: string; sourceType?: string; status?: string; search?: string } = {},
  ): Promise<MaterialRecord[]> {
    const clauses = ['workspace_id = ?']
    const params: SqlParam[] = [workspaceId]

    if (filters.campaignId) {
      clauses.push('campaign_id = ?')
      params.push(filters.campaignId)
    }
    if (filters.sourceType) {
      clauses.push('source_type = ?')
      params.push(filters.sourceType)
    }
    if (filters.status) {
      clauses.push('status = ?')
      params.push(filters.status)
    }
    if (filters.search) {
      clauses.push('(LOWER(title) LIKE ? OR LOWER(COALESCE(extracted_text, raw_text, \'\')) LIKE ?)')
      const term = `%${filters.search.toLowerCase()}%`
      params.push(term, term)
    }

    return this.db.query<MaterialRecord>(
      `SELECT * FROM materials WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC`,
      params,
    )
  }

  async getById(workspaceId: string, id: string): Promise<MaterialRecord | null> {
    return this.db.get<MaterialRecord>(
      'SELECT * FROM materials WHERE id = ? AND workspace_id = ?',
      [id, workspaceId],
    )
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    campaignId?: string | null
    sourceType: 'url' | 'text' | 'pdf' | 'youtube' | 'image' | 'video'
    title?: string
    sourceUrl?: string | null
    rawText?: string | null
    metadata?: Record<string, unknown>
    status?: string
  }): Promise<MaterialRecord> {
    const id = createId('mat')
    const now = new Date().toISOString()
    await this.db.execute(
      `INSERT INTO materials (
        id, workspace_id, owner_user_id, campaign_id, source_type,
        title, source_url, raw_text, metadata_json, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.workspaceId,
        input.ownerUserId,
        input.campaignId ?? null,
        input.sourceType,
        input.title ?? '',
        input.sourceUrl ?? null,
        input.rawText ?? null,
        JSON.stringify(input.metadata ?? {}),
        input.status ?? 'pending',
        now,
        now,
      ],
    )
    const created = await this.getById(input.workspaceId, id)
    if (!created) throw new Error('Failed to load created material')
    return created
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    const res = await this.db.execute(
      'DELETE FROM materials WHERE id = ? AND workspace_id = ?',
      [id, workspaceId],
    )
    return res.changes > 0
  }
}

export class MediaAssetRepository {
  constructor(private readonly db: DbClient) {}

  async list(
    workspaceId: string,
    filters: { campaignId?: string; kind?: string; status?: string; search?: string } = {},
  ): Promise<MediaAssetRecord[]> {
    const clauses = ['workspace_id = ?', "status != 'deleted'"]
    const params: SqlParam[] = [workspaceId]

    if (filters.campaignId) {
      clauses.push('campaign_id = ?')
      params.push(filters.campaignId)
    }
    if (filters.kind) {
      clauses.push('kind = ?')
      params.push(filters.kind)
    }
    if (filters.status) {
      clauses.push('status = ?')
      params.push(filters.status)
    }
    if (filters.search) {
      clauses.push('(LOWER(file_name) LIKE ? OR LOWER(alt_text) LIKE ?)')
      const term = `%${filters.search.toLowerCase()}%`
      params.push(term, term)
    }

    return this.db.query<MediaAssetRecord>(
      `SELECT * FROM media_assets WHERE ${clauses.join(' AND ')} ORDER BY sort_order ASC, created_at DESC`,
      params,
    )
  }

  async getById(workspaceId: string, id: string): Promise<MediaAssetRecord | null> {
    return this.db.get<MediaAssetRecord>(
      'SELECT * FROM media_assets WHERE id = ? AND workspace_id = ?',
      [id, workspaceId],
    )
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    campaignId?: string | null
    materialId?: string | null
    parentAssetId?: string | null
    kind: string
    isOriginal?: boolean
    isAiGenerated?: boolean
    fileName: string
    mimeType: string
    byteSize: number
    width?: number | null
    height?: number | null
    durationSeconds?: number | null
    storageProvider: string
    storageKey: string
    sha256: string
    altText?: string
    sortOrder?: number
  }): Promise<MediaAssetRecord> {
    const id = createId('med')
    const now = new Date().toISOString()
    await this.db.execute(
      `INSERT INTO media_assets (
        id, workspace_id, owner_user_id, campaign_id, material_id, parent_asset_id,
        kind, is_original, is_ai_generated, file_name, mime_type, byte_size,
        width, height, duration_seconds, storage_provider, storage_key, sha256,
        alt_text, sort_order, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [
        id,
        input.workspaceId,
        input.ownerUserId,
        input.campaignId ?? null,
        input.materialId ?? null,
        input.parentAssetId ?? null,
        input.kind,
        input.isOriginal === false ? 0 : 1,
        input.isAiGenerated ? 1 : 0,
        input.fileName,
        input.mimeType,
        input.byteSize,
        input.width ?? null,
        input.height ?? null,
        input.durationSeconds ?? null,
        input.storageProvider,
        input.storageKey,
        input.sha256,
        input.altText ?? '',
        input.sortOrder ?? 0,
        now,
        now,
      ],
    )
    const created = await this.getById(input.workspaceId, id)
    if (!created) throw new Error('Failed to load created media asset')
    return created
  }

  async updateMetadata(
    workspaceId: string,
    id: string,
    patch: { altText?: string; campaignId?: string | null; status?: string; sortOrder?: number },
  ): Promise<MediaAssetRecord | null> {
    const existing = await this.getById(workspaceId, id)
    if (!existing) return null

    await this.db.execute(
      `UPDATE media_assets SET
        alt_text = ?, campaign_id = ?, status = ?, sort_order = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        patch.altText ?? existing.alt_text,
        patch.campaignId !== undefined ? patch.campaignId : existing.campaign_id,
        patch.status ?? existing.status,
        patch.sortOrder ?? existing.sort_order,
        new Date().toISOString(),
        id,
        workspaceId,
      ],
    )
    return this.getById(workspaceId, id)
  }

  async reorder(workspaceId: string, orderedIds: string[]): Promise<void> {
    const now = new Date().toISOString()
    for (let index = 0; index < orderedIds.length; index++) {
      await this.db.execute(
        'UPDATE media_assets SET sort_order = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
        [index, now, orderedIds[index], workspaceId],
      )
    }
  }
}
