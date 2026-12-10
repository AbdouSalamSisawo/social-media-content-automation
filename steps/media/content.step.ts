import { logger, type Handlers, type StepConfig } from 'motia'
import { getMediaContent } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'
import { tryGetStorage } from '../../services/ts/storage/provider'

export const config = {
  name: 'MediaContent',
  description: 'Where the studio server can read an image: a signed URL, or the bytes for local storage',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/media/:id/content' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await getMediaContent(getSharedDb(), auth.session, request.pathParams?.id, {
      storage: tryGetStorage((message) => logger.warn('Media storage is not available', { error: message })),
    })
  } catch (err) {
    return internalError(err, logger)
  }
}
