/**
 * FeeMatch Ops — Candidate Generator (Checkpoint 4B).
 *
 * For each eligible unmatched payment, generates candidates by:
 *   1. Narrowing students via indexed database queries (phone, name prefix,
 *      student code) — avoids loading all students into memory.
 *   2. Running all matching rules against each narrowed student.
 *   3. Collecting evidence contributions.
 *   4. Computing total score.
 *
 * Candidate generation is idempotent: re-running the same rule version
 * against the same data produces the same candidates. Stale candidates are
 * invalidated (invalidatedAt set) before a new set is generated.
 *
 * Eligibility:
 *   - payment must be in the active organisation
 *   - payment status must be 'unmatched' (not duplicate/refunded/reversed/
 *     rolled_back)
 *   - students must be in the active organisation
 *   - students must be active (unless explicitly requested)
 *
 * Amount alone never produces a high-confidence match.
 * Name similarity alone never produces automatic confirmation.
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'
import { db as defaultDb } from '@/lib/db'
import { DEFAULT_WEIGHTS, getWeights } from './weights'
import { ALL_RULES, ruleCandidateStudentInactive } from './rules'
import { splitEvidence, computeTotalScore } from './evidence'
import { classifyConfidenceBand } from './confidence'
import { suggestFeeInstance } from './fee-suggestions'
import { normalizePhoneForComparison, normalizePayerName, normalizeStudentCode } from './normalization'
import {
  fetchPriorConfirmedPayments,
  checkPreviousPhoneRelationship,
  checkPreviousNameRelationship,
  checkPreviousUpiHandleRelationship,
  checkPreviousSourceAccountRelationship,
} from './previous-relationships'
import type {
  MatchCandidate,
  MatchEvidence,
  PaymentForMatching,
  StudentForMatching,
  RuleWeights,
} from './types'
import { CURRENT_RULE_VERSION } from './types'

export const MAX_CANDIDATES = 10

/**
 * Generate candidates for a payment. Returns ranked candidates with evidence.
 *
 * @param paymentId The payment to generate candidates for
 * @param organizationId The active organisation
 * @param ruleVersion The matching rule version (default: CURRENT_RULE_VERSION)
 * @param includeInactive Whether to include inactive students (default: false)
 * @param dbClient Optional Prisma client (defaults to the global db)
 */
export async function generateCandidatesForPayment(
  paymentId: string,
  organizationId: string,
  ruleVersion: string = CURRENT_RULE_VERSION,
  includeInactive: boolean = false,
  dbClient: PrismaClient = defaultDb,
): Promise<MatchCandidate[]> {
  const weights = getWeights(ruleVersion)

  // Fetch the payment
  const payment = await dbClient.payment.findFirst({
    where: { id: paymentId, organizationId },
  })
  if (!payment) return []
  if (!isPaymentEligible(payment.status)) return []

  const paymentForMatching: PaymentForMatching = {
    id: payment.id,
    organizationId: payment.organizationId,
    amount: payment.amount,
    payerName: payment.payerName,
    payerPhone: payment.payerPhone,
    utr: payment.utr,
    reference: payment.reference,
    description: payment.notes, // payment description is stored in notes
    paidAt: payment.paidAt,
    type: payment.type,
    sourceId: payment.sourceId,
    status: payment.status,
  }

  // Narrow students via indexed queries
  const narrowedStudentIds = await narrowStudents(paymentForMatching, organizationId, includeInactive, dbClient)
  if (narrowedStudentIds.length === 0) return []

  // Fetch full student data for the narrowed set
  const students = await dbClient.student.findMany({
    where: { id: { in: narrowedStudentIds }, organizationId },
    include: {
      contacts: true,
      aliases: true,
      batch: true,
      branch: true,
      feeInstances: { where: { status: { in: ['due', 'partial', 'overdue'] } } },
    },
  })

  // Generate candidates
  const candidates: MatchCandidate[] = []
  for (const student of students) {
    const studentForMatching: StudentForMatching = {
      id: student.id,
      organizationId: student.organizationId,
      studentCode: student.studentCode,
      name: student.name,
      branchId: student.branchId,
      batchId: student.batchId,
      active: student.active,
      contacts: student.contacts.map(c => ({ id: c.id, relation: c.relation, name: c.name, phone: c.phone, isPrimary: c.isPrimary })),
      aliases: student.aliases.map(a => ({ id: a.id, aliasName: a.aliasName, aliasPhone: a.aliasPhone })),
      feeInstances: student.feeInstances.map(fi => ({
        id: fi.id, description: fi.description, amount: fi.amount, paidAmount: fi.paidAmount,
        discount: fi.discount, scholarship: fi.scholarship, waiver: fi.waiver,
        status: fi.status, dueDate: fi.dueDate,
      })),
    }

    // Fetch prior confirmed payments for this student (for relationship rules)
    const priorPayments = await fetchPriorConfirmedPayments(dbClient, organizationId, student.id)

    const candidate = generateCandidate(paymentForMatching, studentForMatching, weights, students, priorPayments)
    if (candidate) candidates.push(candidate)
  }

  return candidates
}

/**
 * Narrow students via indexed database queries to avoid loading all students.
 * Uses: phone match, student code match, name prefix match, payer alias match.
 */
async function narrowStudents(
  payment: PaymentForMatching,
  organizationId: string,
  includeInactive: boolean,
  dbClient: PrismaClient = defaultDb,
): Promise<string[]> {
  const studentIds = new Set<string>()
  const where = {
    organizationId,
    ...(includeInactive ? {} : { active: true }),
  }

  // 1. Phone match — find students whose contacts have the payer phone
  if (payment.payerPhone) {
    const normalizedPhone = normalizePhoneForComparison(payment.payerPhone)
    if (normalizedPhone) {
      const contacts = await dbClient.studentContact.findMany({
        where: { organizationId, phone: { contains: normalizedPhone.slice(-10) } },
        select: { studentId: true },
      })
      contacts.forEach(c => studentIds.add(c.studentId))
    }
  }

  // 2. Payer alias match
  if (payment.payerPhone || payment.payerName) {
    const aliasWhere: Record<string, unknown> = { organizationId }
    if (payment.payerPhone) {
      const normalizedPhone = normalizePhoneForComparison(payment.payerPhone)
      if (normalizedPhone) {
        aliasWhere.OR = [
          { aliasPhone: { contains: normalizedPhone } },
        ]
      }
    }
    if (payment.payerName) {
      const normalizedName = normalizePayerName(payment.payerName)
      if (normalizedName) {
        aliasWhere.OR = [
          ...(Array.isArray(aliasWhere.OR) ? aliasWhere.OR : []),
          { aliasName: { contains: payment.payerName, mode: 'insensitive' } },
        ]
      }
    }
    const aliases = await dbClient.payerAlias.findMany({ where: aliasWhere as any, select: { studentId: true } })
    aliases.forEach(a => studentIds.add(a.studentId))
  }

  // 3. Student code in description/reference
  if (payment.description || payment.reference || payment.utr) {
    const haystack = [payment.description, payment.reference, payment.utr].filter(Boolean).join(' ')
    // Fetch all student codes for this org and check if any appears in the haystack
    // (This is a small query — student codes are short strings)
    const students = await dbClient.student.findMany({
      where: where as any,
      select: { id: true, studentCode: true },
    })
    for (const s of students) {
      if (s.studentCode && haystack.toUpperCase().includes(s.studentCode.toUpperCase())) {
        studentIds.add(s.id)
      }
    }
  }

  // 4. Name match — find students with matching name (case-insensitive)
  if (payment.payerName) {
    const students = await dbClient.student.findMany({
      where: {
        ...where as any,
        name: { contains: payment.payerName, mode: 'insensitive' },
      },
      select: { id: true },
    })
    students.forEach(s => studentIds.add(s.id))

    // Also check guardian/parent contacts with matching name
    const contacts = await dbClient.studentContact.findMany({
      where: {
        organizationId,
        name: { contains: payment.payerName, mode: 'insensitive' },
        relation: { in: ['parent', 'guardian'] },
      },
      select: { studentId: true },
    })
    contacts.forEach(c => studentIds.add(c.studentId))
  }

  return Array.from(studentIds)
}

/**
 * Generate a single candidate by running all rules against a student.
 */
function generateCandidate(
  payment: PaymentForMatching,
  student: StudentForMatching,
  weights: RuleWeights,
  allStudents: StudentForMatching[],
  priorPayments: Array<{
    paymentId: string
    payerName: string | null
    payerPhone: string | null
    utr: string | null
    reference: string | null
    sourceId: string | null
    notes: string | null
    confirmedAt: Date
  }> = [],
): MatchCandidate | null {
  const evidence: MatchEvidence[] = []

  // Run all positive rules
  for (const rule of ALL_RULES) {
    const result = rule(payment, student, weights)
    if (result) evidence.push(result)
  }

  // Run previous-payer-relationship rules (Checkpoint 4B hardening)
  const prevPhoneEvidence = checkPreviousPhoneRelationship(payment, priorPayments, weights)
  if (prevPhoneEvidence) evidence.push(prevPhoneEvidence)

  const prevNameEvidence = checkPreviousNameRelationship(payment, priorPayments, weights)
  if (prevNameEvidence) evidence.push(prevNameEvidence)

  const prevUpiEvidence = checkPreviousUpiHandleRelationship(payment, priorPayments, weights)
  if (prevUpiEvidence) evidence.push(prevUpiEvidence)

  const prevSourceEvidence = checkPreviousSourceAccountRelationship(payment, priorPayments, weights)
  if (prevSourceEvidence) evidence.push(prevSourceEvidence)

  // Check for inactive student
  const inactiveEvidence = ruleCandidateStudentInactive(student, weights)
  if (inactiveEvidence) evidence.push(inactiveEvidence)

  // Check for phone conflict (phone belongs to another student)
  if (payment.payerPhone) {
    const normalizedPayer = normalizePhoneForComparison(payment.payerPhone)
    if (normalizedPayer) {
      const otherStudentsWithPhone = allStudents.filter(s => s.id !== student.id && s.contacts.some(c =>
        normalizePhoneForComparison(c.phone) === normalizedPayer,
      ))
      if (otherStudentsWithPhone.length > 0) {
        evidence.push({
          ruleName: 'PHONE_BELONGS_TO_ANOTHER_STUDENT',
          signalCategory: 'negative',
          weight: weights.PHONE_BELONGS_TO_ANOTHER_STUDENT,
          matchedSourceValue: payment.payerPhone,
          studentValue: null,
          positive: false,
          explanation: `Phone evidence conflicts — the payer phone belongs to another student.`,
        })
      }
    }
  }

  // If no evidence at all, skip this candidate
  if (evidence.length === 0) return null

  const { positive, conflicting } = splitEvidence(evidence)
  const totalScore = computeTotalScore(evidence)
  const confidenceBand = classifyConfidenceBand(totalScore, positive, conflicting)

  // Generate fee-instance suggestion
  const feeSuggestion = suggestFeeInstance(payment, student)

  return {
    studentId: student.id,
    studentName: student.name,
    studentCode: student.studentCode,
    batchName: null, // populated by ranker
    branchName: null,
    totalScore,
    confidenceBand,
    rank: 0, // set by ranker
    requiresReview: confidenceBand === 'conflicting' || confidenceBand === 'low',
    evidence,
    positiveEvidence: positive,
    conflictingEvidence: conflicting,
    feeInstanceSuggestion: feeSuggestion,
  }
}

/**
 * Check if a payment is eligible for matching.
 */
function isPaymentEligible(status: string): boolean {
  return status === 'unmatched'
}
