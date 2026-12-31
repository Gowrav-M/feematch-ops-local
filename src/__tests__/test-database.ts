import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

// Fixture teardown truncates tables. Never fall back to the application's database.
export function testDatabaseUrl(): string {
  const value = process.env.TEST_DATABASE_URL
  if (!value) throw new Error('Set TEST_DATABASE_URL to a disposable local feematch_test database.')
  const url = new URL(value)
  if (!['postgresql:', 'postgres:'].includes(url.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.pathname !== '/feematch_test' ||
      (url.search !== '' && url.search !== '?schema=public') || url.hash) {
    throw new Error('Refusing to reset anything except a local feematch_test database.')
  }
  return value
}

export async function applyMigrations(): Promise<void> {
  execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    timeout: 55000,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
  })
}
