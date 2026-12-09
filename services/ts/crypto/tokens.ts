import crypto from 'node:crypto'
import { getConfig } from '../config'

const FORMAT_VERSION = 'v1'

/**
 * Decodes TOKEN_ENCRYPTION_KEY: 64 hex characters or base64 for exactly 32
 * bytes. Anything else is rejected rather than stretched, so a weak or
 * mistyped key fails loudly instead of silently encrypting with a guessable key.
 */
export function decodeEncryptionKey(raw: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex')
  const b64 = Buffer.from(raw, 'base64')
  if (b64.length === 32 && b64.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '')) {
    return b64
  }
  throw new Error('TOKEN_ENCRYPTION_KEY must be 64 hex characters or base64 encoding exactly 32 bytes')
}

function resolveKey(keyOverride?: string): Buffer {
  const raw = keyOverride ?? getConfig().auth.tokenEncryptionKey
  if (!raw) {
    throw new Error('TOKEN_ENCRYPTION_KEY is not set; generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"')
  }
  return decodeEncryptionKey(raw)
}

/** Encrypts a secret (e.g. an OAuth token) with AES-256-GCM. */
export function encryptSecret(plaintext: string, keyOverride?: string): string {
  const key = resolveKey(keyOverride)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [FORMAT_VERSION, iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join(':')
}

/** Decrypts a value from encryptSecret. Throws if it was tampered with. */
export function decryptSecret(ciphertext: string, keyOverride?: string): string {
  const parts = ciphertext.split(':')
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error('Unsupported encrypted secret format')
  }
  const [, ivB64, tagB64, dataB64] = parts as [string, string, string, string]
  const decipher = crypto.createDecipheriv('aes-256-gcm', resolveKey(keyOverride), Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8')
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}
