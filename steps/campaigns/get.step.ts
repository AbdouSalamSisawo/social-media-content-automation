import { logger, type Handlers, type StepConfig } from 'motia'
import { getCampaign } from '../../services/ts/content/campaigns'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'CampaignGet',
  description: 'One campaign with its materials and drafts',
  flows: ['campaigns'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/campaigns/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await getCampaign(getSharedDb(), auth.session, request.pathParams?.id)
  } catch (err) {
    return internalError(err, logger)
  }
}
