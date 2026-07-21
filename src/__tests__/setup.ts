/**
 * Vitest setup — minimal, just ensures env vars are set.
 */
process.env.ENABLE_DEV_LOGIN = 'true'
process.env.ENABLE_DEV_RATE_LIMITER = 'true'
process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || 'dev-only-secret-do-not-use-in-prod'
process.env.NEXTAUTH_URL = process.env.NEXTAUTH_URL || 'http://localhost:3001'
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres@127.0.0.1:5433/feematch_dev?schema=public'
process.env.TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres@127.0.0.1:5433/feematch_test?schema=public'
