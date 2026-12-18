import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { updateCampaign } from '../../../../actions'
import { Alert, PageHeader } from '@/components/ui'
import { apiRequest } from '@/lib/api'
import type { CampaignDetail, CampaignList } from '@/lib/types'
import { CampaignForm } from '../../campaign-form'

export const metadata: Metadata = { title: 'Edit campaign' }

export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [res, list] = await Promise.all([
    apiRequest<CampaignDetail>(`/api/campaigns/${encodeURIComponent(id)}`),
    apiRequest<CampaignList>('/api/campaigns'),
  ])
  if (!res.ok && res.status === 404) notFound()
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Edit campaign" />
        <Alert title="This campaign could not be loaded">{res.error}</Alert>
      </>
    )
  }
  const { campaign } = res.data
  return (
    <>
      <PageHeader back={{ href: `/campaigns/${campaign.id}`, label: campaign.title }} title="Edit campaign" />
      <CampaignForm
        action={updateCampaign.bind(null, campaign.id)}
        campaign={campaign}
        categories={list.ok ? list.data.categories : []}
        cancelHref={`/campaigns/${campaign.id}`}
      />
    </>
  )
}
