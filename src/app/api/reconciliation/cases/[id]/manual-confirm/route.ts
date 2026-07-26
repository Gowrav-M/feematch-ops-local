import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'
import { toFinancialContext, confirmPaymentMatchTx } from '@/lib/financial'
import { z } from 'zod'
import { Prisma } from '@prisma/client'

export const dynamic = 'force-dynamic'

const manualConfirmSchema = z.object({
  studentId: z.string().min(1).max(100),
  reason: z.string().max(500).optional(),
})

/**
 * POST /api/reconciliation/cases/[id]/manual-confirm
 *
 * Manually confirm a student (not from a suggested candidate). The staff
 * member searched for and selected a student manually.
 *
 * This does NOT allocate the payment — it only creates the PaymentMatch.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.confirm')
    const fctx = toFinancialContext(ctx)
    const { id } = await params
    const body = await req.json()
    const parse = manualConfirmSchema.safeParse(body)
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Invalid payload', fieldErrors: parse.error.flatten().fieldErrors as Record<string, string[]> } },
        { status: 400 },
      )
    }

    // Use the same atomic transaction as confirmCandidate but without a candidateId
    try {
      const result = await fctx.db.$transaction(async (tx) => {
        const reconciliationCase = await tx.reconciliationCase.findFirst({
          where: { id, organizationId: ctx.organizationId },
          include: { payment: true },
        })
        if (!reconciliationCase) {
          return { ok: false as const, error: { code: 'NOT_FOUND', message: 'Reconciliation case not found' } }
        }

        await tx.$executeRaw`SELECT * FROM "Payment" WHERE "id" = ${reconciliationCase.paymentId} FOR UPDATE`
        await tx.$executeRaw`SELECT * FROM "ReconciliationCase" WHERE "id" = ${id} FOR UPDATE`

        if (['confirmed', 'rejected', 'duplicate', 'unable_to_resolve'].includes(reconciliationCase.status)) {
          return { ok: false as const, error: { code: 'CASE_ALREADY_RESOLVED', message: `Case is already ${reconciliationCase.status}` } }
        }

        // Verify the student exists in the org
        const student = await tx.student.findFirst({
          where: { id: parse.data.studentId, organizationId: ctx.organizationId },
          select: { id: true, name: true },
        })
        if (!student) {
          return { ok: false as const, error: { code: 'NOT_FOUND_STUDENT', message: 'Student not found' } }
        }

        // Create the PaymentMatch via the tx-aware internal function
        const matchResult = await confirmPaymentMatchTx(tx, fctx, {
          paymentId: reconciliationCase.paymentId,
          studentId: student.id,
          note: parse.data.reason ?? `Manual confirmation via reconciliation case ${id}`,
        })
        if (!matchResult.ok) {
          return { ok: false as const, error: matchResult.error }
        }

        // Create the MatchDecision (no candidateId — manual selection)
        const decision = await tx.matchDecision.create({
          data: {
            organizationId: ctx.organizationId,
            reconciliationCaseId: id,
            paymentId: reconciliationCase.paymentId,
            selectedStudentId: student.id,
            candidateId: null, // manual — no candidate
            decisionType: 'confirm',
            actorId: ctx.userId,
            actorName: ctx.userName,
            actorRole: ctx.role,
            reason: parse.data.reason ?? null,
            ruleVersion: reconciliationCase.ruleVersion,
            auditEventId: matchResult.data.matchId,
          },
        })

        await tx.reconciliationCase.update({
          where: { id },
          data: {
            status: 'confirmed',
            resolutionType: 'confirmed',
            resolvedAt: new Date(),
            resolvedBy: ctx.userId,
          },
        })

        return { ok: true as const, decisionId: decision.id, paymentMatchId: matchResult.data.matchId }
      })

      if (!result.ok) {
        const status = result.error.code === 'CASE_ALREADY_RESOLVED' ? 409 : 422
        return NextResponse.json({ ok: false, error: result.error }, { status })
      }

      return NextResponse.json({ ok: true, data: { decisionId: result.decisionId, paymentMatchId: result.paymentMatchId } })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return NextResponse.json({ ok: false, error: { code: 'CONCURRENT_CONFLICT', message: 'Another decision was made concurrently' } }, { status: 409 })
      }
      throw e
    }
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
