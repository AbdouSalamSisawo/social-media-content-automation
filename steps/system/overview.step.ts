import { logger, type Handlers, type StepConfig } from 'motia'
import { getIntegrationReadiness } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'DashboardOverview',
  description: 'Workspace overview for the dashboard: counts, recent items and workflow activity',
  flows: ['system'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/dashboard/overview' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    const db = getSharedDb()
    const ws = auth.session.workspaceId

    const counts = await db.get<Record<string, number>>(
      `SELECT
         (SELECT count(*)::int FROM campaigns WHERE workspace_id = $1) AS campaigns,
         (SELECT count(*)::int FROM materials WHERE workspace_id = $1) AS materials,
         (SELECT count(*)::int FROM materials WHERE workspace_id = $1 AND status = 'failed') AS materials_failed,
         (SELECT count(*)::int FROM media_assets WHERE workspace_id = $1 AND status = 'active') AS media_assets,
         (SELECT count(*)::int FROM drafts WHERE workspace_id = $1) AS drafts,
         (SELECT count(*)::int FROM drafts WHERE workspace_id = $1 AND approval_status = 'awaiting_approval') AS awaiting_approval,
         (SELECT count(*)::int FROM scheduled_posts WHERE workspace_id = $1 AND status = 'scheduled') AS scheduled,
         (SELECT count(*)::int FROM scheduled_posts WHERE workspace_id = $1 AND status = 'failed') AS failed_posts,
         (SELECT count(*)::int FROM social_accounts WHERE workspace_id = $1 AND status = 'active') AS connected_accounts`,
      [ws],
    )

    const [recentCampaigns, recentMaterials, upcomingPosts, recentRuns] = await Promise.all([
      db.query(
        `SELECT id, title, category, status, target_platforms, updated_at
         FROM campaigns WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 5`,
        [ws],
      ),
      db.query(
        `SELECT id, campaign_id, source_type, title, status, error_message, created_at
         FROM materials WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 8`,
        [ws],
      ),
      db.query(
        `SELECT p.id, p.scheduled_for, p.status, p.provider, d.platform, left(d.body, 140) AS preview
         FROM scheduled_posts p JOIN drafts d ON d.workspace_id = p.workspace_id AND d.id = p.draft_id
         WHERE p.workspace_id = $1 AND p.status IN ('scheduled', 'publishing')
         ORDER BY p.scheduled_for ASC LIMIT 8`,
        [ws],
      ),
      db.query(
        `SELECT id, flow_name, step_name, resource_type, resource_id, status, progress_pct, message, error_message, created_at
         FROM workflow_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 12`,
        [ws],
      ),
    ])

    return {
      status: 200,
      body: {
        user: auth.session,
        counts,
        recentCampaigns,
        recentMaterials,
        upcomingPosts,
        recentRuns,
        readiness: getIntegrationReadiness(),
      },
    }
  } catch (err) {
    return internalError(err, logger)
  }
}
