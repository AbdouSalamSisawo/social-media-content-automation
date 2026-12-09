import { logger, type Handlers, type StepConfig } from 'motia'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'AuthSession',
  description: 'Returns the signed-in user, or 401',
  flows: ['auth'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/auth/session' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return { status: 200, body: { user: auth.session } }
  } catch (err) {
    return internalError(err, logger)
  }
}
