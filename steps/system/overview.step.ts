import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { requireSession } from '../../services/ts/auth/middleware'
import { getIntegrationReadiness } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'DashboardOverviewAPI',
  description: 'Returns authenticated workspace overview, recent campaigns, uploads, and workflow runs',
  path: '/api/dashboard/overview',
  method: 'GET',
  emits: [],
  flows: ['system'],
}

export const handler: ApiRouteHandler = async (req) => {
  const auth = await requireSession(req)
  if (!auth.ok) return { status: auth.status, body: auth.body }

  const db = getSharedDb()
  const wsId = auth.session.workspaceId

  const [campaignStats, materialStats, mediaStats, draftStats, scheduledStats, accountsCount] =
    await Promise.all([
      db.get<{ total: number }>('SELECT COUNT(*) AS total FROM campaigns WHERE workspace_id = ?', [wsId]),
      db.get<{ total: number; ready: number; failed: number }>(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) AS ready,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM materials WHERE workspace_id = ?`,
        [wsId],
      ),
      db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM media_assets WHERE workspace_id = ? AND status = 'active'",
        [wsId],
      ),
      db.get<{ total: number }>('SELECT COUNT(*) AS total FROM drafts WHERE workspace_id = ?', [wsId]),
      db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM scheduled_posts WHERE workspace_id = ? AND status = 'scheduled'",
        [wsId],
      ),
      db.get<{ total: number }>(
        "SELECT COUNT(*) AS total FROM social_accounts WHERE workspace_id = ? AND status = 'active'",
        [wsId],
      ),
    ])

  const [recentCampaigns, recentMaterials, recentMedia, recentRuns] = await Promise.all([
    db.query(
      'SELECT id, title, category, status, target_platforms_json, updated_at FROM campaigns WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 5',
      [wsId],
    ),
    db.query(
      'SELECT id, campaign_id, source_type, title, source_url, status, error_message, created_at FROM materials WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 8',
      [wsId],
    ),
    db.query(
      "SELECT id, campaign_id, kind, file_name, mime_type, byte_size, is_original, is_ai_generated, created_at FROM media_assets WHERE workspace_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 8",
      [wsId],
    ),
    db.query(
      'SELECT id, trace_id, flow_name, step_name, resource_type, resource_id, status, progress_pct, message, error_message, created_at FROM workflow_runs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 12',
      [wsId],
    ),
  ])

  return {
    status: 200,
    body: {
      user: {
        id: auth.session.userId,
        email: auth.session.email,
        name: auth.session.name,
        role: auth.session.role,
        workspaceId: wsId,
        timezone: auth.session.timezone,
      },
      counts: {
        campaigns: Number(campaignStats?.total ?? 0),
        materials: Number(materialStats?.total ?? 0),
        materialsReady: Number(materialStats?.ready ?? 0),
        materialsFailed: Number(materialStats?.failed ?? 0),
        mediaAssets: Number(mediaStats?.total ?? 0),
        drafts: Number(draftStats?.total ?? 0),
        scheduledPosts: Number(scheduledStats?.total ?? 0),
        connectedAccounts: Number(accountsCount?.total ?? 0),
      },
      recentCampaigns,
      recentMaterials,
      recentMedia,
      recentRuns,
      readiness: getIntegrationReadiness(),
    },
  }
}
