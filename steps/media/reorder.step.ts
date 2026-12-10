import { logger, type Handlers, type StepConfig } from 'motia'
import { reorderMedia } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'MediaReorder',
  description: 'Sets the order of images in the library',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/media/reorder' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await reorderMedia(getSharedDb(), auth.session, request.body)
  } catch (err) {
    return internalError(err, logger)
  }
}
