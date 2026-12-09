import crypto from 'node:crypto'
import type { Queryable, SqlParam } from './client'

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

// JSONB parameters must be sent as JSON text; node-postgres would otherwise
// turn a JS array into a PostgreSQL array literal.
const json = (value: unknown): string => JSON.stringify(value)

export type CampaignStatus = 'draft' | 'active' | 'completed' | 'archived'
export type MaterialSourceType = 'url' | 'text' | 'pdf' | 'youtube' | 'image' | 'video'
export type MaterialStatus = 'pending' | 'processing' | 'ready' | 'failed'

export interface CampaignRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  title: string
  description: string
  category: string
  objectives: string[]
  target_platforms: string[]
  status: CampaignStatus
  start_date: string | null
  end_date: string | null
  created_at: Date
  updated_at: Date
}

export interface MaterialRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  campaign_id: string | null
  source_type: MaterialSourceType
  title: string
  source_url: string | null
  raw_text: string | null
  extracted_text: string | null
  summary: string | null
  metadata: Record<string, unknown>
  status: MaterialStatus
  error_message: string | null
  created_at: Date
  updated_at: Date
}

export interface MediaAssetRecord {
  id: string
  workspace_id: string
  owner_user_id: string
  campaign_id: string | null
  material_id: string | null
  parent_asset_id: string | null
  kind: 'image' | 'video' | 'audio' | 'document' | 'other'
  is_original: boolean
  is_ai_generated: boolean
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
  vision_context: Record<string, unknown>
  sort_order: number
  status: 'active' | 'archived' | 'deleted'
  created_at: Date
  updated_at: Date
}

export interface AuditEntry {
  workspaceId?: string | null
  userId?: string | null
  action: string
  resourceType: string
  resourceId?: string | null
  details?: Record<string, unknown>
  ipAddress?: string | null
}

export async function writeAuditLog(db: Queryable, entry: AuditEntry): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, workspace_id, user_id, action, resource_type, resource_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      createId('aud'),
      entry.workspaceId ?? null,
      entry.userId ?? null,
      entry.action,
      entry.resourceType,
      entry.resourceId ?? null,
      json(entry.details ?? {}),
      entry.ipAddress ?? null,
    ],
  )
}

export async function recordWorkflowRun(
  db: Queryable,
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
  const finished = entry.status === 'completed' || entry.status === 'failed'
  await db.execute(
    `INSERT INTO workflow_runs (
       id, workspace_id, trace_id, flow_name, step_name, resource_type, resource_id,
       status, progress_pct, message, error_message, completed_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ${finished ? 'now()' : 'NULL'})`,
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
    ],
  )
  return id
}

/** Builds "col = $n" clauses for a partial update, skipping undefined fields. */
function buildPatch(
  fields: Record<string, SqlParam | undefined>,
  startIndex: number,
): { sets: string[]; params: SqlParam[] } {
  const sets: string[] = []
  const params: SqlParam[] = []
  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue
    params.push(value)
    sets.push(`${column} = $${startIndex + params.length - 1}`)
  }
  return { sets, params }
}

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export class CampaignRepository {
  constructor(private readonly db: Queryable) {}

  async list(
    workspaceId: string,
    filters: { status?: CampaignStatus; category?: string; search?: string } = {},
  ): Promise<CampaignRecord[]> {
    const clauses = ['workspace_id = $1']
    const params: SqlParam[] = [workspaceId]
    if (filters.status) {
      params.push(filters.status)
      clauses.push(`status = $${params.length}`)
    }
    if (filters.category) {
      params.push(filters.category)
      clauses.push(`category = $${params.length}`)
    }
    if (filters.search) {
      params.push(`%${escapeLike(filters.search)}%`)
      clauses.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`)
    }
    return this.db.query<CampaignRecord>(
      `SELECT * FROM campaigns WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`,
      params,
    )
  }

  getById(workspaceId: string, id: string): Promise<CampaignRecord | null> {
    return this.db.get<CampaignRecord>('SELECT * FROM campaigns WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      id,
    ])
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    title: string
    description?: string
    category?: string
    objectives?: string[]
    targetPlatforms?: string[]
    status?: CampaignStatus
    startDate?: string | null
    endDate?: string | null
  }): Promise<CampaignRecord> {
    const row = await this.db.get<CampaignRecord>(
      `INSERT INTO campaigns (
         id, workspace_id, owner_user_id, title, description, category,
         objectives, target_platforms, status, start_date, end_date
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        createId('cmp'),
        input.workspaceId,
        input.ownerUserId,
        input.title,
        input.description ?? '',
        input.category ?? 'general',
        json(input.objectives ?? []),
        json(input.targetPlatforms ?? []),
        input.status ?? 'draft',
        input.startDate ?? null,
        input.endDate ?? null,
      ],
    )
    if (!row) throw new Error('Failed to create campaign')
    return row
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
      status?: CampaignStatus
      startDate?: string | null
      endDate?: string | null
    },
  ): Promise<CampaignRecord | null> {
    const { sets, params } = buildPatch(
      {
        title: patch.title,
        description: patch.description,
        category: patch.category,
        objectives: patch.objectives && json(patch.objectives),
        target_platforms: patch.targetPlatforms && json(patch.targetPlatforms),
        status: patch.status,
        start_date: patch.startDate,
        end_date: patch.endDate,
      },
      3,
    )
    if (!sets.length) return this.getById(workspaceId, id)
    return this.db.get<CampaignRecord>(
      `UPDATE campaigns SET ${sets.join(', ')}, updated_at = now()
       WHERE workspace_id = $1 AND id = $2 RETURNING *`,
      [workspaceId, id, ...params],
    )
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    return (await this.db.execute('DELETE FROM campaigns WHERE workspace_id = $1 AND id = $2', [workspaceId, id])) > 0
  }
}

export class MaterialRepository {
  constructor(private readonly db: Queryable) {}

  async list(
    workspaceId: string,
    filters: { campaignId?: string; sourceType?: MaterialSourceType; status?: MaterialStatus; search?: string } = {},
  ): Promise<MaterialRecord[]> {
    const clauses = ['workspace_id = $1']
    const params: SqlParam[] = [workspaceId]
    if (filters.campaignId) {
      params.push(filters.campaignId)
      clauses.push(`campaign_id = $${params.length}`)
    }
    if (filters.sourceType) {
      params.push(filters.sourceType)
      clauses.push(`source_type = $${params.length}`)
    }
    if (filters.status) {
      params.push(filters.status)
      clauses.push(`status = $${params.length}`)
    }
    if (filters.search) {
      params.push(`%${escapeLike(filters.search)}%`)
      clauses.push(`(title ILIKE $${params.length} OR coalesce(extracted_text, raw_text, '') ILIKE $${params.length})`)
    }
    return this.db.query<MaterialRecord>(
      `SELECT * FROM materials WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC`,
      params,
    )
  }

  getById(workspaceId: string, id: string): Promise<MaterialRecord | null> {
    return this.db.get<MaterialRecord>('SELECT * FROM materials WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      id,
    ])
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    campaignId?: string | null
    sourceType: MaterialSourceType
    title?: string
    sourceUrl?: string | null
    rawText?: string | null
    metadata?: Record<string, unknown>
  }): Promise<MaterialRecord> {
    const row = await this.db.get<MaterialRecord>(
      `INSERT INTO materials (
         id, workspace_id, owner_user_id, campaign_id, source_type, title, source_url, raw_text, metadata
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        createId('mat'),
        input.workspaceId,
        input.ownerUserId,
        input.campaignId ?? null,
        input.sourceType,
        input.title ?? '',
        input.sourceUrl ?? null,
        input.rawText ?? null,
        json(input.metadata ?? {}),
      ],
    )
    if (!row) throw new Error('Failed to create material')
    return row
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    return (await this.db.execute('DELETE FROM materials WHERE workspace_id = $1 AND id = $2', [workspaceId, id])) > 0
  }
}

export class MediaAssetRepository {
  constructor(private readonly db: Queryable) {}

  async list(
    workspaceId: string,
    filters: { campaignId?: string; kind?: MediaAssetRecord['kind']; search?: string } = {},
  ): Promise<MediaAssetRecord[]> {
    const clauses = ['workspace_id = $1', "status <> 'deleted'"]
    const params: SqlParam[] = [workspaceId]
    if (filters.campaignId) {
      params.push(filters.campaignId)
      clauses.push(`campaign_id = $${params.length}`)
    }
    if (filters.kind) {
      params.push(filters.kind)
      clauses.push(`kind = $${params.length}`)
    }
    if (filters.search) {
      params.push(`%${escapeLike(filters.search)}%`)
      clauses.push(`(file_name ILIKE $${params.length} OR alt_text ILIKE $${params.length})`)
    }
    return this.db.query<MediaAssetRecord>(
      `SELECT * FROM media_assets WHERE ${clauses.join(' AND ')} ORDER BY sort_order ASC, created_at DESC`,
      params,
    )
  }

  getById(workspaceId: string, id: string): Promise<MediaAssetRecord | null> {
    return this.db.get<MediaAssetRecord>('SELECT * FROM media_assets WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      id,
    ])
  }

  async create(input: {
    workspaceId: string
    ownerUserId: string
    campaignId?: string | null
    materialId?: string | null
    parentAssetId?: string | null
    kind: MediaAssetRecord['kind']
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
    const row = await this.db.get<MediaAssetRecord>(
      `INSERT INTO media_assets (
         id, workspace_id, owner_user_id, campaign_id, material_id, parent_asset_id,
         kind, is_original, is_ai_generated, file_name, mime_type, byte_size,
         width, height, duration_seconds, storage_provider, storage_key, sha256, alt_text, sort_order
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       RETURNING *`,
      [
        createId('med'),
        input.workspaceId,
        input.ownerUserId,
        input.campaignId ?? null,
        input.materialId ?? null,
        input.parentAssetId ?? null,
        input.kind,
        input.isOriginal ?? !input.isAiGenerated,
        input.isAiGenerated ?? false,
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
      ],
    )
    if (!row) throw new Error('Failed to create media asset')
    return row
  }

  async updateMetadata(
    workspaceId: string,
    id: string,
    patch: { altText?: string; campaignId?: string | null; status?: MediaAssetRecord['status']; sortOrder?: number },
  ): Promise<MediaAssetRecord | null> {
    const { sets, params } = buildPatch(
      { alt_text: patch.altText, campaign_id: patch.campaignId, status: patch.status, sort_order: patch.sortOrder },
      3,
    )
    if (!sets.length) return this.getById(workspaceId, id)
    return this.db.get<MediaAssetRecord>(
      `UPDATE media_assets SET ${sets.join(', ')}, updated_at = now()
       WHERE workspace_id = $1 AND id = $2 RETURNING *`,
      [workspaceId, id, ...params],
    )
  }

  /** Sets sort_order to each id's position in orderedIds, atomically. */
  async reorder(workspaceId: string, orderedIds: string[]): Promise<void> {
    await this.db.execute(
      `UPDATE media_assets m SET sort_order = o.ord - 1, updated_at = now()
       FROM unnest($2::text[]) WITH ORDINALITY AS o(id, ord)
       WHERE m.workspace_id = $1 AND m.id = o.id`,
      [workspaceId, orderedIds],
    )
  }
}
