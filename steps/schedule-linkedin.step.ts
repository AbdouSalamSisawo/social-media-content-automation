import { EventConfig, EventHandler } from 'motia'
import axios from 'axios'
import { getConfig } from '../services/ts/config'
import {
  ScheduleDraftInput,
  ScheduleDraftInputSchema,
  formatLinkedInContentForTypefully,
} from '../services/ts/contracts'

export const config: EventConfig = {
  type: 'event',
  name: 'ScheduleLinkedin',
  description: 'Creates a LinkedIn draft via Typefully API v2 (or v1 fallback when configured)',
  subscribes: ['linkedin-schedule'],
  emits: [],
  input: ScheduleDraftInputSchema,
  flows: ['content-generation'],
}

export const handler: EventHandler<ScheduleDraftInput, never> = async (input, { logger }) => {
  const cfg = getConfig()
  if (!cfg.integrations.typefullyApiKey) {
    throw new Error('TYPEFULLY_API_KEY is not configured')
  }

  logger.info('Scheduling LinkedIn draft via Typefully...')
  const linkedinPost = formatLinkedInContentForTypefully(input.content)

  if (cfg.integrations.typefullyApiVersion === 'v2' && cfg.integrations.typefullySocialSetId) {
    await axios.post(
      'https://api.typefully.com/v2/drafts',
      {
        social_set_id: cfg.integrations.typefullySocialSetId,
        content: linkedinPost,
        tags: ['linkedin', 'motia-studio'],
      },
      {
        headers: {
          Authorization: `Bearer ${cfg.integrations.typefullyApiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      },
    )
    logger.info('LinkedIn draft created via Typefully API v2')
    return
  }

  await axios.post(
    'https://api.typefully.com/v1/drafts/',
    {
      content: linkedinPost,
      'schedule-date': null,
    },
    {
      headers: {
        'X-API-KEY': `Bearer ${cfg.integrations.typefullyApiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    },
  )

  logger.info('LinkedIn draft created via Typefully API v1 fallback')
}
