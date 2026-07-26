/**
 * FeeMatch Ops — Column Mapping Aliases (Checkpoint 4A).
 *
 * Header aliases for automatic column mapping suggestions. Each canonical
 * field has a list of aliases that are matched case-insensitively against
 * the source file's headers.
 *
 * The aliases are drawn from common Indian banking, UPI, and gateway export
 * formats (HDFC, ICICI, SBI, Razorpay, Cashfree, PhonePe, Google Pay, etc.).
 */
import type { CanonicalField } from './canonical'

/**
 * Aliases for each canonical field, listed in order of confidence.
 * The first match wins.
 */
export const COLUMN_ALIASES: Record<CanonicalField, string[]> = {
  externalReference: [
    'reference',
    'reference no',
    'reference number',
    'ref no',
    'ref number',
    'txn ref',
    'transaction ref',
    'bank reference',
    'bank ref',
    'rrn',
    'retrieval reference number',
    'gateway reference',
    'order id',
    'order reference',
  ],
  utr: [
    'utr',
    'utr no',
    'utr number',
    'transaction id',
    'txn id',
    'transaction reference',
    'txn ref no',
    'neft utr',
    'rtgs utr',
    'imps utr',
    'upi ref',
    'upi ref no',
    'upi transaction id',
    'pg reference',
  ],
  payerName: [
    'payer name',
    'payer',
    'remitter name',
    'remitter',
    'sender name',
    'sender',
    'depositor name',
    'depositor',
    'from name',
    'from',
    'customer name',
    'customer',
    'name',
    'student name',
    'parent name',
    'guardian name',
  ],
  payerPhone: [
    'payer phone',
    'payer mobile',
    'payer contact',
    'remitter phone',
    'remitter mobile',
    'sender phone',
    'sender mobile',
    'depositor phone',
    'depositor mobile',
    'from phone',
    'from mobile',
    'customer phone',
    'customer mobile',
    'mobile',
    'phone',
    'contact',
    'mobile no',
    'phone no',
    'contact no',
  ],
  amount: [
    'amount',
    'credit',
    'credit amount',
    'deposit',
    'deposit amount',
    'received amount',
    'received',
    'transaction amount',
    'txn amount',
    'value',
    'value (inr)',
    'amount (inr)',
    'credit (inr)',
    'paid amount',
    'collected amount',
  ],
  receivedAt: [
    'date',
    'transaction date',
    'txn date',
    'value date',
    'received at',
    'received date',
    'payment date',
    'paid date',
    'settlement date',
    'timestamp',
    'time',
    'date & time',
    'datetime',
  ],
  description: [
    'description',
    'desc',
    'narration',
    'narration details',
    'particulars',
    'details',
    'remarks',
    'note',
    'notes',
    'transaction details',
    'txn details',
    'purpose',
  ],
  sourceAccount: [
    'source account',
    'account',
    'account no',
    'account number',
    'account id',
    'bank account',
    'from account',
    'debit account',
    'source',
    'source id',
    'upi id',
    'vpa',
    'virtual payment address',
  ],
  paymentStatus: [
    'status',
    'payment status',
    'txn status',
    'transaction status',
    'state',
    'result',
  ],
}

/**
 * Normalize a header string for matching: lowercase, trim, collapse spaces.
 */
export function normalizeHeader(header: string): string {
  return header.toLowerCase().trim().replace(/\s+/g, ' ')
}

/**
 * Suggest a column mapping based on the given headers.
 * Returns a mapping of source column (original case) → canonical field.
 * Only includes confident matches (exact alias match).
 */
export function suggestMapping(headers: string[]): Record<string, CanonicalField> {
  const mapping: Record<string, CanonicalField> = {}
  const usedFields = new Set<CanonicalField>()

  // First pass: exact alias matches.
  for (const header of headers) {
    const normalized = normalizeHeader(header)
    for (const field of Object.keys(COLUMN_ALIASES) as CanonicalField[]) {
      if (usedFields.has(field)) continue
      const aliases = COLUMN_ALIASES[field]
      if (aliases.includes(normalized)) {
        mapping[header] = field
        usedFields.add(field)
        break
      }
    }
  }

  // Second pass: substring matches (less confident, only if no exact match).
  for (const header of headers) {
    const normalized = normalizeHeader(header)
    for (const field of Object.keys(COLUMN_ALIASES) as CanonicalField[]) {
      if (usedFields.has(field)) continue
      if (mapping[header]) continue
      const aliases = COLUMN_ALIASES[field]
      for (const alias of aliases) {
        if (normalized.includes(alias) || alias.includes(normalized)) {
          mapping[header] = field
          usedFields.add(field)
          break
        }
      }
    }
  }

  return mapping
}
