import { logger, type Handlers, type StepConfig } from 'motia'
import { deleteMedia } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'
import { tryGetStorage } from '../../services/ts/storage/provider'

export const config = {
  name: 'MediaDelete',
  description: 'Deletes an image that no draft uses, removing the stored file',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'DELETE', path: '/api/media/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('DELETE', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await deleteMedia(getSharedDb(), auth.session, request.pathParams?.id, {
      storage: tryGetStorage((message) => logger.warn('Media storage is not available', { error: message })),
    })
  } catch (err) {
    return internalError(err, logger)
  }
}
