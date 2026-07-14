/**
 * FeeMatch Ops — Deterministic matching engine.
 *
 * Rules (weighted). Never trust a screenshot. Suggestions only — all
 * financial changes require human confirmation (accountant+ role).
 *
 * Score is a 0..100 confidence. Reasons are explainable strings with weights.
 * Conflicts are returned when evidence points away from a candidate.
 *
 * No ML model in MVP — purely deterministic, auditable rules.
 */

import { db } from '@/lib/db'
import { num } from '@/lib/api'

export interface MatchReason {
  rule: string
  weight: number       // contribution to score
  detail: string
  positive: boolean
}

export interface MatchCandidate {
  studentId: string
  studentName: string
  studentCode: string
  batchName: string | null
  branchName: string | null
  score: number
  reasons: MatchReason[]
  conflicts: MatchReason[]
  requiresReview: boolean
  openBalance: number
  suggestionId?: string
}

export interface PaymentForMatching {
  id: string
  organizationId: string
  amount: number
  payerName: string | null
  payerPhone: string | null
  utr: string | null
  reference: string | null
  paidAt: Date
  type: string
  sourceId: string | null
}

const normalizeName = (s: string | null) =>
  (s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

const normalizePhone = (s: string | null) => {
  if (!s) return ''
  let p = s.replace(/[^\d]/g, '')
  if (p.length === 12 && p.startsWith('91')) p = p.slice(2)
  if (p.length === 11 && p.startsWith('0')) p = p.slice(1)
  return p
}

/** Levenshtein-ish token overlap ratio for names (0..1). */
function nameSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeName(a).split(' ').filter(Boolean))
  const tb = new Set(normalizeName(b).split(' ').filter(Boolean))
  if (ta.size === 0 || tb.size === 0) return 0
  let common = 0
  for (const t of ta) if (tb.has(t)) common++
  return common / Math.max(ta.size, tb.size)
}

export async function generateCandidates(p: PaymentForMatching): Promise<MatchCandidate[]> {
  // Load org students with contacts, aliases, open fee instances, batch/branch.
  const students = await db.student.findMany({
    where: { organizationId: p.organizationId },
    include: {
      contacts: true,
      aliases: true,
      batch: true,
      branch: true,
      feeInstances: { where: { status: { in: ['due', 'partial', 'overdue'] } } },
    },
    take: 500,
  })

  // Repeated payer relationship: has this payer paid before (matched) for any student?
  const priorMatches = await db.paymentMatch.findMany({
    where: {
      organizationId: p.organizationId,
      status: 'confirmed',
      payment: {
        OR: [
          { payerPhone: p.payerPhone || undefined },
          { payerName: p.payerName || undefined },
        ],
      },
    },
    include: { payment: true },
  })
  const repeatedStudentIds = new Set(priorMatches.map(m => m.studentId))

  const candidates: MatchCandidate[] = []

  for (const s of students) {
    const reasons: MatchReason[] = []
    const conflicts: MatchReason[] = []
    let score = 0

    // ── Rule 1: Exact UTR match (highest) ─────────────────
    if (p.utr) {
      const priorUtr = await db.payment.findFirst({
        where: {
          organizationId: p.organizationId,
          utr: p.utr,
          status: 'matched',
        },
        include: { matches: { where: { status: 'confirmed' } } },
      })
      if (priorUtr && priorUtr.matches[0]?.studentId === s.id) {
        score += 45
        reasons.push({ rule: 'exact_utr', weight: 45, detail: `UTR ${p.utr} was previously confirmed for this student`, positive: true })
      } else if (priorUtr && priorUtr.matches[0]?.studentId !== s.id) {
        conflicts.push({ rule: 'exact_utr', weight: 45, detail: `UTR ${p.utr} was previously confirmed for a different student`, positive: false })
      }
    }

    // ── Rule 2: Gateway payment reference ─────────────────
    if (p.type === 'gateway' && p.reference) {
      const studentCodeInRef = s.studentCode.toLowerCase()
      if (p.reference.toLowerCase().includes(studentCodeInRef)) {
        score += 35
        reasons.push({ rule: 'gateway_reference', weight: 35, detail: `Gateway reference contains student code ${s.studentCode}`, positive: true })
      }
    }

    // ── Rule 3: Exact phone match ─────────────────────────
    if (p.payerPhone) {
      const pp = normalizePhone(p.payerPhone)
      const phoneMatch = s.contacts.some(c => normalizePhone(c.phone) === pp && pp.length >= 10)
      if (phoneMatch) {
        score += 30
        reasons.push({ rule: 'exact_phone', weight: 30, detail: `Payer phone matches a recorded parent contact`, positive: true })
      }
    }

    // ── Rule 4: Historical payer alias ────────────────────
    if (p.payerName) {
      const pn = normalizeName(p.payerName)
      const aliasMatch = s.aliases.some(a => normalizeName(a.aliasName) === pn)
      if (aliasMatch) {
        score += 25
        reasons.push({ rule: 'payer_alias', weight: 25, detail: `Payer name matches a historical payer alias`, positive: true })
      }
      const aliasPhoneMatch = p.payerPhone ? s.aliases.some(a => normalizePhone(a.aliasPhone) === normalizePhone(p.payerPhone)) : false
      if (aliasPhoneMatch) {
        score += 15
        reasons.push({ rule: 'alias_phone', weight: 15, detail: `Payer phone matches a historical alias phone`, positive: true })
      }
    }

    // ── Rule 5: Amount equals open instalment ─────────────
    const openTotal = s.feeInstances.reduce((sum, fi) => sum + (num(fi.amount) - num(fi.paidAmount) - num(fi.discount) - num(fi.scholarship) - num(fi.waiver)), 0)
    const exactAmountFee = s.feeInstances.find(fi => (num(fi.amount) - num(fi.paidAmount) - num(fi.discount) - num(fi.scholarship) - num(fi.waiver)) === num(p.amount))
    if (exactAmountFee) {
      score += 20
      reasons.push({ rule: 'amount_equals_instalment', weight: 20, detail: `Payment amount equals an open fee instalment of ₹${num(p.amount)}`, positive: true })
    } else if (openTotal > 0 && num(p.amount) >= openTotal) {
      score += 8
      reasons.push({ rule: 'amount_covers_balance', weight: 8, detail: `Payment covers the full open balance of ₹${openTotal}`, positive: true })
    } else if (openTotal > 0 && num(p.amount) < openTotal && num(p.amount) > 0) {
      conflicts.push({ rule: 'underpayment', weight: 6, detail: `Payment (₹${num(p.amount)}) is less than open balance (₹${openTotal}) — possible partial`, positive: false })
    }

    // ── Rule 6: Date proximity to due date ────────────────
    const nearDue = s.feeInstances.find(fi => {
      const diff = Math.abs(fi.dueDate.getTime() - p.paidAt.getTime())
      return diff < 1000 * 60 * 60 * 24 * 14 // 14 days
    })
    if (nearDue) {
      score += 8
      reasons.push({ rule: 'date_proximity', weight: 8, detail: `Payment date is within 14 days of a due date`, positive: true })
    }

    // ── Rule 7: Parent-name similarity ────────────────────
    if (p.payerName) {
      let bestSim = 0
      for (const c of s.contacts) {
        const sim = nameSimilarity(p.payerName, c.name)
        if (sim > bestSim) bestSim = sim
      }
      if (bestSim >= 0.8) {
        score += 18
        reasons.push({ rule: 'parent_name_similarity', weight: 18, detail: `Payer name strongly matches a parent contact (similarity ${Math.round(bestSim * 100)}%)`, positive: true })
      } else if (bestSim >= 0.5) {
        score += 8
        reasons.push({ rule: 'parent_name_similarity', weight: 8, detail: `Payer name partially matches a parent contact (similarity ${Math.round(bestSim * 100)}%)`, positive: true })
      } else if (bestSim > 0 && bestSim < 0.5) {
        conflicts.push({ rule: 'parent_name_similarity', weight: 5, detail: `Payer name only weakly matches a parent contact (${Math.round(bestSim * 100)}%)`, positive: false })
      }
    }

    // ── Rule 8: Student-name similarity (payer typed student name) ──
    if (p.payerName) {
      const sim = nameSimilarity(p.payerName, s.name)
      if (sim >= 0.8) {
        score += 12
        reasons.push({ rule: 'student_name_similarity', weight: 12, detail: `Payer name matches student name (similarity ${Math.round(sim * 100)}%)`, positive: true })
      }
    }

    // ── Rule 9: Repeated payer relationship ───────────────
    if (repeatedStudentIds.has(s.id)) {
      score += 15
      reasons.push({ rule: 'repeated_payer', weight: 15, detail: `This payer has previously paid for this student`, positive: true })
    }

    // ── Rule 10: Batch/branch context ─────────────────────
    // Slight boost if payment source label maps to a branch (very light)
    // (kept minimal to avoid false positives)

    if (score === 0) continue
    // Cap at 99 — never claim 100% certainty (human review always required)
    score = Math.min(99, Math.round(score))

    const requiresReview =
      score < 70 ||
      conflicts.length > 0 ||
      (p.utr ? false : true) // no UTR → always review
      || p.type === 'cash'

    candidates.push({
      studentId: s.id,
      studentName: s.name,
      studentCode: s.studentCode,
      batchName: s.batch?.name || null,
      branchName: s.branch?.name || null,
      score,
      reasons: reasons.sort((a, b) => b.weight - a.weight),
      conflicts: conflicts.sort((a, b) => b.weight - a.weight),
      requiresReview,
      openBalance: openTotal,
    })
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, 6)
}

/** Persist suggestions for a payment (idempotent: replaces pending ones). */
export async function persistSuggestions(paymentId: string, organizationId: string) {
  const payment = await db.payment.findUnique({ where: { id: paymentId } })
  if (!payment) return []
  // Supersede old pending suggestions
  await db.matchSuggestion.updateMany({
    where: { paymentId, organizationId, status: 'pending' },
    data: { status: 'superseded' },
  })
  const candidates = await generateCandidates({
    id: payment.id,
    organizationId: payment.organizationId,
    amount: num(payment.amount),
    payerName: payment.payerName,
    payerPhone: payment.payerPhone,
    utr: payment.utr,
    reference: payment.reference,
    paidAt: payment.paidAt,
    type: payment.type,
    sourceId: payment.sourceId,
  })
  const created: MatchCandidate[] = []
  for (const c of candidates) {
    const s = await db.matchSuggestion.create({
      data: {
        organizationId,
        paymentId,
        studentId: c.studentId,
        score: c.score,
        reasons: JSON.stringify(c.reasons),
        conflicts: JSON.stringify(c.conflicts),
        status: 'pending',
      },
    })
    created.push({ ...c, suggestionId: s.id })
  }
  return created
}
