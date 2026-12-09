import { logger, type Handlers, type StepConfig } from 'motia'
import { getMaterialProgress } from '../../services/ts/content/status'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'MaterialStatus',
  description: 'Progress of a material through the content-generation flow, with its drafts',
  flows: ['content-generation'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/materials/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    const id = String(request.pathParams?.id ?? '')
    if (!id || id.length > 64) return { status: 404, body: { error: 'Material not found' } }
    const progress = await getMaterialProgress(getSharedDb(), auth.session.workspaceId, id)
    if (!progress) return { status: 404, body: { error: 'Material not found' } }
    return { status: 200, body: progress }
  } catch (err) {
    return internalError(err, logger)
  }
}
