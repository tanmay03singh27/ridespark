import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/tests/**/*.test.ts', 'src/**/*.test.ts'],
    globalSetup: 'server/tests/global-setup.ts',
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
