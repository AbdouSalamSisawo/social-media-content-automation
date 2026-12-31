import { NextResponse, type NextRequest } from 'next/server'
import { routeRequest } from './lib/routes'
import { SESSION_COOKIE } from './lib/session-cookie'

// The landing page and sign-in page are public; everything else needs a
// session cookie. See lib/routes.ts for the rules.
export function proxy(request: NextRequest) {
  const decision = routeRequest(request.nextUrl.pathname, Boolean(request.cookies.get(SESSION_COOKIE)))
  if (decision.action === 'redirect') return NextResponse.redirect(new URL(decision.to, request.url))
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
}
