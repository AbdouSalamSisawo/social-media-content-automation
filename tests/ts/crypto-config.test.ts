import { describe, expect, it } from 'vitest'
import { loadConfig, validateStartupConfig } from '../../services/ts/config'
import { decodeEncryptionKey, decryptSecret, encryptSecret } from '../../services/ts/crypto/tokens'

const KEY = 'ab'.repeat(32)

describe('token encryption', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptSecret('oauth-access-token', KEY)
    const b = encryptSecret('oauth-access-token', KEY)
    expect(a).not.toBe(b)
    expect(decryptSecret(a, KEY)).toBe('oauth-access-token')
  })

  it('detects tampering', () => {
    const parts = encryptSecret('secret', KEY).split(':')
    const data = Buffer.from(parts[3]!, 'base64')
    data[0] = data[0]! ^ 0xff
    parts[3] = data.toString('base64')
    expect(() => decryptSecret(parts.join(':'), KEY)).toThrow()
  })

  it('fails with the wrong key', () => {
    expect(() => decryptSecret(encryptSecret('secret', KEY), 'cd'.repeat(32))).toThrow()
  })

  it('accepts hex or base64 32-byte keys and rejects anything else', () => {
    expect(decodeEncryptionKey(KEY)).toHaveLength(32)
    expect(decodeEncryptionKey(Buffer.alloc(32, 7).toString('base64'))).toHaveLength(32)
    expect(() => decodeEncryptionKey('password123')).toThrow()
    expect(() => decodeEncryptionKey('ab'.repeat(16))).toThrow()
  })
})

describe('configuration', () => {
  it('applies defaults, including the Kuala Lumpur timezone', () => {
    const cfg = loadConfig({})
    expect(cfg.defaultTimezone).toBe('Asia/Kuala_Lumpur')
    expect(cfg.auth.allowRegistration).toBe(false)
    expect(cfg.limits.maxImageUploadBytes).toBe(25 * 1024 * 1024)
  })

  it('rejects invalid values with a clear message', () => {
    expect(() => loadConfig({ AI_PROVIDER: 'gemini' })).toThrow(/AI_PROVIDER/)
    expect(() => loadConfig({ SESSION_TTL_HOURS: '-3' })).toThrow(/SESSION_TTL_HOURS/)
  })

  it('refuses unsafe production configuration', () => {
    const cfg = loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://x/y' })
    expect(() => validateStartupConfig(cfg)).toThrow(/TOKEN_ENCRYPTION_KEY/)
    expect(() => validateStartupConfig(cfg)).toThrow(/STORAGE_PROVIDER=local/)
  })

  it('only warns about optional integrations in development', () => {
    const cfg = loadConfig({ DATABASE_URL: 'postgresql://x/y' })
    const { warnings } = validateStartupConfig(cfg)
    expect(warnings.join(' ')).toMatch(/OPENAI_API_KEY/)
  })
})
