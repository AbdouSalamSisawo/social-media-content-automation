// Copies a generated draft to Typefully as an unscheduled draft.
//
// This never schedules or publishes: Typefully receives a draft the user can
// review there too. The sync claims the draft row first, so a message
// delivered twice cannot create two Typefully drafts.

import type { Db } from '../db/client'
import { recordWorkflowRun } from '../db/repositories'
import { TypefullyError, type TypefullyClient } from '../integrations/typefully'
import type { DraftGenerated } from '../contracts'
import { FLOW_NAME } from './ingest'

export type SyncOutcome = 'synced' | 'failed' | 'skipped' | 'not_configured'

interface ClaimedDraft {
  platform: 'linkedin' | 'x'
  title: string
  body: string
  thread: Array<{ text?: unknown }>
}

export async function syncDraftToTypefully(
  db: Db,
  job: DraftGenerated,
  client: TypefullyClient | null,
  traceId: string,
): Promise<SyncOutcome> {
  const run = (status: 'completed' | 'failed', message: string, errorMessage?: string) =>
    recordWorkflowRun(db, {
      workspaceId: job.workspaceId,
      traceId,
      flowName: FLOW_NAME,
      stepName: 'TypefullyDraftSync',
      resourceType: 'draft',
      resourceId: job.draftId,
      status,
      progressPct: 100,
      message,
      errorMessage: errorMessage ?? null,
    })

  if (!client) {
    await run('completed', 'Typefully is not configured; the draft stays in the studio')
    return 'not_configured'
  }

  const draft = await db.get<ClaimedDraft>(
    `UPDATE drafts
        SET provider_refs = provider_refs || jsonb_build_object(
              'typefully', jsonb_build_object('status', 'syncing', 'started_at', now())),
            updated_at = now()
      WHERE workspace_id = $1 AND id = $2
        AND generation_status = 'generated'
        AND platform IN ('linkedin', 'x')
        AND NOT (provider_refs ? 'typefully')
      RETURNING platform, title, body, thread`,
    [job.workspaceId, job.draftId],
  )
  // Already synced, in progress, not generated, or not a Typefully platform.
  if (!draft) return 'skipped'

  const posts =
    draft.platform === 'x'
      ? draft.thread.map((post) => (typeof post.text === 'string' ? post.text : '')).filter(Boolean)
      : [draft.body]

  const setRef = (ref: Record<string, unknown>) =>
    db.execute(
      `UPDATE drafts SET provider_refs = provider_refs || jsonb_build_object('typefully', $3::jsonb), updated_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [job.workspaceId, job.draftId, JSON.stringify(ref)],
    )

  try {
    const created = await client.createDraft({
      platform: draft.platform,
      posts: posts.length ? posts : [draft.body],
      title: draft.title || undefined,
    })
    await setRef({ status: 'synced', draft_id: created.id, private_url: created.privateUrl, synced_at: new Date().toISOString() })
    await run('completed', 'Saved as an unscheduled Typefully draft')
    return 'synced'
  } catch (err) {
    const message = err instanceof TypefullyError ? err.message : 'Unexpected error while contacting Typefully'
    await setRef({
      status: 'failed',
      error: message,
      code: err instanceof TypefullyError ? err.code : null,
      // When false, Typefully may have saved the draft: check there before retrying.
      safe_to_retry: err instanceof TypefullyError ? err.safeToRetry : false,
      failed_at: new Date().toISOString(),
    })
    await run('failed', 'Typefully sync failed', message)
    if (!(err instanceof TypefullyError)) throw err
    return 'failed'
  }
}
