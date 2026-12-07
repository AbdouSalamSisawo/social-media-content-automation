import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { z } from 'zod'
import { AuthService } from '../../services/ts/auth/service'
import { getSharedDb } from '../../services/ts/db/client'

const ResetConfirmSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8),
})

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'AuthPasswordResetConfirmAPI',
  description: 'Confirms password reset using a single-use token',
  path: '/api/auth/password-reset/confirm',
  method: 'POST',
  bodySchema: ResetConfirmSchema,
  emits: [],
  flows: ['auth'],
}

export const handler: ApiRouteHandler<{ token: string; newPassword: string }> = async (req) => {
  const parsed = ResetConfirmSchema.safeParse(req.body)
  if (!parsed.success) {
    return { status: 400, body: { error: 'Valid reset token and password (8+ chars) are required' } }
  }

  const auth = new AuthService(getSharedDb())
  const ok = await auth.redeemPasswordReset(parsed.data.token, parsed.data.newPassword)
  if (!ok) {
    return { status: 400, body: { error: 'Invalid or expired reset token' } }
  }

  return {
    status: 200,
    body: { message: 'Password updated successfully. Please sign in again.' },
  }
}
