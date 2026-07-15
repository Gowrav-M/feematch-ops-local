import NextAuth from 'next-auth'
import { authOptions } from '@/lib/auth'

const handler = NextAuth(authOptions)

/**
 * NextAuth catch-all route handler.
 *
 * Login rate-limiting lives inside `authOptions.callbacks`/`authorize`
 * (see `src/lib/auth.ts`) so that it applies to every credential sign-in
 * path uniformly. We intentionally do NOT add a second limiter here — a
 * second bucket would either double-count a single attempt (same key) or
 * raise the effective limit (different key), neither of which matches
 * the "5 / 15 min / IP" contract.
 */
export { handler as GET, handler as POST }
