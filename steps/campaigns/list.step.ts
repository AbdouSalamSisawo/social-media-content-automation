import { logger, type Handlers, type StepConfig } from 'motia'
import { firstValues, listCampaigns } from '../../services/ts/content/campaigns'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'CampaignList',
  description: 'Lists the workspace campaigns with material and draft counts; filters by status, category and search text',
  flows: ['campaigns'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/campaigns' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await listCampaigns(getSharedDb(), auth.session, firstValues(request.queryParams))
  } catch (err) {
    return internalError(err, logger)
  }
}
