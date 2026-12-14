import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/tests/**/*.test.ts'],
    environment: 'node',
    // All test files share one real Postgres database, so run them one at a time.
    fileParallelism: false,
    globalSetup: ['server/tests/globalSetup.ts'],
    setupFiles: ['server/tests/setup.ts'],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
})
