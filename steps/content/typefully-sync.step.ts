import { logger, type Handlers, type StepConfig } from 'motia'
import { getConfig } from '../../services/ts/config'
import { DraftGeneratedSchema, TOPICS } from '../../services/ts/contracts'
import { syncDraftToTypefully } from '../../services/ts/content/typefully-sync'
import { getSharedDb } from '../../services/ts/db/client'
import { TypefullyClient } from '../../services/ts/integrations/typefully'

export const config = {
  name: 'TypefullyDraftSync',
  description: 'Copies a generated X or LinkedIn draft to Typefully as an unscheduled draft',
  flows: ['content-generation'],
  triggers: [{ type: 'queue', topic: TOPICS.draftGenerated, input: DraftGeneratedSchema }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async (input, ctx) => {
  const { typefullyApiKey, typefullySocialSetId } = getConfig().integrations
  const client =
    typefullyApiKey && typefullySocialSetId
      ? new TypefullyClient({ apiKey: typefullyApiKey, socialSetId: typefullySocialSetId })
      : null
  const outcome = await syncDraftToTypefully(getSharedDb(), input, client, ctx.traceId)
  logger.info('Typefully draft sync finished', { draftId: input.draftId, outcome })
}
