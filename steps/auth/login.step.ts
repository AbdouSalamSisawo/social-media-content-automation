import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { z } from 'zod'
import { SESSION_COOKIE_NAME, checkRateLimit } from '../../services/ts/auth/middleware'
import { AuthService } from '../../services/ts/auth/service'
import { getConfig } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'

const LoginBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AuthLoginAPI',
  description: 'Authenticates a user and issues an HttpOnly session cookie',
  path: '/api/auth/login',
  method: 'POST',
  bodySchema: LoginBodySchema,
  emits: [],
  flows: ['auth'],
}

export const handler: ApiRouteHandler<{ email: string; password: string }> = async (req) => {
  const email = (req.body?.email || '').trim().toLowerCase()
  if (!checkRateLimit(`login:${email}`, 15, 60_000)) {
    return { status: 429, body: { error: 'Too many login attempts. Please try again in a minute.' } }
  }

  const parsed = LoginBodySchema.safeParse(req.body)
  if (!parsed.success) {
    return { status: 400, body: { error: 'Valid email and password are required' } }
  }

  try {
    const auth = new AuthService(getSharedDb())
    const ua = req.headers['user-agent']
    const result = await auth.login({
      email: parsed.data.email,
      password: parsed.data.password,
      userAgent: Array.isArray(ua) ? ua[0] : ua ?? null,
    })

    const cfg = getConfig()
    const maxAge = cfg.auth.sessionTtlHours * 3600
    const secureFlag = cfg.isProd ? '; Secure' : ''
    const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(result.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`

    return {
      status: 200,
      headers: { 'Set-Cookie': cookie },
      // The session token travels only in the HttpOnly cookie. Returning it in the
      // body would expose it to page scripts and defeat the HttpOnly protection.
      body: {
        user: result.session,
      },
    }
  } catch (error) {
    return {
      status: 401,
      body: { error: error instanceof Error ? error.message : 'Authentication failed' },
    }
  }
}
