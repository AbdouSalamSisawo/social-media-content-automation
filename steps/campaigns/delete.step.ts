import { logger, type Handlers, type StepConfig } from 'motia'
import { deleteCampaign } from '../../services/ts/content/campaigns'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'CampaignDelete',
  description: 'Deletes a campaign. Its materials and drafts are kept and become unassigned.',
  flows: ['campaigns'],
  triggers: [{ type: 'http', method: 'DELETE', path: '/api/campaigns/:id' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('DELETE', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await deleteCampaign(getSharedDb(), auth.session, request.pathParams?.id)
  } catch (err) {
    return internalError(err, logger)
  }
}
