import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { z } from 'zod'
import { checkRateLimit } from '../../services/ts/auth/middleware'
import { AuthService } from '../../services/ts/auth/service'
import { getSharedDb } from '../../services/ts/db/client'

const ResetRequestSchema = z.object({
  email: z.string().email(),
})

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AuthPasswordResetRequestAPI',
  description: 'Generates a single-use password reset token',
  path: '/api/auth/password-reset/request',
  method: 'POST',
  bodySchema: ResetRequestSchema,
  emits: [],
  flows: ['auth'],
}

export const handler: ApiRouteHandler<{ email: string }> = async (req, { logger }) => {
  const parsed = ResetRequestSchema.safeParse(req.body)
  if (!parsed.success) {
    return { status: 400, body: { error: 'Valid email is required' } }
  }

  if (!checkRateLimit(`reset:${parsed.data.email}`, 5, 300_000)) {
    return { status: 429, body: { error: 'Too many password reset requests' } }
  }

  const auth = new AuthService(getSharedDb())
  const reset = await auth.createPasswordReset(parsed.data.email)
  if (reset) {
    // Log only non-secret confirmation; in production dispatch via configured email provider
    logger.info('Password reset token issued', { expiresAt: reset.expiresAt })
  }

  return {
    status: 200,
    body: {
      message: 'If that account exists, a password reset token has been generated.',
      ...(process.env.NODE_ENV === 'test' && reset ? { resetToken: reset.token } : {}),
    },
  }
}
