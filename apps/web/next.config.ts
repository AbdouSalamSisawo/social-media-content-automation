import fs from 'node:fs'
import path from 'node:path'
import type { NextConfig } from 'next'

// One .env for the whole repo: load the root file if present. Only variables
// prefixed NEXT_PUBLIC_ ever reach the browser, and this app defines none.
const rootEnv = path.resolve(process.cwd(), '..', '..', '.env')
if (fs.existsSync(rootEnv)) process.loadEnvFile(rootEnv)

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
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
