import type { Metadata } from 'next'
import { PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import type { Readiness } from '@/lib/types'
import { CreateForm } from './create-form'

export const metadata: Metadata = { title: 'Create' }

export default async function CreatePage() {
  const health = await apiRequest<{ readiness: Readiness }>('/api/health', { token: null })
  const readiness = health.ok ? health.data.readiness : null
  return (
    <>
      <PageHeader
        title="Create drafts"
        description="Start from a link or your own text. Drafts are written only from what the source says, and nothing is posted until you approve it."
      />
      <CreateForm
        linkImportAvailable={Boolean(readiness?.ingestion.firecrawl)}
        aiAvailable={Boolean(readiness && (readiness.ai.openai || readiness.ai.ollamaConfigured))}
        aiLocalOnly={Boolean(readiness && !readiness.ai.openai)}
      />
    </>
  )
}
