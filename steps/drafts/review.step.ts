import { enqueue, logger, type Handlers, type StepConfig } from 'motia'
import { TOPICS } from '../../services/ts/contracts'
import { reviewDraft } from '../../services/ts/content/drafts'
import { getSharedDb } from '../../services/ts/db/client'
import { checkCsrf, internalError, requireSession } from '../../services/ts/http'

export const config = {
  name: 'DraftReview',
  description: 'Edits, approves, rejects or reopens a draft, or sets its images. Each action must name the revision it was based on.',
  flows: ['content-review'],
  triggers: [{ type: 'http', method: 'PATCH', path: '/api/drafts/:id' }],
  enqueues: [TOPICS.draftApproved],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async ({ request }) => {
  const csrf = checkCsrf('PATCH', request.headers)
  if (csrf) return csrf
  try {
    const auth = await requireSession(request.headers)
    if (!auth.ok) return auth.response
    return await reviewDraft(getSharedDb(), auth.session, request.pathParams?.id, request.body, {
      enqueue: (event) => enqueue(event),
      onEnqueueError: (err) => logger.error('Could not queue the Typefully sync of an approved draft', { error: String(err) }),
    })
  } catch (err) {
    return internalError(err, logger)
  }
}
