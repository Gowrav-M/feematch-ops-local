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
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    userId?: string
    email?: string
    name?: string | null
    organizationId?: string
    role?: string
  }
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 60 * 60 * 24 * 7, // 7 days — short enough for revocation to bite
  },
  jwt: {
    secret: process.env.NEXTAUTH_SECRET || 'dev-only-secret-change-in-prod',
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
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase()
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
      }
      // Re-validate membership on every JWT refresh (defense-in-depth).
      if (token.userId && token.organizationId) {
        const membership = await db.organizationMember.findFirst({
          where: { userId: token.userId, organizationId: token.organizationId, active: true },
          select: { role: true, user: { select: { active: true } } },
        })
        if (!membership || !membership.user.active) {
          // Membership revoked or user deactivated — invalidate token.
          return { ...token, organizationId: undefined, role: undefined }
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
