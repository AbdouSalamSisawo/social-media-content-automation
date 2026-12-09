import { logger, type Handlers, type StepConfig } from 'motia'
import { AuthService } from '../../services/ts/auth/service'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, clearedSessionCookie, internalError, sessionToken } from '../../services/ts/http'

export const config = {
  name: 'AuthLogout',
  description: 'Revokes the current session and clears the session cookie',
  flows: ['auth'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/auth/logout' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const token = sessionToken(request.headers)
    if (token) await new AuthService(getSharedDb()).logout(token)
    return { status: 200, headers: { 'Set-Cookie': clearedSessionCookie() }, body: { ok: true } }
  } catch (err) {
    return internalError(err, logger)
  }
}
