import { logger, type Handlers, type StepConfig } from 'motia'
import { updateCampaign } from '../../services/ts/content/campaigns'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'CampaignUpdate',
  description: 'Changes some fields of a campaign, including its status (archive, complete, reactivate)',
  flows: ['campaigns'],
  triggers: [{ type: 'http', method: 'PATCH', path: '/api/campaigns/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('PATCH', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await updateCampaign(getSharedDb(), auth.session, request.pathParams?.id, request.body)
  } catch (err) {
    return internalError(err, logger)
  }
}
