/**
 * FeeMatch Ops — Duplicate Detection (Checkpoint 4A).
 *
 * Creates deterministic duplicate fingerprints and classifies candidates.
 *
 * Fingerprint = SHA-256 of (organizationId + paymentSourceId + normalized UTR/reference
 * + amount + received date (UTC, day-level) + source account).
 *
 * Classification:
 *   - exact     → same fingerprint + same amount + same date (or UTR match)
 *   - probable  → same UTR + same amount (different date within 7 days)
 *   - possible  → same amount + same payer name (no UTR match)
 *   - none      → no match
 *
 * IMPORTANT: Two different payments with the same amount alone are NOT
 * duplicates. At least two independent signals must match.
 */
import crypto from 'crypto'
import { Decimal } from '@prisma/client/runtime/library'
import type { CanonicalPaymentRecord } from './canonical'

export type DuplicateClassification = 'exact' | 'probable' | 'possible' | 'none'

export interface DuplicateMatch {
  classification: DuplicateClassification
  fingerprint: string
  matchingSignals: string[]
  existingPaymentId?: string
  existingImportRowId?: string
}

/**
 * Compute a deterministic fingerprint for a canonical record.
 *
 * The fingerprint is based on:
 *   - organizationId
 *   - paymentSourceId (or 'unknown')
 *   - normalized UTR or external reference (whichever is present)
 *   - amount (as string, 2 decimal places)
 *   - received date (UTC, day-level — YYYY-MM-DD)
 *   - source account (or 'unknown')
 */
export function computeFingerprint(record: CanonicalPaymentRecord): string {
  const parts = [
    record.organizationId,
    record.paymentSourceId ?? 'unknown',
    record.utr ?? record.externalReference ?? 'no-ref',
    record.amount.toFixed(2),
    record.receivedAt.toISOString().slice(0, 10), // YYYY-MM-DD
    record.sourceAccount ?? 'unknown',
  ]
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex')
}

/**
 * Classify whether a record is a duplicate of an existing payment.
 *
 * @param record The canonical record to check
 * @param existingPayments Array of existing payments to compare against
 *   (each has id, utr, externalReference, amount, receivedAt, payerName)
 */
export function classifyDuplicate(
  record: CanonicalPaymentRecord,
  existingPayments: Array<{
    id: string
    utr: string | null
    externalReference: string | null
    amount: Decimal | string | number
    receivedAt: Date
    payerName: string | null
  }>,
): DuplicateMatch {
  const fingerprint = computeFingerprint(record)
  const matchingSignals: string[] = []

  for (const existing of existingPayments) {
    const existingAmount = new Decimal(existing.amount.toString())
    const sameAmount = existingAmount.equals(record.amount)

    // Check UTR match
    const sameUtr = record.utr && existing.utr && record.utr === existing.utr

    // Check reference match
    const sameRef = record.externalReference && existing.externalReference &&
      record.externalReference === existing.externalReference

    // Check date proximity (within 7 days)
    const dayMs = 86400000
    const dateDiff = Math.abs(record.receivedAt.getTime() - existing.receivedAt.getTime())
    const within7Days = dateDiff <= 7 * dayMs
    const sameDay = dateDiff < dayMs

    // Check payer name match
    const samePayer = record.payerName && existing.payerName &&
      record.payerName.toLowerCase() === existing.payerName.toLowerCase()

    // ─── Exact: same UTR + same amount (or same fingerprint) ───
    if (sameUtr && sameAmount) {
      return {
        classification: 'exact',
        fingerprint,
        matchingSignals: [
          `UTR match: ${record.utr}`,
          `Amount match: ${record.amount.toFixed(2)}`,
          ...(sameDay ? ['Same day'] : [`Date diff: ${Math.round(dateDiff / dayMs)} days`]),
        ],
        existingPaymentId: existing.id,
      }
    }

    // ─── Exact: same reference + same amount + same day ───
    if (sameRef && sameAmount && sameDay) {
      return {
        classification: 'exact',
        fingerprint,
        matchingSignals: [
          `Reference match: ${record.externalReference}`,
          `Amount match: ${record.amount.toFixed(2)}`,
          'Same day',
        ],
        existingPaymentId: existing.id,
      }
    }

    // ─── Probable: same UTR + same amount (different date within 7 days) ───
    if (sameUtr && sameAmount && within7Days) {
      return {
        classification: 'probable',
        fingerprint,
        matchingSignals: [
          `UTR match: ${record.utr}`,
          `Amount match: ${record.amount.toFixed(2)}`,
          `Within 7 days (${Math.round(dateDiff / dayMs)} days apart)`,
        ],
        existingPaymentId: existing.id,
      }
    }

    // ─── Possible: same amount + same payer name (no UTR match) ───
    if (sameAmount && samePayer && !sameUtr && within7Days) {
      return {
        classification: 'possible',
        fingerprint,
        matchingSignals: [
          `Amount match: ${record.amount.toFixed(2)}`,
          `Payer name match: ${record.payerName}`,
          `Within 7 days (${Math.round(dateDiff / dayMs)} days apart)`,
        ],
        existingPaymentId: existing.id,
      }
    }

    // Collect partial signals for the "none" case
    if (sameUtr) matchingSignals.push(`UTR match with payment ${existing.id}`)
    if (sameRef) matchingSignals.push(`Reference match with payment ${existing.id}`)
    if (sameAmount && samePayer) matchingSignals.push(`Amount + payer match with payment ${existing.id}`)
  }

  return {
    classification: 'none',
    fingerprint,
    matchingSignals: [],
  }
}
