import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOrganisationContext, requirePermission } from '@/lib/org-context'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reconciliation/cases/[id]/candidates/[candidateId]/evidence
 *
 * List all evidence (positive + conflicting) for a specific candidate.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; candidateId: string }> }) {
  try {
    const ctx = await requireOrganisationContext()
    requirePermission(ctx, 'reconciliation.view')
    const { id, candidateId } = await params

    const candidate = await db.matchCandidate.findFirst({
      where: { id: candidateId, reconciliationCaseId: id, organizationId: ctx.organizationId },
      include: {
        evidence: { orderBy: { weight: 'desc' } },
        student: { select: { id: true, name: true, studentCode: true } },
      },
    })

    if (!candidate) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Candidate not found' } },
        { status: 404 },
      )
    }

    const positiveEvidence = candidate.evidence.filter(e => e.positive)
    const conflictingEvidence = candidate.evidence.filter(e => !e.positive)

    return NextResponse.json({
      ok: true,
      data: {
        candidateId: candidate.id,
        studentId: candidate.studentId,
        studentName: candidate.student.name,
        studentCode: candidate.student.studentCode,
        totalScore: candidate.totalScore.toString(),
        confidenceBand: candidate.confidenceBand,
        rank: candidate.rank,
        requiresReview: candidate.requiresReview,
        positiveEvidence,
        conflictingEvidence,
        allEvidence: candidate.evidence,
      },
    })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
