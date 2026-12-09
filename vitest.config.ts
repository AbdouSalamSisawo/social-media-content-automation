import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/ts/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/ts/setup/postgres.ts'],
    testTimeout: 20_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      // A fixed key used only by tests.
      TOKEN_ENCRYPTION_KEY: '0f'.repeat(32),
    },
  },
})
