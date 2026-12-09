import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE } from './lib/session-cookie'

// A fast, optimistic check: no session cookie means no access. Pages still
// verify the session with the API before showing any data.
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/login') return NextResponse.next()
  if (!request.cookies.get(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
}
