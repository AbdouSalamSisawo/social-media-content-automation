import { EventConfig, EventHandler } from 'motia'
import axios from 'axios'
import { getConfig } from '../services/ts/config'
import {
  ScheduleDraftInput,
  ScheduleDraftInputSchema,
  formatTwitterContentForTypefully,
} from '../services/ts/contracts'

export const config: EventConfig = {
  type: 'event',
  name: 'ScheduleTwitter',
  description: 'Creates an X/Twitter thread draft via Typefully API v2 (or v1 fallback)',
  subscribes: ['twitter-schedule'],
  emits: [],
  input: ScheduleDraftInputSchema,
  flows: ['content-generation'],
}

export const handler: EventHandler<ScheduleDraftInput, never> = async (input, { logger }) => {
  const cfg = getConfig()
  if (!cfg.integrations.typefullyApiKey) {
    throw new Error('TYPEFULLY_API_KEY is not configured')
  }

  logger.info('Scheduling X/Twitter thread draft via Typefully...')
  const twitterThread = formatTwitterContentForTypefully(input.content)

  if (cfg.integrations.typefullyApiVersion === 'v2' && cfg.integrations.typefullySocialSetId) {
    await axios.post(
      'https://api.typefully.com/v2/drafts',
      {
        social_set_id: cfg.integrations.typefullySocialSetId,
        content: twitterThread,
        tags: ['x-thread', 'motia-studio'],
      },
      {
        headers: {
          Authorization: `Bearer ${cfg.integrations.typefullyApiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      },
    )
    logger.info('X/Twitter thread draft created via Typefully API v2')
    return
  }

  await axios.post(
    'https://api.typefully.com/v1/drafts/',
    {
      content: twitterThread,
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

  logger.info('X/Twitter thread draft created via Typefully API v1 fallback')
}
