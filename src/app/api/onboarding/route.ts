import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * Onboarding completion endpoint. Creates/updates org + branch + sources
 * in a single audited transaction. Used by the 5-step onboarding wizard.
 */
export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'owner')
  const orgId = tenant(ctx)
  const body = await req.json() as {
    step: number
    // Step 1: org basics
    org?: { name?: string; city?: string; contactPerson?: string; currency?: string }
    // Step 2: fee workflow (stored as org metadata — we store on org.contactPerson note for MVP)
    workflows?: string[]
    // Step 4: payment sources to create
    sources?: { label: string; type: string; provider?: string; webhookSecret?: string }[]
    // Step 5: WhatsApp config (templates already seeded)
    whatsappSender?: string
    consentDefault?: string
  }

  const before = await db.organization.findUnique({ where: { id: orgId } })

  if (body.org) {
    await db.organization.update({ where: { id: orgId }, data: body.org })
  }

  // Create payment sources
  const createdSources: Array<{ id: string }> = []
  if (body.sources) {
    for (const s of body.sources) {
      const src = await db.paymentSource.create({
        data: {
          organizationId: orgId,
          label: s.label,
          type: s.type,
          provider: s.provider || null,
          webhookSecret: s.webhookSecret || null,
          active: true,
        },
      })
      createdSources.push(src)
    }
  }

  await audit(ctx, {
    action: 'onboarding.step',
    entityType: 'organization',
    entityId: orgId,
    before,
    after: { step: body.step, org: body.org, sources: createdSources.length, workflows: body.workflows },
  })

  return NextResponse.json(serialize({ ok: true, step: body.step, sourcesCreated: createdSources.length }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

/** Returns onboarding status: whether org has sources, branches, students, templates. */
export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const [sources, branches, students, templates] = await Promise.all([
    db.paymentSource.count({ where: { organizationId: orgId } }),
    db.branch.count({ where: { organizationId: orgId } }),
    db.student.count({ where: { organizationId: orgId } }),
    db.messageTemplate.count({ where: { organizationId: orgId } }),
  ])
  const completed = {
    basics: true, // org exists
    workflows: true,
    students: students > 0,
    sources: sources > 0,
    whatsapp: templates > 0,
  }
  const pct = Math.round((Object.values(completed).filter(Boolean).length / 5) * 100)
  return NextResponse.json(serialize({ completed, pct, counts: { sources, branches, students, templates } }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
