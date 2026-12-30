import type { Metadata } from 'next'
import { PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import type { CampaignList, Readiness } from '@/lib/types'
import { CreateForm } from './create-form'

export const metadata: Metadata = { title: 'Create' }

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const [{ campaign }, health, list] = await Promise.all([
    searchParams,
    apiRequest<{ readiness: Readiness }>('/api/health', { token: null }),
    apiRequest<CampaignList>('/api/campaigns'),
  ])
  const readiness = health.ok ? health.data.readiness : null
  // Archived campaigns are not offered, unless the link asked for one.
  const campaigns = (list.ok ? list.data.campaigns : [])
    .filter((c) => c.status !== 'archived' || c.id === campaign)
    .map((c) => ({ id: c.id, title: c.title }))
  return (
    <>
      <PageHeader
        eyebrow="Create"
        title="Create content"
        description="Start from a link, your own text, a PDF or a YouTube video. Drafts say only what the source says, and nothing is posted until you approve it."
      />
      <CreateForm
        linkImportAvailable={Boolean(readiness?.ingestion.firecrawl)}
        aiAvailable={Boolean(readiness && (readiness.ai.openai || readiness.ai.ollamaConfigured))}
        aiLocalOnly={Boolean(readiness && !readiness.ai.openai)}
        campaigns={campaigns}
        defaultCampaignId={campaigns.some((c) => c.id === campaign) ? campaign : undefined}
        maxPdfMb={Number.parseInt(process.env.MAX_PDF_UPLOAD_MB ?? '', 10) || 25}
      />
    </>
  )
}
