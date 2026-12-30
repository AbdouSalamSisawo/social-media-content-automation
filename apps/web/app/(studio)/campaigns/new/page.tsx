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
      <PageHeader back={{ href: '/campaigns', label: 'Campaigns' }} title="New campaign" description="Set the brief first. You can add sources and write drafts once it exists." />
      <CampaignForm action={createCampaign} categories={res.ok ? res.data.categories : []} cancelHref="/campaigns" />
    </>
  )
}
