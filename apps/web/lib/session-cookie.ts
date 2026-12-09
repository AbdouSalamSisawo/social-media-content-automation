// The session cookie that carries the API token between the browser and this
// server. The browser stores it but its JavaScript cannot read it (HttpOnly).
// In production the __Host- prefix pins it to this exact origin over HTTPS.

export const isProduction = process.env.NODE_ENV === 'production'

export const SESSION_COOKIE = isProduction ? '__Host-smca_session' : 'smca_session'

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax' as const,
    path: '/',
    expires,
  }
}
