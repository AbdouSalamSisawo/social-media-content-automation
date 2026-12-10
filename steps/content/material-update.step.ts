import { logger, type Handlers, type StepConfig } from 'motia'
import { updateMaterial } from '../../services/ts/content/materials'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'MaterialUpdate',
  description: 'Renames a source or moves it, with its drafts, to another campaign',
  flows: ['content-generation'],
  triggers: [{ type: 'http', method: 'PATCH', path: '/api/materials/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('PATCH', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await updateMaterial(getSharedDb(), auth.session, request.pathParams?.id, request.body)
  } catch (err) {
    return internalError(err, logger)
  }
}
