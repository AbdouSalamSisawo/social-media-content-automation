import { logger, type Handlers, type StepConfig } from 'motia'
import { z } from 'zod'
import { AuthError, AuthService } from '../../services/ts/auth/service'
import { getConfig } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'
import { RateLimiter, checkCsrf, header, internalError, sessionCookie } from '../../services/ts/http'

const bodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(1024),
})

// Per-email and global limits: slow down guessing without locking the owner out for long.
const perEmail = new RateLimiter(10, 15 * 60_000)
const global = new RateLimiter(100, 60_000)

export const config = {
  name: 'AuthLogin',
  description: 'Signs in with email and password and sets an HttpOnly session cookie',
  flows: ['auth'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/auth/login', bodySchema }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf

  const parsed = bodySchema.safeParse(request.body)
  if (!parsed.success) return { status: 400, body: { error: 'A valid email and password are required' } }

  const email = parsed.data.email.toLowerCase()
  if (!global.hit('login') || !perEmail.hit(email)) {
    return { status: 429, body: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' } }
  }

  try {
    const { token, session } = await new AuthService(getSharedDb()).login({
      email,
      password: parsed.data.password,
      userAgent: header(request.headers, 'user-agent') ?? null,
    })
    return {
      status: 200,
      headers: { 'Set-Cookie': sessionCookie(token, getConfig().auth.sessionTtlHours * 3600) },
      body: { user: session },
    }
  } catch (err) {
    if (err instanceof AuthError) return { status: 401, body: { error: err.message } }
    return internalError(err, logger)
  }
}
