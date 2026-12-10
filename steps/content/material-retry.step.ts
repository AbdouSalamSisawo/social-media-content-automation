import { enqueue, logger, type Handlers, type StepConfig } from 'motia'
import { TOPICS } from '../../services/ts/contracts'
import { retryMaterial } from '../../services/ts/content/materials'
import { getSharedDb } from '../../services/ts/db/client'
import { RateLimiter, checkCsrf, internalError, requireSession } from '../../services/ts/http'

// A retry can spend AI and Firecrawl credits, like a new generation.
const perUser = new RateLimiter(20, 60 * 60_000)

export const config = {
  name: 'MaterialRetry',
  description: 'Queues a failed import again, or the drafts of a ready source that failed or never arrived',
  flows: ['content-generation'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/materials/:id/retry' }],
  enqueues: [TOPICS.materialIngest, TOPICS.generate.linkedin, TOPICS.generate.x],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }, ctx) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    if (!perUser.hit(auth.session.userId)) {
      return { status: 429, body: { error: 'Too many retries. Please wait and try again.' } }
    }
    return await retryMaterial(getSharedDb(), auth.session, request.pathParams?.id, {
      enqueue: (event) => enqueue(event),
      traceId: ctx.traceId,
    })
  } catch (err) {
    return internalError(err, logger)
  }
}
