import type { Handlers, StepConfig } from 'motia'
import { getIntegrationReadiness, validateStartupConfig } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'

export const config = {
  name: 'SystemHealth',
  description: 'Liveness and readiness: database connectivity and which integrations are configured (never secrets)',
  flows: ['system'],
  triggers: [{ type: 'http', method: 'GET', path: '/api/health' }],
  enqueues: [],
} as const satisfies StepConfig

export const handler: Handlers<typeof config> = async () => {
  let configError: string | null = null
  let warnings: string[] = []
  try {
    warnings = validateStartupConfig().warnings
  } catch (err) {
    configError = err instanceof Error ? err.message : String(err)
  }

  let database: 'ok' | 'unreachable' | 'not_configured' = 'not_configured'
  let ownerConfigured = false
  if (getIntegrationReadiness().database.configured) {
    try {
      const row = await getSharedDb().get<{ users: number }>('SELECT count(*)::int AS users FROM users')
      database = 'ok'
      ownerConfigured = (row?.users ?? 0) > 0
    } catch {
      database = 'unreachable'
    }
  }

  const ok = database === 'ok' && !configError
  return {
    status: ok ? 200 : 503,
    body: {
      ok,
      database,
      ownerConfigured,
      configError,
      warnings,
      readiness: getIntegrationReadiness(),
      timestamp: new Date().toISOString(),
    },
  }
}
