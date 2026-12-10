import { enqueue, logger, type Handlers, type StepConfig } from 'motia'
import { getConfig } from '../../services/ts/config'
import { TOPICS } from '../../services/ts/contracts'
import { startGeneration } from '../../services/ts/content/ingest'
import { getSharedDb } from '../../services/ts/db/client'
import { RateLimiter, checkCsrf, internalError, requireSession } from '../../services/ts/http'
import { getStorage, type MediaStorageProvider } from '../../services/ts/storage/provider'

// Each request can spend AI credits, so limit both users and workspaces.
const perUser = new RateLimiter(20, 60 * 60_000)
const perWorkspace = new RateLimiter(60, 60 * 60_000)

export const config = {
  name: 'ContentGenerate',
  description: 'Starts draft generation from a URL, pasted text, an uploaded PDF or a YouTube video. Drafts wait for approval; nothing is published.',
  flows: ['content-generation'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/content/generate' }],
  enqueues: [TOPICS.materialIngest, TOPICS.generate.linkedin, TOPICS.generate.x],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }, ctx) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    const { userId, workspaceId } = auth.session
    if (!perUser.hit(userId) || !perWorkspace.hit(workspaceId)) {
      return { status: 429, body: { error: 'Too many generation requests. Please wait and try again.' } }
    }
    return await startGeneration(getSharedDb(), auth.session, request.body, {
      enqueue: (event) => enqueue(event),
      firecrawlConfigured: Boolean(getConfig().integrations.firecrawlApiKey),
      traceId: ctx.traceId,
      storage: storageOrUndefined(),
    })
  } catch (err) {
    return internalError(err, logger)
  }
}

/** Misconfigured object storage disables uploads only, not text and link sources. */
function storageOrUndefined(): MediaStorageProvider | undefined {
  try {
    return getStorage()
  } catch (err) {
    logger.warn('Media storage is not available', { error: err instanceof Error ? err.message : String(err) })
    return undefined
  }
}
