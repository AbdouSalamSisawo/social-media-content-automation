import path from 'node:path'
import dotenv from 'dotenv'
import { z } from 'zod'
import { repoRoot } from './paths'

dotenv.config({ path: path.join(repoRoot(), '.env'), quiet: true })

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1')

const positiveInt = (fallback: number) =>
  z.coerce.number().int().positive().optional().transform((v) => v ?? fallback)

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('Social Media Content Studio'),
  APP_URL: z.string().url().default('http://127.0.0.1:3001'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kuala_Lumpur'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  DATABASE_URL: z.string().default(''),

  STORAGE_PROVIDER: z.enum(['local', 'r2', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./storage'),
  R2_ACCOUNT_ID: z.string().default(''),
  R2_ACCESS_KEY_ID: z.string().default(''),
  R2_SECRET_ACCESS_KEY: z.string().default(''),
  R2_BUCKET_NAME: z.string().default(''),
  S3_ENDPOINT: z.string().default(''),
  S3_REGION: z.string().default('auto'),
  R2_PUBLIC_BASE_URL: z.string().default(''),

  ALLOW_REGISTRATION: bool,
  ADMIN_EMAIL: z.string().default(''),
  ADMIN_NAME: z.string().default('Studio Owner'),
  TOKEN_ENCRYPTION_KEY: z.string().default(''),
  SESSION_TTL_HOURS: positiveInt(168),

  MAX_IMAGE_UPLOAD_MB: positiveInt(25),
  MAX_PDF_UPLOAD_MB: positiveInt(25),
  MAX_VIDEO_UPLOAD_MB: positiveInt(500),

  AI_PROVIDER: z.enum(['auto', 'openai', 'ollama']).default('auto'),
  OPENAI_API_KEY: z.string().default(''),
  OPENAI_DEFAULT_MODEL: z.string().default('gpt-4o'),
  OPENAI_FAST_MODEL: z.string().default('gpt-4o-mini'),
  OLLAMA_BASE_URL: z.string().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().default('deepseek-r1:1.5b'),
  OLLAMA_LOCAL_ONLY: bool,

  FIRECRAWL_API_KEY: z.string().default(''),
  TYPEFULLY_API_KEY: z.string().default(''),
  TYPEFULLY_SOCIAL_SET_ID: z.string().default(''),
  LINKEDIN_CLIENT_ID: z.string().default(''),
  X_CLIENT_ID: z.string().default(''),
  META_APP_ID: z.string().default(''),
})

export type Env = z.infer<typeof EnvSchema>

export interface AppConfig {
  env: Env['NODE_ENV']
  isProd: boolean
  appName: string
  appUrl: string
  defaultTimezone: string
  logLevel: Env['LOG_LEVEL']
  databaseUrl: string
  storage: {
    provider: Env['STORAGE_PROVIDER']
    localDir: string
    r2AccountId: string
    r2AccessKeyId: string
    r2SecretAccessKey: string
    r2BucketName: string
    s3Endpoint: string
    s3Region: string
    /** Public origin for objects (e.g. an R2 custom domain). Empty: signed URLs only. */
    publicBaseUrl: string
  }
  auth: {
    allowRegistration: boolean
    adminEmail: string
    adminName: string
    tokenEncryptionKey: string
    sessionTtlHours: number
  }
  limits: {
    maxImageUploadBytes: number
    maxPdfUploadBytes: number
    maxVideoUploadBytes: number
  }
  ai: {
    provider: Env['AI_PROVIDER']
    openaiApiKey: string
    openaiDefaultModel: string
    openaiFastModel: string
    ollamaBaseUrl: string
    ollamaModel: string
    ollamaLocalOnly: boolean
  }
  integrations: {
    firecrawlApiKey: string
    typefullyApiKey: string
    typefullySocialSetId: string
    linkedinClientId: string
    xClientId: string
    metaAppId: string
  }
}

const MB = 1024 * 1024

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment configuration: ${problems}`)
  }
  const e = parsed.data
  return {
    env: e.NODE_ENV,
    isProd: e.NODE_ENV === 'production',
    appName: e.APP_NAME,
    appUrl: e.APP_URL,
    defaultTimezone: e.DEFAULT_TIMEZONE,
    logLevel: e.LOG_LEVEL,
    databaseUrl: e.DATABASE_URL,
    storage: {
      provider: e.STORAGE_PROVIDER,
      localDir: e.LOCAL_STORAGE_DIR,
      r2AccountId: e.R2_ACCOUNT_ID,
      r2AccessKeyId: e.R2_ACCESS_KEY_ID,
      r2SecretAccessKey: e.R2_SECRET_ACCESS_KEY,
      r2BucketName: e.R2_BUCKET_NAME,
      s3Endpoint: e.S3_ENDPOINT,
      s3Region: e.S3_REGION,
      publicBaseUrl: e.R2_PUBLIC_BASE_URL,
    },
    auth: {
      allowRegistration: e.ALLOW_REGISTRATION,
      adminEmail: e.ADMIN_EMAIL,
      adminName: e.ADMIN_NAME,
      tokenEncryptionKey: e.TOKEN_ENCRYPTION_KEY,
      sessionTtlHours: e.SESSION_TTL_HOURS,
    },
    limits: {
      maxImageUploadBytes: e.MAX_IMAGE_UPLOAD_MB * MB,
      maxPdfUploadBytes: e.MAX_PDF_UPLOAD_MB * MB,
      maxVideoUploadBytes: e.MAX_VIDEO_UPLOAD_MB * MB,
    },
    ai: {
      provider: e.AI_PROVIDER,
      openaiApiKey: e.OPENAI_API_KEY,
      openaiDefaultModel: e.OPENAI_DEFAULT_MODEL,
      openaiFastModel: e.OPENAI_FAST_MODEL,
      ollamaBaseUrl: e.OLLAMA_BASE_URL,
      ollamaModel: e.OLLAMA_MODEL,
      ollamaLocalOnly: e.OLLAMA_LOCAL_ONLY,
    },
    integrations: {
      firecrawlApiKey: e.FIRECRAWL_API_KEY,
      typefullyApiKey: e.TYPEFULLY_API_KEY,
      typefullySocialSetId: e.TYPEFULLY_SOCIAL_SET_ID,
      linkedinClientId: e.LINKEDIN_CLIENT_ID,
      xClientId: e.X_CLIENT_ID,
      metaAppId: e.META_APP_ID,
    },
  }
}

let cached: AppConfig | null = null

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig()
  return cached
}

/** Clears the cached config (tests change process.env between cases). */
export function resetConfigCache(): void {
  cached = null
}

/**
 * Checks the configuration a running server needs. Returns warnings for
 * optional integrations; throws for anything that makes the app unsafe or
 * unusable in production.
 */
export function validateStartupConfig(cfg: AppConfig = getConfig()): { warnings: string[] } {
  const warnings: string[] = []
  const errors: string[] = []

  if (!cfg.databaseUrl) errors.push('DATABASE_URL is required')
  if (!cfg.auth.tokenEncryptionKey) {
    ;(cfg.isProd ? errors : warnings).push(
      'TOKEN_ENCRYPTION_KEY is not set; connecting social accounts is disabled until it is',
    )
  }
  if (cfg.isProd && cfg.storage.provider === 'local') {
    errors.push('STORAGE_PROVIDER=local is not allowed in production; use r2 or s3')
  }
  if (!cfg.ai.openaiApiKey && cfg.ai.provider !== 'ollama') {
    warnings.push('OPENAI_API_KEY is not set; cloud AI generation is unavailable')
  }
  if (!cfg.integrations.firecrawlApiKey) warnings.push('FIRECRAWL_API_KEY is not set; URL ingestion is unavailable')

  if (errors.length) throw new Error(`Configuration errors: ${errors.join('; ')}`)
  return { warnings }
}

/** Which integrations are configured. Booleans only; never secret values. */
export function getIntegrationReadiness(cfg: AppConfig = getConfig()) {
  return {
    database: { configured: Boolean(cfg.databaseUrl) },
    storage: {
      provider: cfg.storage.provider,
      configured:
        cfg.storage.provider === 'local' ||
        Boolean(cfg.storage.r2AccessKeyId && cfg.storage.r2SecretAccessKey && cfg.storage.r2BucketName),
    },
    ai: {
      mode: cfg.ai.provider,
      openai: Boolean(cfg.ai.openaiApiKey),
      ollamaConfigured: Boolean(cfg.ai.ollamaBaseUrl),
    },
    ingestion: { firecrawl: Boolean(cfg.integrations.firecrawlApiKey) },
    publishing: {
      typefully: Boolean(cfg.integrations.typefullyApiKey && cfg.integrations.typefullySocialSetId),
      linkedin: Boolean(cfg.integrations.linkedinClientId),
      x: Boolean(cfg.integrations.xClientId),
      meta: Boolean(cfg.integrations.metaAppId),
    },
    tokenEncryption: Boolean(cfg.auth.tokenEncryptionKey),
  }
}
