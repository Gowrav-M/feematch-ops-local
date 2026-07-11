import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { cookies } from 'next/headers'
import type { Role } from '@/lib/api'

export const dynamic = 'force-dynamic'

async function setSessionCookie(sessionId: string) {
  const c = await cookies()
  c.set('fm_session', sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 30,
    path: '/',
  })
}

async function provisionDemoSession(): Promise<string> {
  const user = await db.user.findUnique({ where: { email: 'owner@demo.feematch.in' } })
  if (!user) throw new Error('Demo user not seeded')
  const org = await db.organization.findUnique({ where: { id: 'org_demo_brightminds' } })
  if (!org) throw new Error('Demo org not seeded')
  const session = await db.session.create({
    data: {
      userId: user.id,
      organizationId: org.id,
      role: 'owner' as Role,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
    },
  })
  await setSessionCookie(session.id)
  return session.id
}

export async function GET() {
  const c = await cookies()
  let sessionId = c.get('fm_session')?.value
  let session = sessionId
    ? await db.session.findUnique({
        where: { id: sessionId, active: true },
        include: { user: { include: { memberships: { include: { organization: true } } } }, organization: true },
      })
    : null
  if (!session || session.expiresAt < new Date()) {
    sessionId = await provisionDemoSession()
    session = await db.session.findUnique({
      where: { id: sessionId },
      include: { user: { include: { memberships: { include: { organization: true } } } }, organization: true },
    })
  }
  if (!session) return NextResponse.json({ error: 'no session' }, { status: 500 })

  return NextResponse.json({
    sessionId: session.id,
    userId: session.userId,
    userName: session.user.name || session.user.email,
    userEmail: session.user.email,
    organizationId: session.organizationId,
    organizationName: session.organization.name,
    isDemo: session.organization.isDemo,
    role: session.role,
    memberships: session.user.memberships
      .filter(m => m.active)
      .map(m => ({
        organizationId: m.organizationId,
        organizationName: m.organization.name,
        role: m.role,
        isDemo: m.organization.isDemo,
      })),
  })
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const c = await cookies()
  const currentId = c.get('fm_session')?.value
  const current = currentId ? await db.session.findUnique({ where: { id: currentId } }) : null
  if (!current) return NextResponse.json({ error: 'no session' }, { status: 401 })

  const { organizationId, role } = body as { organizationId?: string; role?: Role }
  const userId = current.userId
  const targetOrgId = organizationId || current.organizationId
  const targetRole = role || current.role

  const membership = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: targetOrgId, userId } },
  })
  if (!membership || !membership.active) {
    return NextResponse.json({ error: 'not a member of that organization' }, { status: 403 })
  }
  const session = await db.session.create({
    data: {
      userId,
      organizationId: targetOrgId,
      role: targetRole,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
    },
  })
  await db.session.update({ where: { id: current.id }, data: { active: false } })
  await setSessionCookie(session.id)
  return NextResponse.json({ ok: true })
}
