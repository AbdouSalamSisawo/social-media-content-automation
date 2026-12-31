// The studio's public address, for canonical links, Open Graph tags and the
// sitemap. APP_URL is set at runtime (compose.yaml derives it from
// STUDIO_DOMAIN), so pages that need it read it per request.

const FALLBACK = 'http://127.0.0.1:3001'

export function siteUrl(): URL {
  try {
    return new URL(process.env.APP_URL || FALLBACK)
  } catch {
    return new URL(FALLBACK)
  }
}
