/**
 * Vitest per-file setup.
 *
 * The global setup (src/__tests__/global-setup.ts) handles DB reset, seed,
 * and test-server startup once for the whole run. This per-file setup is
 * intentionally minimal — it just confirms the test server is reachable.
 */
import { beforeAll } from 'vitest'

beforeAll(async () => {
  // The global setup sets TEST_SERVER_URL. If it's not set, tests will
  // fall back to the dev server URL in test-helpers.
  const url = process.env.TEST_SERVER_URL || 'http://localhost:3001'
  // Best-effort reachability check — don't fail the whole suite if the
  // server is slow to respond (individual tests will fail with a clear
  // error if it's truly down).
  try {
    await fetch(`${url}/api/auth/csrf`, { signal: AbortSignal.timeout(5000) })
  } catch {
    // ignore — tests will fail loudly if the server is actually down
  }
})
