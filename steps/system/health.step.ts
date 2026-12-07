import { ApiRouteConfig, ApiRouteHandler } from 'motia'
import { getIntegrationReadiness, validateStartupConfig } from '../../services/ts/config'
import { getSharedDb } from '../../services/ts/db/client'

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'SystemHealthAPI',
  description: 'Returns service health and integration readiness without exposing secrets',
  path: '/api/health',
  method: 'GET',
  emits: [],
  flows: ['system'],
}

export const handler: ApiRouteHandler = async () => {
  const startup = validateStartupConfig()
  const readiness = getIntegrationReadiness()
  let dbConnected = false
  let ownerConfigured = false

  try {
    const db = getSharedDb()
    const row = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users')
    dbConnected = true
    ownerConfigured = Number(row?.cnt ?? 0) > 0
  } catch {
    dbConnected = false
  }

  return {
    status: dbConnected ? 200 : 503,
    body: {
      ok: dbConnected,
      dbConnected,
      ownerConfigured,
      warnings: startup.warnings,
      readiness,
      timestamp: new Date().toISOString(),
    },
  }
}
