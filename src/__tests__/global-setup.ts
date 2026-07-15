/**
 * Vitest global setup — starts a dedicated test server on port 3001 that
 * uses TEST_DATABASE_URL, and resets/seeds the test database.
 *
 * Runs ONCE before all test files. Returns a teardown that kills the server.
 *
 * Why a separate server? The auto-dev server on port 3000 is bound to the
 * DEV database (DATABASE_URL=feematch_dev). The task requires integration
 * tests to run against feematch_test. Starting a second `next dev` on port
 * 3001 with TEST_DATABASE_URL lets HTTP tests hit the test DB without
 * disturbing the dev server.
 */
import { spawn, execSync } from 'child_process'
import { writeFileSync, mkdirSync } from 'fs'

const TEST_PORT = 3001
const TEST_DB =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public'

let serverProcess: ReturnType<typeof spawn> | null = null

async function waitForServer(url: string, timeoutMs = 60000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url)
      if (r.ok || r.status === 401 || r.status === 404) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error(`test server at ${url} did not become ready in ${timeoutMs}ms`)
}

export async function setup(): Promise<void> {
  // 1. Reset & migrate the test database.
  try {
    execSync(
      `DATABASE_URL="${TEST_DB}" bunx prisma migrate reset --force --skip-generate --skip-seed`,
      { stdio: 'pipe', timeout: 90000, env: { ...process.env, DATABASE_URL: TEST_DB } }
    )
  } catch (e) {
    console.error('[global-setup] migrate reset failed:', (e as Error).message)
    throw e
  }

  // 2. Seed the test database.
  try {
    execSync(`DATABASE_URL="${TEST_DB}" bunx tsx prisma/seed.ts`, {
      stdio: 'pipe',
      timeout: 120000,
      env: { ...process.env, DATABASE_URL: TEST_DB },
    })
  } catch (e) {
    console.error('[global-setup] seed failed:', (e as Error).message)
    throw e
  }

  // 3. Start a test Next.js dev server on port 3001 bound to TEST_DB.
  //    Use a separate .next-test dist dir to avoid clashing with the dev server.
  mkdirSync('.next-test', { recursive: true })
  serverProcess = spawn(
    'bun',
    ['x', 'next', 'dev', '-p', String(TEST_PORT), '--dist-dir', '.next-test'],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: TEST_DB,
        TEST_DATABASE_URL: TEST_DB,
        NEXTAUTH_URL: `http://localhost:${TEST_PORT}`,
        NEXTAUTH_SECRET:
          process.env.NEXTAUTH_SECRET ||
          'dev-only-secret-change-in-production-please-use-openssl-rand-hex-32',
        ENABLE_DEV_LOGIN: 'true',
        NODE_ENV: 'development',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    }
  )

  const log = (chunk: Buffer) => {
    const s = chunk.toString()
    // Only log lines that look like errors or the "Ready" marker.
    if (/error|Error|ERR|Ready|✓|⨯/i.test(s)) {
      console.log(`[test-server] ${s.trimEnd()}`)
    }
  }
  serverProcess.stdout?.on('data', log)
  serverProcess.stderr?.on('data', log)

  // 4. Wait for the server to be ready.
  await waitForServer(`http://localhost:${TEST_PORT}/api/auth/csrf`, 90000)
  console.log(`[global-setup] test server ready on port ${TEST_PORT}`)

  // Expose the test server URL to tests via an env var.
  process.env.TEST_SERVER_URL = `http://localhost:${TEST_PORT}`
}

export async function teardown(): Promise<void> {
  if (serverProcess) {
    try {
      serverProcess.kill('SIGTERM')
      // Give it a moment to shut down gracefully.
      await new Promise((r) => setTimeout(r, 1000))
      if (!serverProcess.killed) {
        serverProcess.kill('SIGKILL')
      }
    } catch {
      // ignore
    }
    serverProcess = null
  }
}
