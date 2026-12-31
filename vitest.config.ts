import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Include only static/unit tests. HTTP integration tests are run by
    // scripts/security-evidence-round.ts against a live server.
    include: [
      'src/__tests__/permissions.test.ts',
      'src/__tests__/security-regression.test.ts',
      'src/__tests__/database.test.ts',
      'src/__tests__/auth.test.ts',
      'src/__tests__/tenant-isolation.test.ts',
      'src/__tests__/rate-limit.test.ts',
      'src/__tests__/financial/financial-integration.test.ts',
      'src/__tests__/financial/financial-concurrency.test.ts',
      'src/__tests__/ingestion/ingestion-integration.test.ts',
      'src/__tests__/matching/matching-integration.test.ts',
      'src/__tests__/matching/matching-concurrency-hardening.test.ts',
      'src/__tests__/matching/performance.test.ts',
    ],
    // Suites truncate shared fixtures. Within each suite, concurrency tests
    // still execute their transactions in parallel.
    fileParallelism: false,
    testTimeout: 120000,
    setupFiles: ['src/__tests__/setup.ts'],
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
})
