import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import type { ReactNode } from 'react'
import { siteUrl } from '@/lib/site'
import './globals.css'

// Geist (SIL Open Font License, see app/fonts/OFL.txt), served from this app.
const geist = localFont({ src: './fonts/Geist-Variable.woff2', variable: '--font-geist', weight: '100 900', display: 'swap' })
const geistMono = localFont({ src: './fonts/GeistMono-Variable.woff2', variable: '--font-geist-mono', weight: '100 900', display: 'swap' })

// The workspace and sign-in page stay out of search results; the landing page
// opts back in with its own robots setting.
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: siteUrl(),
    title: { default: 'Content Studio', template: '%s · Content Studio' },
    description: 'Turn source material into reviewed social posts',
    robots: { index: false, follow: false },
  }
}

export const viewport: Viewport = { themeColor: '#f4f4f5' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
