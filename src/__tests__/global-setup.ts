/**
 * Vitest global setup — resets the test database and starts a dedicated
 * test server on port 3001 with TEST_DATABASE_URL.
 */
import { spawn, execSync } from 'child_process'

const TEST_PORT = 3001
const TEST_DB =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public'

let serverProcess: ReturnType<typeof spawn> | null = null

async function waitForServer(url: string, timeoutMs = 120000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
      if (r.ok || r.status === 401 || r.status === 404) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error(`Server at ${url} did not start within ${timeoutMs}ms`)
}

export async function setup(): Promise<void> {
  console.log('[global-setup] Resetting test database...')
  try {
    execSync(
      `DATABASE_URL="${TEST_DB}" bunx prisma migrate reset --force --skip-seed`,
      { stdio: 'pipe', timeout: 60000 },
    )
    execSync(
      `DATABASE_URL="${TEST_DB}" bunx prisma db seed`,
      { stdio: 'pipe', timeout: 60000 },
    )
    console.log('[global-setup] Test database reset and seeded.')
  } catch (e) {
    console.error('[global-setup] DB reset failed:', e)
    throw e
  }

  console.log(`[global-setup] Starting test server on port ${TEST_PORT}...`)
  serverProcess = spawn(
    'bun',
    ['run', 'dev', '--', '-p', String(TEST_PORT)],
    {
      env: {
        ...process.env,
        DATABASE_URL: TEST_DB,
        TEST_DATABASE_URL: TEST_DB,
        NODE_ENV: 'development',
        ENABLE_DEV_LOGIN: 'true',
        ENABLE_DEV_RATE_LIMITER: 'true',
        NEXTAUTH_SECRET: 'dev-only-secret-do-not-use-in-prod',
        NEXTAUTH_URL: `http://localhost:${TEST_PORT}`,
        PORT: String(TEST_PORT),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    },
  )

  const log = (chunk: Buffer) => {
    const s = chunk.toString()
    if (/error|Error|ERR|Ready|✓|⨯/i.test(s)) {
      console.log(`[test-server] ${s.trimEnd()}`)
    }
  }
  serverProcess.stdout?.on('data', log)
  serverProcess.stderr?.on('data', log)

  await waitForServer(`http://localhost:${TEST_PORT}/api/auth/csrf`, 120000)
  console.log(`[global-setup] test server ready on port ${TEST_PORT}`)
  process.env.TEST_SERVER_URL = `http://localhost:${TEST_PORT}`
}

export async function teardown(): Promise<void> {
  if (serverProcess) {
    try {
      serverProcess.kill('SIGTERM')
      await new Promise((r) => setTimeout(r, 1000))
      if (!serverProcess.killed) serverProcess.kill('SIGKILL')
    } catch {}
    serverProcess = null
  }
}
