import crypto from 'node:crypto'
import { getConfig } from '../config'

function resolveAesKey(secretOverride?: string): Buffer {
  const raw = secretOverride ?? getConfig().auth.tokenEncryptionKey
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex')
    }
    const b64 = Buffer.from(raw, 'base64')
    if (b64.length === 32) {
      return b64
    }
    return crypto.createHash('sha256').update(raw, 'utf8').digest()
  }

  const cfg = getConfig()
  if (cfg.isProd) {
    throw new Error('TOKEN_ENCRYPTION_KEY is required in production')
  }
  return crypto.createHash('sha256').update(`${cfg.auth.sessionSecret}:dev-token-key`, 'utf8').digest()
}

export function encryptSecret(plaintext: string, keyOverride?: string): string {
  const key = resolveAesKey(keyOverride)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptSecret(ciphertext: string, keyOverride?: string): string {
  const parts = ciphertext.split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted secret format')
  }
  const [, ivB64, tagB64, dataB64] = parts
  const key = resolveAesKey(keyOverride)
  const iv = Buffer.from(ivB64, 'base64')
  const authTag = Buffer.from(tagB64, 'base64')
  const encrypted = Buffer.from(dataB64, 'base64')

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(authTag)
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
  return decrypted.toString('utf8')
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}
