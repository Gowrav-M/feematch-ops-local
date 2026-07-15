import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { encode } from 'next-auth/jwt'
import { db } from '@/lib/db'
import { getServerSession } from '@/lib/auth'
import { authOptions } from '@/lib/auth'
import { normalizeRole, rolePermissions } from '@/lib/permissions'
import { switchOrganisation, UnauthorizedError, ForbiddenError } from '@/lib/org-context'
import { parseBody, switchOrgSchema, apiError } from '@/lib/validation'
import { handleApiError } from '@/lib/api-handler'
import { rateLimit, retryAfterSeconds } from '@/lib/rate-limiter'

export const dynamic = 'force-dynamic'

/**
 * GET /api/session
 *
 * Returns the current session's user, organisation, role, and active
 * memberships. 401 if unauthenticated. NEVER auto-provisions a session
 * (Critical Vulnerability C1 — fixed in Checkpoint 2).
 */
export async function GET() {
  try {

  const naSession = await getServerSession()
  if (!naSession?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  }

  const user = await db.user.findUnique({
    where: { id: naSession.user.id },
    include: {
      memberships: {
        where: { active: true },
        include: { organization: true },
      },
    },
  })
  if (!user || !user.active) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  }

  const organizationId = (naSession.user as { organizationId?: string }).organizationId
  const currentMembership = user.memberships.find((m) => m.organizationId === organizationId)
  if (!currentMembership) {
    return NextResponse.json({ error: 'no active membership' }, { status: 403 })
  }

  const role = normalizeRole(currentMembership.role)
  return NextResponse.json({
    sessionId: user.id,
    userId: user.id,
    userName: user.name || user.email,
    userEmail: user.email,
    organizationId: currentMembership.organizationId,
    organizationName: currentMembership.organization.name,
    isDemo: currentMembership.organization.isDemo,
    role,
    permissions: rolePermissions(role),
    memberships: user.memberships.map((m) => ({
      organizationId: m.organizationId,
      organizationName: m.organization.name,
      role: normalizeRole(m.role),
      isDemo: m.organization.isDemo,
    })),
  })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/**
 * POST /api/session — switch active organisation.
 *
 * Body: `{ organizationId: string }`
 *
 * Critical Fix C2: the request body NEVER contains a `role` field. The
 * role is always read from the membership record. This prevents the
 * role-escalation attack documented in the Production Readiness Audit.
 *
 * Implementation: re-encode the JWT with the new `organizationId` and
 * overwrite the session cookie. The next request will see the new org.
 */
export async function POST(req: Request) {
  try {

  const naSession = await getServerSession()
  if (!naSession?.user?.id) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  }

  const body = await req.json().catch(() => null)
  if (!body) return apiError('invalid JSON body', 400)

  const parsed = parseBody(switchOrgSchema, body)
  if (!parsed.ok) return parsed.response
  const { organizationId } = parsed.value

  // Rate-limit org switching: 10 / hour / user.
  const rlKey = `org-switch:${naSession.user.id}`
  const rl = rateLimit(rlKey, 10, 60 * 60 * 1000)
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'too many organisation switches', retryAfter: retryAfterSeconds(rl.resetAt) },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(rl.resetAt)) } }
    )
  }

  try {
    const { role } = await switchOrganisation(naSession.user.id, organizationId)

    // Fetch the user's current sessionVersion so the re-issued JWT
    // continues to be re-validated correctly after an org switch.
    const userRow = await db.user.findUnique({
      where: { id: naSession.user.id },
      select: { sessionVersion: true },
    })

    // Re-encode the JWT with the new organisation.
    const newToken = await encode({
      token: {
        userId: naSession.user.id,
        email: naSession.user.email,
        name: naSession.user.name,
        organizationId,
        role,
        sessionVersion: userRow?.sessionVersion ?? 0,
      },
      secret: authOptions.jwt?.secret as string,
      maxAge: 60 * 60 * 24 * 7,
    })

    const cookieStore = await cookies()
    const isSecure = process.env.NODE_ENV === 'production'
    const cookieName = `fm_session${isSecure ? '__Secure' : ''}`
    cookieStore.set(cookieName, newToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: isSecure,
      maxAge: 60 * 60 * 24 * 7,
    })

    return NextResponse.json({
      ok: true,
      organizationId,
      role,
      permissions: rolePermissions(role),
    })
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: 'not a member of that organization' }, { status: 403 })
    }
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
    }
    throw err
  }
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
