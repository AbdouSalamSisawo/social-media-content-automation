// Progress of one material through the content-generation flow.

import type { Queryable } from '../db/client'

export async function getMaterialProgress(db: Queryable, workspaceId: string, materialId: string) {
  const material = await db.get(
    `SELECT id, campaign_id, source_type, title, source_url, status, error_message,
            length(coalesce(extracted_text, '')) AS text_length,
            metadata -> 'requestedPlatforms' AS requested_platforms,
            metadata -> 'file' -> 'fileName' AS file_name,
            (metadata -> 'pdf' ->> 'pageCount')::int AS page_count,
            (metadata ->> 'truncated')::boolean AS truncated,
            created_at, updated_at
       FROM materials WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, materialId],
  )
  if (!material) return null

  const [drafts, runs] = await Promise.all([
    db.query(
      `SELECT id, platform, title, body, thread, approval_status, generation_status, generation_error,
              warnings, provider, model,
              provider_refs -> 'typefully' AS typefully,
              created_at, updated_at
         FROM drafts WHERE workspace_id = $1 AND material_id = $2
        ORDER BY platform`,
      [workspaceId, materialId],
    ),
    db.query(
      `SELECT step_name, resource_type, resource_id, status, progress_pct, message, error_message, created_at
         FROM workflow_runs
        WHERE workspace_id = $1
          AND ((resource_type = 'material' AND resource_id = $2)
            OR (resource_type = 'draft' AND resource_id IN
                 (SELECT id FROM drafts WHERE workspace_id = $1 AND material_id = $2)))
        ORDER BY created_at ASC
        LIMIT 100`,
      [workspaceId, materialId],
    ),
  ])

  return { material, drafts, runs }
}
