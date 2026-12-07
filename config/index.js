const path = require('node:path')
const dotenv = require('dotenv')

dotenv.config({ path: path.resolve(__dirname, '..', '.env') })

const config = {
  app: {
    env: process.env.NODE_ENV || 'development',
    name: process.env.APP_NAME || 'Social Media Content Studio',
    url: process.env.APP_URL || 'http://localhost:3001',
    apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:3000',
    defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kuala_Lumpur',
    logLevel: process.env.LOG_LEVEL || 'info',
  },
  database: {
    url: process.env.DATABASE_URL || 'sqlite:./data/studio.db',
  },
  storage: {
    provider: process.env.STORAGE_PROVIDER || 'local',
    localDir: process.env.LOCAL_STORAGE_DIR || './storage',
    r2AccountId: process.env.R2_ACCOUNT_ID || '',
    r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    r2BucketName: process.env.R2_BUCKET_NAME || '',
    r2PublicBaseUrl: process.env.R2_PUBLIC_BASE_URL || '',
  },
  auth: {
    allowRegistration: process.env.ALLOW_REGISTRATION === 'true',
    adminEmail: process.env.ADMIN_EMAIL || 'admin@example.com',
    adminName: process.env.ADMIN_NAME || 'Studio Owner',
    sessionSecret: process.env.SESSION_SECRET || '',
    tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || '',
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
  },
  ai: {
    provider: process.env.AI_PROVIDER || 'auto',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiDefaultModel: process.env.OPENAI_DEFAULT_MODEL || 'gpt-4o',
    openaiFastModel: process.env.OPENAI_FAST_MODEL || 'gpt-4o-mini',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    ollamaModel: process.env.OLLAMA_MODEL || 'deepseek-r1:1.5b',
    ollamaLocalOnly: process.env.OLLAMA_LOCAL_ONLY === 'true',
  },
  firecrawl: {
    apiKey: process.env.FIRECRAWL_API_KEY || '',
  },
  typefully: {
    apiKey: process.env.TYPEFULLY_API_KEY || '',
    apiVersion: process.env.TYPEFULLY_API_VERSION || 'v2',
    socialSetId: process.env.TYPEFULLY_SOCIAL_SET_ID || '',
  },
  validate(requiredKeys = []) {
    const missing = requiredKeys.filter((key) => !process.env[key])
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
    }
    return true
  },
}

module.exports = config
