// Copies an approved draft, with its images, to Typefully as an unscheduled draft.
//
// Typefully only ever holds approved text: the sync runs when a draft is
// approved, and a draft approved again after an edit updates the Typefully
// draft made the first time instead of creating a second one. This never
// schedules or publishes.
//
// The sync claims the draft row first, so a message delivered twice cannot
// create two Typefully drafts, and it only proceeds while the draft is still
// approved at the revision named in the message.

import type { Db } from '../db/client'
import { recordWorkflowRun } from '../db/repositories'
import { TypefullyError, type TypefullyClient } from '../integrations/typefully'
import type { MediaStorageProvider } from '../storage/provider'
import type { DraftApproved } from '../contracts'
import { FLOW_NAME } from './ingest'

export type SyncOutcome = 'synced' | 'failed' | 'skipped' | 'not_configured'

/** A claim older than this is treated as abandoned (the worker stopped mid-sync). */
const STALE_CLAIM_MINUTES = 15

/** Typefully media already uploaded for an image, so a re-sync does not upload it again. */
interface UploadedMedia {
  mediaId: string
  altText: string
}

interface TypefullyRef {
  status?: string
  draft_id?: number
  private_url?: string | null
  media?: Record<string, UploadedMedia>
}

interface ClaimedDraft {
  platform: 'linkedin' | 'x'
  title: string
  body: string
  thread: Array<{ text?: unknown }>
  media_asset_ids: string[]
  /** The Typefully reference as it was before this claim. */
  previous: TypefullyRef | null
}

interface AssetRow {
  id: string
  mime_type: string
  alt_text: string
  storage_key: string
}

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export interface SyncDeps {
  client: TypefullyClient | null
  /** Needed only for drafts with images. */
  storage?: MediaStorageProvider
}

export async function syncApprovedDraft(db: Db, job: DraftApproved, deps: SyncDeps, traceId: string): Promise<SyncOutcome> {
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

  const { client } = deps
  if (!client) {
    await run('completed', 'Typefully is not configured; the approved draft stays in the studio')
    return 'not_configured'
  }

  // Claim the draft: still approved at this revision, a Typefully platform,
  // not already synced at this revision, and not being synced right now.
  const draft = await db.get<ClaimedDraft>(
    `WITH current AS (
       SELECT provider_refs -> 'typefully' AS previous FROM drafts
        WHERE workspace_id = $1 AND id = $2 FOR UPDATE
     )
     UPDATE drafts
        SET provider_refs = provider_refs || jsonb_build_object('typefully',
              coalesce(provider_refs -> 'typefully', '{}'::jsonb) - 'error' - 'code' - 'safe_to_retry' - 'failed_at'
                || jsonb_build_object('status', 'syncing', 'started_at', now(), 'revision', $3::int)),
            updated_at = now()
       FROM current
      WHERE workspace_id = $1 AND id = $2
        AND approval_status = 'approved' AND revision = $3
        AND generation_status = 'generated'
        AND platform IN ('linkedin', 'x')
        AND NOT (coalesce(current.previous ->> 'status', '') = 'synced' AND current.previous ->> 'revision' = $3::text)
        AND NOT (coalesce(current.previous ->> 'status', '') = 'syncing'
                 AND (current.previous ->> 'started_at')::timestamptz > now() - make_interval(mins => ${STALE_CLAIM_MINUTES}))
      RETURNING platform, title, body, thread, media_asset_ids, current.previous`,
    [job.workspaceId, job.draftId, job.revision],
  )
  if (!draft) return 'skipped'

  const previous = draft.previous ?? {}
  const uploaded: Record<string, UploadedMedia> = { ...(previous.media ?? {}) }
  const setRef = (ref: Record<string, unknown>) =>
    db.execute(
      `UPDATE drafts SET provider_refs = provider_refs || jsonb_build_object('typefully', $3::jsonb), updated_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [job.workspaceId, job.draftId, JSON.stringify(ref)],
    )
  // Kept on failure too, so the next approval updates the same Typefully draft
  // and reuses images that were already uploaded.
  const kept = () => ({
    ...(previous.draft_id ? { draft_id: previous.draft_id, private_url: previous.private_url ?? null } : {}),
    media: uploaded,
    revision: job.revision,
  })

  let creating = false
  try {
    const mediaIds = await uploadImages(db, job, draft.media_asset_ids, deps, uploaded)
    const posts =
      draft.platform === 'x'
        ? draft.thread.map((post) => (typeof post.text === 'string' ? post.text : '')).filter(Boolean)
        : [draft.body]
    const input = { platform: draft.platform, posts: posts.length ? posts : [draft.body], title: draft.title || undefined, mediaIds }

    let created = null
    if (previous.draft_id) {
      try {
        created = await client.updateDraft(previous.draft_id, input)
      } catch (err) {
        // Deleted in Typefully since: make a new one.
        if (!(err instanceof TypefullyError && err.status === 404)) throw err
      }
    }
    if (!created) {
      creating = true
      created = await client.createDraft(input)
    }
    await setRef({
      status: 'synced',
      draft_id: created.id,
      private_url: created.privateUrl ?? previous.private_url ?? null,
      media: uploaded,
      revision: job.revision,
      synced_at: new Date().toISOString(),
    })
    await run('completed', previous.draft_id && !creating ? 'Updated the Typefully draft' : 'Saved as an unscheduled Typefully draft')
    return 'synced'
  } catch (err) {
    const message = err instanceof TypefullyError || err instanceof SyncError ? err.message : 'Unexpected error while contacting Typefully'
    await setRef({
      ...kept(),
      status: 'failed',
      error: message,
      code: err instanceof TypefullyError || err instanceof SyncError ? err.code : null,
      // When false, Typefully may have saved a new draft: check there before retrying.
      safe_to_retry: err instanceof SyncError ? true : err instanceof TypefullyError ? err.safeToRetry || !creating : false,
      failed_at: new Date().toISOString(),
    })
    await run('failed', 'Typefully sync failed', message)
    if (!(err instanceof TypefullyError || err instanceof SyncError)) throw err
    return 'failed'
  }
}

class SyncError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message)
    this.name = 'SyncError'
  }
}

/** Uploads the draft's images that Typefully does not have yet, and returns their media ids in order. */
async function uploadImages(
  db: Db,
  job: DraftApproved,
  assetIds: string[],
  deps: SyncDeps,
  uploaded: Record<string, UploadedMedia>,
): Promise<string[]> {
  if (!assetIds.length) return []
  const rows = await db.query<AssetRow>(
    `SELECT id, mime_type, alt_text, storage_key FROM media_assets
      WHERE workspace_id = $1 AND id = ANY($2::text[]) AND kind = 'image' AND status <> 'deleted'`,
    [job.workspaceId, assetIds],
  )
  const byId = new Map(rows.map((r) => [r.id, r]))
  const ids: string[] = []
  for (const assetId of assetIds) {
    const asset = byId.get(assetId)
    if (!asset) throw new SyncError('An image on this draft is no longer in the media library', 'media_missing')
    const known = uploaded[assetId]
    if (known) {
      if (known.altText !== asset.alt_text) {
        await deps.client!.updateMediaAltText(known.mediaId, asset.alt_text)
        uploaded[assetId] = { ...known, altText: asset.alt_text }
      }
      ids.push(known.mediaId)
      continue
    }
    if (!deps.storage) throw new SyncError('Media storage is not configured, so the images cannot be sent', 'storage_unavailable')
    const ext = EXTENSIONS[asset.mime_type]
    if (!ext) throw new SyncError('An image on this draft is not a type Typefully accepts', 'unsupported_media')
    const data = await deps.storage.getObject(asset.storage_key)
    const mediaId = await deps.client!.uploadMedia({ fileName: `${asset.id}.${ext}`, altText: asset.alt_text, data })
    uploaded[assetId] = { mediaId, altText: asset.alt_text }
    ids.push(mediaId)
  }
  return ids
}
