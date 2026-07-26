/**
 * FeeMatch Ops — Matching Normalization (Checkpoint 4B).
 *
 * Normalizes comparison values WITHOUT modifying the original records.
 * The original text is always preserved for evidence display.
 *
 * Normalizations:
 *   - whitespace normalization (trim, collapse multiple spaces)
 *   - punctuation removal for comparisons
 *   - Unicode normalization (NFC)
 *   - case-insensitive comparison (lowercase)
 *   - Indian phone normalization (10-digit, strip +91/0 prefix)
 *   - country-code removal where valid
 *   - student-code normalization (uppercase, remove whitespace)
 *   - common payer-name formatting differences
 *     - initials expansion (R. Kumar → R Kumar)
 *     - reordered names (Kumar, Raj → Raj Kumar)
 *     - honorific removal (Mr, Mrs, Ms, Dr, Shri, Smt)
 *   - bank-description tokenization (split on whitespace + delimiters)
 *   - UPI payer-handle tokenization (extract handle from VPA)
 *
 * CRITICAL: Never silently merge two students merely because names are
 * similar. Name similarity is a weak signal, not a confirmation.
 */
// Unicode NFC normalization for consistent string comparison.
function toNFC(s: string): string {
  return s.normalize('NFC')
}

/**
 * Normalize whitespace: trim + collapse multiple spaces into one.
 */
export function normalizeWhitespace(s: string | null): string {
  if (!s) return ''
  return toNFC(s).trim().replace(/\s+/g, ' ')
}

/**
 * Normalize a name for comparison:
 *   - Unicode NFC
 *   - lowercase
 *   - remove punctuation (keep letters, digits, spaces)
 *   - collapse whitespace
 *   - trim
 *
 * Does NOT modify the original record.
 */
export function normalizeNameForComparison(s: string | null): string {
  if (!s) return ''
  return toNFC(s)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Remove common Indian honorifics from a name.
 * Mr, Mrs, Ms, Dr, Shri, Smt, Sri, Ku, Late
 */
export function removeHonorifics(s: string | null): string {
  if (!s) return ''
  const honorifics = /^(mr|mrs|ms|dr|shri|smt|sri|ku|late)\.?\s+/i
  let result = s.trim()
  while (honorifics.test(result)) {
    result = result.replace(honorifics, '')
  }
  return result.trim()
}

/**
 * Expand initials: "R. Kumar" → "R Kumar", "R.K." → "R K"
 */
export function expandInitials(s: string | null): string {
  if (!s) return ''
  return s.replace(/([A-Z])\./g, '$1')
}

/**
 * Reorder "Last, First" → "First Last"
 */
export function reorderLastCommaFirst(s: string | null): string {
  if (!s) return ''
  const trimmed = s.trim()
  const match = trimmed.match(/^([^,]+),\s*(.+)$/)
  if (match) {
    return `${match[2].trim()} ${match[1].trim()}`.trim()
  }
  return trimmed
}

/**
 * Full name normalization for comparison: honorific removal + initial
 * expansion + reorder + lowercase + punctuation removal + whitespace collapse.
 */
export function normalizePayerName(s: string | null): string {
  if (!s) return ''
  let result = s
  result = removeHonorifics(result)
  result = expandInitials(result)
  result = reorderLastCommaFirst(result)
  result = normalizeNameForComparison(result)
  return result
}

/**
 * Normalize an Indian phone number for comparison:
 *   - strip all non-digits
 *   - remove +91 prefix (Indian country code)
 *   - remove leading 0 (Indian trunk)
 *   - return 10-digit number, or empty string if not 10 digits
 */
export function normalizePhoneForComparison(s: string | null): string {
  if (!s) return ''
  let p = s.replace(/[^\d]/g, '')
  if (p.length === 12 && p.startsWith('91')) p = p.slice(2)
  if (p.length === 11 && p.startsWith('0')) p = p.slice(1)
  if (p.length === 10 && /^[6-9]\d{9}$/.test(p)) return p
  // Return whatever we have for non-standard formats (still comparable)
  return p
}

/**
 * Normalize a student code: uppercase + remove whitespace.
 */
export function normalizeStudentCode(s: string | null): string {
  if (!s) return ''
  return s.toUpperCase().replace(/\s+/g, '')
}

/**
 * Tokenize a bank description / narration for comparison.
 * Splits on whitespace and common delimiters, returns lowercase tokens.
 */
export function tokenizeDescription(s: string | null): string[] {
  if (!s) return []
  return toNFC(s)
    .toLowerCase()
    .split(/[\s,;|/\\\-]+/)
    .map(t => t.replace(/[^a-z0-9]/g, ''))
    .filter(t => t.length > 0)
}

/**
 * Extract the UPI handle (VPA) from a description or source account.
 * e.g. "john@okhdfcbank" → "john@okhdfcbank"
 * e.g. "Paid via UPI to john@okhdfcbank" → "john@okhdfcbank"
 */
export function extractUpiHandle(s: string | null): string | null {
  if (!s) return null
  const match = s.match(/([a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9]{3,})/)
  return match ? match[1].toLowerCase() : null
}

/**
 * Extract a student code from a description.
 * Looks for common patterns like "SC-123", "STU456", "ROLL 789".
 */
export function extractStudentCodeFromDescription(s: string | null): string | null {
  if (!s) return null
  // Match patterns like SC-123, STU456, ROLL 789, ID 123
  const match = s.match(/(?:SC|STU|ROLL|ID|STUDENT)[\s\-:]*(\w+)/i)
  if (match) {
    return normalizeStudentCode(match[0])
  }
  return null
}

/**
 * Token overlap ratio for name similarity (0..1).
 * Returns the Jaccard similarity of the token sets.
 */
export function nameTokenOverlap(a: string, b: string): number {
  const ta = new Set(normalizePayerName(a).split(' ').filter(Boolean))
  const tb = new Set(normalizePayerName(b).split(' ').filter(Boolean))
  if (ta.size === 0 || tb.size === 0) return 0
  let intersection = 0
  for (const t of ta) if (tb.has(t)) intersection++
  const union = ta.size + tb.size - intersection
  return union === 0 ? 0 : intersection / union
}
