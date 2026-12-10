import { logger, type Handlers, type StepConfig } from 'motia'
import { uploadImage } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'
import { tryGetStorage } from '../../services/ts/storage/provider'

export const config = {
  name: 'MediaUpload',
  description: 'Uploads an image. Its type and size are read from the bytes; the same image uploaded twice is one asset.',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/media' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await uploadImage(getSharedDb(), auth.session, request.body, {
      storage: tryGetStorage((message) => logger.warn('Media storage is not available', { error: message })),
    })
  } catch (err) {
    return internalError(err, logger)
  }
}
