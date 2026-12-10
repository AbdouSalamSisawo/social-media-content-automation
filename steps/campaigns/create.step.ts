import { logger, type Handlers, type StepConfig } from 'motia'
import { createCampaign } from '../../services/ts/content/campaigns'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'CampaignCreate',
  description: 'Creates a campaign',
  flows: ['campaigns'],
  triggers: [{ type: 'http', method: 'POST', path: '/api/campaigns' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('POST', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await createCampaign(getSharedDb(), auth.session, request.body)
  } catch (err) {
    return internalError(err, logger)
  }
}
