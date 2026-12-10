import { logger, type Handlers, type StepConfig } from 'motia'
import { getConfig } from '../../services/ts/config'
import { DraftApprovedSchema, TOPICS } from '../../services/ts/contracts'
import { syncApprovedDraft } from '../../services/ts/content/typefully-sync'
import { getSharedDb } from '../../services/ts/db/client'
import { TypefullyClient } from '../../services/ts/integrations/typefully'
import { tryGetStorage } from '../../services/ts/storage/provider'

export const config = {
  name: 'TypefullyDraftSync',
  description: 'Copies an approved X or LinkedIn draft, with its images, to Typefully as an unscheduled draft',
  flows: ['content-review'],
  triggers: [{ type: 'queue', topic: TOPICS.draftApproved, input: DraftApprovedSchema }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async (input, ctx) => {
  const { typefullyApiKey, typefullySocialSetId } = getConfig().integrations
  const client =
    typefullyApiKey && typefullySocialSetId
      ? new TypefullyClient({ apiKey: typefullyApiKey, socialSetId: typefullySocialSetId })
      : null
  const storage = tryGetStorage((message) => logger.warn('Media storage is not available', { error: message }))
  const outcome = await syncApprovedDraft(getSharedDb(), input, { client, storage }, ctx.traceId)
  logger.info('Typefully draft sync finished', { draftId: input.draftId, revision: input.revision, outcome })
}
