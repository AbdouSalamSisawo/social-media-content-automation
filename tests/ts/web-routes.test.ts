import { describe, expect, it } from 'vitest'
import { WORKSPACE_HOME, isPublicPath, routeRequest } from '../../apps/web/lib/routes'

describe('studio routing', () => {
  it('shows the landing page to visitors without a session', () => {
    expect(routeRequest('/', false)).toEqual({ action: 'next' })
  })

  it('sends signed-in visitors from the landing page to their workspace', () => {
    expect(routeRequest('/', true)).toEqual({ action: 'redirect', to: WORKSPACE_HOME })
    expect(WORKSPACE_HOME).toBe('/overview')
  })

  it('keeps the sign-in page and SEO files public', () => {
    for (const path of ['/login', '/robots.txt', '/sitemap.xml', '/opengraph-image', '/opengraph-image-pwu6ef', '/landing/hero.webp']) {
      expect(routeRequest(path, false)).toEqual({ action: 'next' })
    }
  })

  it('asks for a session everywhere in the workspace', () => {
    for (const path of ['/overview', '/create', '/campaigns', '/materials/mat_1', '/media', '/media-file/med_1']) {
      expect(routeRequest(path, false)).toEqual({ action: 'redirect', to: '/login' })
      expect(routeRequest(path, true)).toEqual({ action: 'next' })
    }
  })

  it('does not treat lookalike paths as public', () => {
    expect(isPublicPath('/landing')).toBe(false)
    expect(isPublicPath('/login/extra')).toBe(false)
    expect(isPublicPath('/landingx/file.webp')).toBe(false)
    expect(isPublicPath('/opengraph-image/../overview')).toBe(false)
  })
})
