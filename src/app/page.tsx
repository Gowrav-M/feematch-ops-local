import { cookies } from 'next/headers'
import { db } from '@/lib/db'
import type { Role } from '@/lib/api'
import { App } from '@/components/app'
import { SessionBootstrap } from '@/components/session-bootstrap'

export const dynamic = 'force-dynamic'

async function readSession() {
  const c = await cookies()
  const sessionId = c.get('fm_session')?.value
  if (!sessionId) return null
  const session = await db.session.findUnique({
    where: { id: sessionId, active: true },
    include: { user: { include: { memberships: { include: { organization: true } } } }, organization: true },
  })
  if (!session || session.expiresAt < new Date()) return null
  return {
    sessionId: session.id,
    userId: session.userId,
    userName: session.user.name || session.user.email,
    userEmail: session.user.email,
    organizationId: session.organizationId,
    organizationName: session.organization.name,
    isDemo: session.organization.isDemo,
    role: session.role as Role,
    memberships: session.user.memberships
      .filter(m => m.active)
      .map(m => ({ organizationId: m.organizationId, organizationName: m.organization.name, role: m.role as Role, isDemo: m.organization.isDemo })),
  }
}

export default async function Page() {
  const session = await readSession()
  // If no valid session cookie, render a client bootstrap that calls the
  // session API (which sets the cookie) then reloads. Cookies can only be
  // set in Route Handlers, not in Server Components.
  if (!session) return <SessionBootstrap />
  return <App initialSession={session} />
}
