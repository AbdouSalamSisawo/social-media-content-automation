import { logger, type Handlers, type StepConfig } from 'motia'
import { updateMedia } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'MediaUpdate',
  description: 'Changes alt text, campaign or archive status of an image',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'PATCH', path: '/api/media/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('PATCH', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await updateMedia(getSharedDb(), auth.session, request.pathParams?.id, request.body)
  } catch (err) {
    return internalError(err, logger)
  }
}
