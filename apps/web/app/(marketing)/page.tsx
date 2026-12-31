import type { Metadata } from 'next'
import { Approach, HowItWorks, WorksWith } from '@/components/landing/workflow'
import { ClosingCta, FAQ, Faq, Footer, REPO_URL } from '@/components/landing/closing'
import { Formats, Principles } from '@/components/landing/details'
import { Features } from '@/components/landing/features'
import { Hero } from '@/components/landing/hero'
import { LandingNav } from '@/components/landing/nav'

// Rendered per request so canonical and Open Graph URLs use the runtime APP_URL.
export const dynamic = 'force-dynamic'

const DESCRIPTION =
  'Turn articles, PDFs, YouTube videos and notes into LinkedIn posts and X threads that only say what the source says. Every draft waits for your approval, then goes to Typefully unscheduled.'

export const metadata: Metadata = {
  title: { absolute: 'Content Studio: source-grounded social posts you approve' },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Content Studio',
    title: 'Content Studio: social posts that only say what your source says',
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Content Studio: social posts that only say what your source says',
    description: DESCRIPTION,
  },
}

// Structured data without prices, ratings or reviews: the page offers none.
const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'Content Studio',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Linux, macOS, Windows (self-hosted)',
      description: DESCRIPTION,
      url: REPO_URL,
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
    },
  ],
}

export default function LandingPage() {
  return (
    <div className="relative overflow-x-clip bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white">
        Skip to content
      </a>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[44rem] grid-faint" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[44rem] glow-lime-faint bg-no-repeat" />
      <LandingNav />
      <main id="main" className="relative">
        <Hero />
        <div className="mt-20 sm:mt-28">
          <WorksWith />
        </div>
        <Approach />
        <HowItWorks />
        <Features />
        <Principles />
        <Formats />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </div>
  )
}
