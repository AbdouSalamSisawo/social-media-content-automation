import fs from 'node:fs'
import path from 'node:path'
import type { NextConfig } from 'next'

// One .env for the whole repo: load the root file if present. Only variables
// prefixed NEXT_PUBLIC_ ever reach the browser, and this app defines none.
const rootEnv = path.resolve(process.cwd(), '..', '..', '.env')
if (fs.existsSync(rootEnv)) process.loadEnvFile(rootEnv)

// PDFs and images reach the API through Server Actions, so the action body
// limit (and the proxy's buffering limit) must fit the largest allowed upload,
// plus room for multipart overhead. The API checks the real limits again.
const mb = (name: string) => Number.parseInt(process.env[name] ?? '', 10) || 25
const uploadBodyLimit = `${Math.max(mb('MAX_PDF_UPLOAD_MB'), mb('MAX_IMAGE_UPLOAD_MB')) + 1}mb` as const

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    serverActions: { bodySizeLimit: uploadBodyLimit },
    proxyClientMaxBodySize: uploadBodyLimit,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
}

export default nextConfig
