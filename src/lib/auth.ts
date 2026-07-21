/**
 * FeeMatch Ops — NextAuth configuration (Checkpoint 2).
 *
 * Strategy: JWT sessions (no DB Session table — Auth.js manages sessions
 * via signed cookies). Credentials provider validates email + bcrypt
 * password against the User table. On every request, `getSession()` in
 * `src/lib/session.ts` re-reads the membership from the DB so role
 * revocation is effective immediately (no 30-day staleness window).
 *
 * The JWT carries: user.id, user.email, user.name, organizationId, role.
 * `organizationId` and `role` are sourced from the user's *first active
 * membership* at login time. Org switching is handled by POST /api/session
 * which re-issues the JWT (via NextAuth's `update` callback pattern).
 */

import type { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { normalizeRole, rolePermissions } from '@/lib/permissions'
import { rateLimitLogin, getClientIp } from '@/lib/rate-limiter'

const COOKIE_SECURE = process.env.NODE_ENV === 'production'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name?: string | null
      organizationId?: string
      role?: string
    }
  }
  interface User {
    id: string
    email: string
    name?: string | null
    organizationId?: string
    role?: string
    sessionVersion?: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    userId?: string
    email?: string
    name?: string | null
    organizationId?: string
    role?: string
    sessionVersion?: number
  }
}

/**
 * Resolve the NextAuth JWT signing secret.
 *
 * Production MUST set NEXTAUTH_SECRET explicitly — there is NO hardcoded
 * fallback. In development we permit a known-weak dev secret ONLY when
 * ENABLE_DEV_LOGIN=true (so CI / production builds that forget to set the
 * secret fail loudly instead of silently shipping a known secret).
 */
function getAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_LOGIN === 'true') {
    return 'dev-only-secret-do-not-use-in-prod'
  }
  throw new Error('NEXTAUTH_SECRET is required in production. Set it in your environment.')
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 60 * 60 * 24 * 7, // 7 days — short enough for revocation to bite
  },
  jwt: {
    secret: getAuthSecret(),
  },
  cookies: {
    sessionToken: {
      name: `fm_session${COOKIE_SECURE ? '__Secure' : ''}`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: COOKIE_SECURE,
      },
    },
    callbackUrl: {
      name: `fm_callback_url${COOKIE_SECURE ? '__Secure' : ''}`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: COOKIE_SECURE,
      },
    },
    csrfToken: {
      name: `fm_csrf_token${COOKIE_SECURE ? '__Secure' : ''}`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: COOKIE_SECURE,
      },
    },
  },
  providers: [
    CredentialsProvider({
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        // Rate-limit by client IP: 5 login attempts / 15 min. Defends
        // against brute-force credential stuffing. An over-limit attempt
        // returns null — NextAuth surfaces this as a generic
        // "CredentialsSignin" error. (Rate-limiting at the authorize
        // boundary matches the spec; the [...nextauth] route handler
        // forwards to NextAuth directly without a second limiter so the
        // two cannot double-count the same attempt.)
        const headers = req?.headers as Record<string, string | string[] | undefined> | undefined
        const ip = getClientIp(headers || {})
        const email = credentials?.email?.trim().toLowerCase() || ''

        // Rate-limit login: 5 attempts per 15 min per email+IP
        const rl = await rateLimitLogin(email, ip)
        if (!rl.ok) return null

        const password = credentials?.password || ''
        if (!email || !password) return null

        const user = await db.user.findUnique({
          where: { email },
          include: { memberships: { where: { active: true }, include: { organization: true } } },
        })
        if (!user || !user.active || !user.passwordHash) return null

        const ok = await bcrypt.compare(password, user.passwordHash)
        if (!ok) return null

        // Pick the first active membership as the default organisation.
        const primary = user.memberships[0]
        if (!primary) return null

        const role = normalizeRole(primary.role)
        await db.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        })

        return {
          id: user.id,
          email: user.email,
          name: user.name || user.email,
          organizationId: primary.organizationId,
          role,
          sessionVersion: user.sessionVersion,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = user.id
        token.email = user.email
        token.name = user.name
        token.organizationId = user.organizationId
        token.role = user.role
        token.sessionVersion = (user as any).sessionVersion
      }
      // Re-validate membership on every JWT refresh (defense-in-depth).
      if (token.userId && token.organizationId) {
        const membership = await db.organizationMember.findFirst({
          where: { userId: token.userId, organizationId: token.organizationId, active: true },
          select: { role: true, user: { select: { active: true, sessionVersion: true } } },
        })
        if (!membership || !membership.user.active) {
          // Membership revoked or user deactivated — invalidate token.
          return { userId: undefined, email: undefined, name: undefined, organizationId: undefined, role: undefined, sessionVersion: undefined }
        }
        // Session-version check: if the user's password was changed or their
        // account was deactivated, the DB sessionVersion will have been
        // incremented. A mismatch means this JWT is stale → invalidate.
        if (
          typeof token.sessionVersion === 'number' &&
          typeof membership.user.sessionVersion === 'number' &&
          token.sessionVersion !== membership.user.sessionVersion
        ) {
          return { userId: undefined, email: undefined, name: undefined, organizationId: undefined, role: undefined, sessionVersion: undefined }
        }
        token.role = normalizeRole(membership.role)
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId || ''
        session.user.email = token.email || ''
        session.user.name = token.name
        session.user.organizationId = token.organizationId
        session.user.role = token.role
      }
      return session
    },
  },
  pages: {
    signIn: '/login',
  },
  // Hide the default NextAuth client-side error page noise.
  debug: false,
}

// Re-export getServerSession so callers don't need to repeat authOptions.
import { getServerSession as nextGetServerSession } from 'next-auth'
export async function getServerSession() {
  return nextGetServerSession(authOptions)
}

/** Helper: which permissions does the current session have? */
export async function getSessionPermissions() {
  const session = await getServerSession()
  const role = session?.user?.role
  if (!role) return []
  return rolePermissions(normalizeRole(role))
}
