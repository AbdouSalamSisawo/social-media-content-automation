// Where each request goes before any page renders. Kept free of Next.js
// imports so the rules can be unit tested.

/** The signed-in home: the workspace overview. */
export const WORKSPACE_HOME = '/overview'

/** Pages anyone may open without a session. */
const PUBLIC_PATHS = new Set(['/', '/login', '/robots.txt', '/sitemap.xml'])

/** The landing page's share images, which Next.js serves with a hash suffix. */
const SHARE_IMAGE = /^\/(opengraph|twitter)-image(-[a-z0-9]+)?$/

/** Static files for the public pages, such as the landing page's screenshots. */
const PUBLIC_PREFIXES = ['/landing/']

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname) || SHARE_IMAGE.test(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

export type RouteDecision = { action: 'next' } | { action: 'redirect'; to: string }

/**
 * An optimistic check on the session cookie alone. Pages still verify the
 * session with the API before showing any data, so a stale cookie only
 * changes which page loads first.
 */
export function routeRequest(pathname: string, hasSessionCookie: boolean): RouteDecision {
  // A signed-in visitor opening the site lands in their workspace.
  if (pathname === '/' && hasSessionCookie) return { action: 'redirect', to: WORKSPACE_HOME }
  if (isPublicPath(pathname)) return { action: 'next' }
  if (!hasSessionCookie) return { action: 'redirect', to: '/login' }
  return { action: 'next' }
}
