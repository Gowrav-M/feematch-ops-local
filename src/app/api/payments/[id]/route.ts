import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, tenant, serialize } from '@/lib/session'
import { persistSuggestions } from '@/lib/matching'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const { id } = await params
  const payment = await db.payment.findFirst({
    where: { id, organizationId: orgId },
    include: {
      source: true,
      matches: { include: { student: { include: { batch: true, branch: true } }, allocations: { include: { feeInstance: true } } } },
      exceptions: { include: { comments: true } },
      screenshots: { include: { extracted: true } },
      bankTransactions: true,
      messageLogs: { include: { template: true } },
    },
  })
  if (!payment) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // Generate fresh suggestions (idempotent — supersedes pending)
  const suggestions = await persistSuggestions(id, orgId)

  return NextResponse.json(serialize({ payment, suggestions }))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
