// Serves a stored image to the signed-in user. The API cannot send binary
// responses (ADR-010), so it hands this server a short-lived URL (R2/S3) to
// redirect to, or the bytes (local storage) to send with safe headers.

import { apiRequest } from '@/lib/api'

const MEDIA_ID = /^med_[0-9a-f]{20}$/
// Only types the upload check accepts are ever served inline.
const INLINE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

interface MediaContent {
  mimeType: string
  fileName: string
  sha256: string
  url?: string
  contentBase64?: string
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!MEDIA_ID.test(id)) return new Response('Not found', { status: 404 })

  const res = await apiRequest<MediaContent>(`/api/media/${id}/content`, { timeoutMs: 60_000 })
  if (!res.ok) return new Response(res.status === 401 ? 'Sign in required' : 'Not found', { status: res.status === 401 ? 401 : 404 })
  const content = res.data

  if (content.url) return Response.redirect(content.url, 302)

  // Stored files never change, so the hash is a stable validator.
  const etag = `"${content.sha256}"`
  const headers: Record<string, string> = {
    ETag: etag,
    'Cache-Control': 'private, max-age=86400, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  }
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })

  const inline = INLINE_TYPES.has(content.mimeType)
  const safeName = content.fileName.replace(/[^\w.\- ]+/g, '_')
  return new Response(Buffer.from(content.contentBase64 ?? '', 'base64'), {
    headers: {
      ...headers,
      'Content-Type': inline ? content.mimeType : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
    },
  })
}
