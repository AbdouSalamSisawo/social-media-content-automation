import { logger, type Handlers, type StepConfig } from 'motia'
import { listMedia } from '../../services/ts/content/media'
import { getSharedDb } from '../../services/ts/db/client'
import { internalError, requireSession } from '../../services/ts/http'
import { firstValues } from '../../services/ts/content/campaigns'

export const config = {
  name: 'MediaList',
  description: 'Lists images in the media library, filtered by campaign, status and search text',
  flows: ['media'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/media' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await listMedia(getSharedDb(), auth.session, firstValues(request.queryParams))
  } catch (err) {
    return internalError(err, logger)
  }
}
