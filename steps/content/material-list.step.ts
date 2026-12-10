import { logger, type Handlers, type StepConfig } from 'motia'
import { firstValues } from '../../services/ts/content/campaigns'
import { listMaterials } from '../../services/ts/content/materials'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'MaterialList',
  description: 'Lists sources, 25 per page, filtered by type, status, campaign and search text',
  flows: ['content-generation'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/materials' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await listMaterials(getSharedDb(), auth.session, firstValues(request.queryParams))
  } catch (err) {
    return internalError(err, logger)
  }
}
