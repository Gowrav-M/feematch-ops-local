/**
 * Test helpers for FeeMatch Ops integration tests.
 *
 * Provides:
 *  - A Prisma client pointed at TEST_DATABASE_URL (so tests never touch dev data)
 *  - HTTP helpers for NextAuth credential login + cookie-jar fetch
 *  - DB reset/seed utilities
 */
import { PrismaClient } from '@prisma/client'
import { execSync } from 'child_process'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public'

export const DEV_SERVER_URL = process.env.TEST_SERVER_URL || 'http://localhost:3001'

/** Prisma client bound to the TEST database. Tests must NEVER use the dev db's
 *  default export `db` — they must use this `testDb`. */
export const testDb = new PrismaClient({
  datasourceUrl: TEST_DATABASE_URL,
  log: ['error', 'warn'],
})

/** Reset the test database (migrate reset) and re-seed. */
export function resetTestDatabase(): void {
  execSync(
    `DATABASE_URL="${TEST_DATABASE_URL}" bunx prisma migrate reset --force --skip-generate`,
    { stdio: 'pipe', timeout: 90000, env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL } }
  )
}

/** Seed the test database via the project's seed script. */
export function seedTestDatabase(): void {
  execSync(`DATABASE_URL="${TEST_DATABASE_URL}" bunx tsx prisma/seed.ts`, {
    stdio: 'pipe',
    timeout: 120000,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  })
}

/** NextAuth credentials login. Returns the Set-Cookie header (string) on success. */
export async function loginViaNextAuth(
  email: string,
  password: string,
  opts: { ip?: string } = {}
): Promise<{ cookieHeader: string; status: number }> {
  // 1. Get CSRF token
  const csrfRes = await fetch(`${DEV_SERVER_URL}/api/auth/csrf`, {
    headers: opts.ip ? { 'x-forwarded-for': opts.ip } : undefined,
  })
  const csrfJson = (await csrfRes.json()) as { csrfToken: string }
  const setCookie = csrfRes.headers.get('set-cookie') || ''
  const csrfCookie = setCookie.match(/fm_csrf_token[^;]*/i)?.[0] || ''

  // 2. POST credentials
  const body = new URLSearchParams({
    csrfToken: csrfJson.csrfToken,
    email,
    password,
    json: 'true',
  })
  const loginRes = await fetch(`${DEV_SERVER_URL}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      cookie: csrfCookie,
      ...(opts.ip ? { 'x-forwarded-for': opts.ip } : {}),
    },
    body: body.toString(),
    redirect: 'manual',
  })

  const loginSetCookie = loginRes.headers.get('set-cookie') || ''
  const sessionCookie = loginSetCookie.match(/fm_session[^;]+/i)?.[0] || ''
  return {
    cookieHeader: [csrfCookie, sessionCookie].filter(Boolean).join('; '),
    status: loginRes.status,
  }
}

/** Fetch with a cookie header. */
export async function fetchWithCookie(
  path: string,
  cookieHeader: string,
  opts: { method?: string; body?: unknown; headers?: Record<string, string>; ip?: string } = {}
): Promise<Response> {
  return fetch(`${DEV_SERVER_URL}${path}`, {
    method: opts.method || 'GET',
    headers: {
      cookie: cookieHeader,
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(opts.headers || {}),
      ...(opts.ip ? { 'x-forwarded-for': opts.ip } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
}

/** Wait for the dev server to be reachable (max 30s). */
export async function waitForDevServer(): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < 30000) {
    try {
      const r = await fetch(`${DEV_SERVER_URL}/api/auth/csrf`)
      if (r.ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`dev server at ${DEV_SERVER_URL} did not become ready in 30s`)
}
