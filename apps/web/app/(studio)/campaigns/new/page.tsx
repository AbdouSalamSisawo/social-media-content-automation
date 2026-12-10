import type { Metadata } from 'next'
import { createCampaign } from '../../../actions'
import { PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import type { CampaignList } from '@/lib/types'
import { CampaignForm } from '../campaign-form'

export const metadata: Metadata = { title: 'New campaign' }

export default async function NewCampaignPage() {
  const res = await apiRequest<CampaignList>('/api/campaigns')
  return (
    <>
      <PageHeader title="New campaign" description="You can add sources and generate drafts once it exists." />
      <CampaignForm action={createCampaign} categories={res.ok ? res.data.categories : []} cancelHref="/campaigns" />
    </>
  )
}
