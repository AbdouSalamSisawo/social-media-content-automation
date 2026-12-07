import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') })

export interface AppConfig {
  env: string
  isProd: boolean
  appName: string
  appUrl: string
  apiBaseUrl: string
  defaultTimezone: string
  logLevel: string
  databaseUrl: string
  storage: {
    provider: 'local' | 'r2' | 's3'
    localDir: string
    r2AccountId: string
    r2AccessKeyId: string
    r2SecretAccessKey: string
    r2BucketName: string
    r2PublicBaseUrl: string
    s3Region: string
    s3Endpoint: string
  }
  auth: {
    allowRegistration: boolean
    adminEmail: string
    adminName: string
    adminPassword: string
    sessionSecret: string
    tokenEncryptionKey: string
    sessionTtlHours: number
  }
  limits: {
    maxImageUploadBytes: number
    maxPdfUploadBytes: number
    maxVideoUploadBytes: number
  }
  ai: {
    provider: 'auto' | 'openai' | 'ollama'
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
    typefullyApiVersion: 'v1' | 'v2'
    typefullySocialSetId: string
    linkedinClientId: string
    xClientId: string
    metaAppId: string
  }
}

export function getConfig(): AppConfig {
  const env = process.env.NODE_ENV || 'development'
  return {
    env,
    isProd: env === 'production',
    appName: process.env.APP_NAME || 'Social Media Content Studio',
    appUrl: process.env.APP_URL || 'http://localhost:3001',
    apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:3000',
    defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kuala_Lumpur',
    logLevel: process.env.LOG_LEVEL || 'info',
    databaseUrl: process.env.DATABASE_URL || 'sqlite:./data/studio.db',
    storage: {
      provider: (process.env.STORAGE_PROVIDER as 'local' | 'r2' | 's3') || 'local',
      localDir: process.env.LOCAL_STORAGE_DIR || './storage',
      r2AccountId: process.env.R2_ACCOUNT_ID || '',
      r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
      r2BucketName: process.env.R2_BUCKET_NAME || '',
      r2PublicBaseUrl: process.env.R2_PUBLIC_BASE_URL || '',
      s3Region: process.env.S3_REGION || 'auto',
      s3Endpoint: process.env.S3_ENDPOINT || '',
    },
    auth: {
      allowRegistration: process.env.ALLOW_REGISTRATION === 'true',
      adminEmail: process.env.ADMIN_EMAIL || 'admin@example.com',
      adminName: process.env.ADMIN_NAME || 'Studio Owner',
      adminPassword: process.env.ADMIN_PASSWORD || '',
      sessionSecret: process.env.SESSION_SECRET || 'dev-insecure-session-secret-change-me-32chars',
      tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || '',
      sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
    },
    limits: {
      maxImageUploadBytes: Number(process.env.MAX_IMAGE_UPLOAD_MB || 25) * 1024 * 1024,
      maxPdfUploadBytes: Number(process.env.MAX_PDF_UPLOAD_MB || 25) * 1024 * 1024,
      maxVideoUploadBytes: Number(process.env.MAX_VIDEO_UPLOAD_MB || 500) * 1024 * 1024,
    },
    ai: {
      provider: (process.env.AI_PROVIDER as 'auto' | 'openai' | 'ollama') || 'auto',
      openaiApiKey: process.env.OPENAI_API_KEY || '',
      openaiDefaultModel: process.env.OPENAI_DEFAULT_MODEL || 'gpt-4o',
      openaiFastModel: process.env.OPENAI_FAST_MODEL || 'gpt-4o-mini',
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
      ollamaModel: process.env.OLLAMA_MODEL || 'deepseek-r1:1.5b',
      ollamaLocalOnly: process.env.OLLAMA_LOCAL_ONLY === 'true',
    },
    integrations: {
      firecrawlApiKey: process.env.FIRECRAWL_API_KEY || '',
      typefullyApiKey: process.env.TYPEFULLY_API_KEY || '',
      typefullyApiVersion: (process.env.TYPEFULLY_API_VERSION as 'v1' | 'v2') || 'v2',
      typefullySocialSetId: process.env.TYPEFULLY_SOCIAL_SET_ID || '',
      linkedinClientId: process.env.LINKEDIN_CLIENT_ID || '',
      xClientId: process.env.X_CLIENT_ID || '',
      metaAppId: process.env.META_APP_ID || '',
    },
  }
}

export function validateStartupConfig(cfg: AppConfig = getConfig()): { valid: boolean; warnings: string[] } {
  const warnings: string[] = []
  if (cfg.isProd) {
    if (!process.env.SESSION_SECRET || cfg.auth.sessionSecret.length < 32) {
      throw new Error('SESSION_SECRET must be set to at least 32 characters in production')
    }
    if (!cfg.auth.tokenEncryptionKey) {
      throw new Error('TOKEN_ENCRYPTION_KEY is required in production')
    }
    if (!cfg.databaseUrl.startsWith('postgresql://') && !cfg.databaseUrl.startsWith('postgres://')) {
      throw new Error('Production requires a PostgreSQL DATABASE_URL')
    }
  } else {
    if (!process.env.SESSION_SECRET) {
      warnings.push('SESSION_SECRET not set; using ephemeral development fallback')
    }
    if (!cfg.auth.tokenEncryptionKey) {
      warnings.push('TOKEN_ENCRYPTION_KEY not set; OAuth token encryption uses dev fallback')
    }
  }

  return { valid: true, warnings }
}

export function getIntegrationReadiness(cfg: AppConfig = getConfig()) {
  return {
    database: {
      configured: Boolean(cfg.databaseUrl),
      engine: cfg.databaseUrl.startsWith('postgres') ? 'postgresql' : 'sqlite',
    },
    storage: {
      configured:
        cfg.storage.provider === 'local' ||
        Boolean(cfg.storage.r2AccessKeyId && cfg.storage.r2SecretAccessKey && cfg.storage.r2BucketName),
      provider: cfg.storage.provider,
    },
    ai: {
      openai: Boolean(cfg.ai.openaiApiKey),
      ollama: Boolean(cfg.ai.ollamaBaseUrl),
      mode: cfg.ai.provider,
      defaultOpenAIModel: cfg.ai.openaiDefaultModel,
      ollamaModel: cfg.ai.ollamaModel,
    },
    ingestion: {
      firecrawl: Boolean(cfg.integrations.firecrawlApiKey),
      pdf: true,
      youtube: true,
      images: true,
    },
    publishing: {
      typefully: Boolean(cfg.integrations.typefullyApiKey),
      typefullyVersion: cfg.integrations.typefullySocialSetId ? cfg.integrations.typefullyApiVersion : 'v1',
      linkedin: Boolean(cfg.integrations.linkedinClientId),
      x: Boolean(cfg.integrations.xClientId),
      meta: Boolean(cfg.integrations.metaAppId),
    },
  }
}
