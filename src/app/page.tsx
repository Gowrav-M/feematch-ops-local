import { db } from '@/lib/db'
import { getServerSession } from '@/lib/auth'
import { normalizeRole, rolePermissions } from '@/lib/permissions'
import type { Role } from '@/lib/api'
import { App } from '@/components/app'
import { LoginScreen } from '@/components/login-screen'

export const dynamic = 'force-dynamic'

async function readSession() {
  const naSession = await getServerSession()
  if (!naSession?.user?.id || !naSession.user.email) return null

  const organizationId = (naSession.user as { organizationId?: string }).organizationId
  if (!organizationId) return null

  const user = await db.user.findUnique({
    where: { id: naSession.user.id },
    include: {
      memberships: {
        where: { active: true },
        include: { organization: true },
      },
    },
  })
  if (!user || !user.active) return null

  const currentMembership = user.memberships.find((m) => m.organizationId === organizationId)
  if (!currentMembership) return null

  const role = normalizeRole(currentMembership.role)
  return {
    sessionId: user.id,
    userId: user.id,
    userName: user.name || user.email,
    userEmail: user.email,
    organizationId: currentMembership.organizationId,
    organizationName: currentMembership.organization.name,
    isDemo: currentMembership.organization.isDemo,
    role: role as Role,
    permissions: rolePermissions(role),
    memberships: user.memberships.map((m) => ({
      organizationId: m.organizationId,
      organizationName: m.organization.name,
      role: normalizeRole(m.role) as Role,
      isDemo: m.organization.isDemo,
    })),
  }
}

export default async function Page() {
  const session = await readSession()
  if (!session) return <LoginScreen />
  return <App initialSession={session} />
}
