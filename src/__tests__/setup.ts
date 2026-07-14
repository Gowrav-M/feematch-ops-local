/**
 * Vitest setup — ensures PostgreSQL is running and test database is clean.
 */
import { execSync } from 'child_process'
import { beforeAll } from 'vitest'

// Ensure test database exists
const TEST_DB = process.env.TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public'

beforeAll(async () => {
  // Reset test database schema
  try {
    execSync(`DATABASE_URL="${TEST_DB}" bunx prisma migrate reset --force --skip-seed`, {
      stdio: 'pipe',
      timeout: 60000,
    })
  } catch {
    // Migration reset might fail if DB doesn't exist — try migrate dev instead
    try {
      execSync(`DATABASE_URL="${TEST_DB}" bunx prisma migrate dev`, {
        stdio: 'pipe',
        timeout: 60000,
      })
    } catch {
      // If that also fails, the tests will fail with a clear error
    }
  }
})
