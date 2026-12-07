import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { requireSession } from '../../services/ts/auth/middleware'

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AuthSessionAPI',
  description: 'Returns the currently authenticated user session',
  path: '/api/auth/session',
  method: 'GET',
  emits: [],
  flows: ['auth'],
}

export const handler: ApiRouteHandler = async (req) => {
  const auth = await requireSession(req)
  if (!auth.ok) {
    return { status: auth.status, body: auth.body }
  }
  return {
    status: 200,
    body: { user: auth.session },
  }
}
