import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { SESSION_COOKIE_NAME, extractSessionToken } from '../../services/ts/auth/middleware'
import { AuthService } from '../../services/ts/auth/service'
import { getSharedDb } from '../../services/ts/db/client'

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AuthLogoutAPI',
  description: 'Revokes active session and clears session cookie',
  path: '/api/auth/logout',
  method: 'POST',
  emits: [],
  flows: ['auth'],
}

export const handler: ApiRouteHandler = async (req) => {
  const token = extractSessionToken(req)
  if (token) {
    const auth = new AuthService(getSharedDb())
    await auth.logout(token)
  }

  return {
    status: 200,
    headers: {
      'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    },
    body: { ok: true },
  }
}
