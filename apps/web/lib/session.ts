import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { apiRequest, sessionTokenFromCookie } from './api'
import type { SessionUser } from './types'

/** The signed-in user, checked against the API once per request. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  if (!(await sessionTokenFromCookie())) return null
  const res = await apiRequest<{ user: SessionUser }>('/api/auth/session')
  return res.ok ? res.data.user : null
})

export async function requireSession(): Promise<SessionUser> {
  const user = await getSession()
  if (!user) redirect('/login')
  return user
}
