import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'

// Only the landing page is meant for search engines. The workspace needs a
// session anyway, and every page there is also marked noindex.
const PRIVATE = ['/overview', '/create', '/campaigns', '/materials', '/media', '/login']
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl()
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE },
    sitemap: new URL('/sitemap.xml', base).toString(),
    host: base.origin,
  }
}
