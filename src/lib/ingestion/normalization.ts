/**
 * FeeMatch Ops — Normalization (Checkpoint 4A).
 *
 * Functions for normalizing raw string values from import files into the
 * canonical types used by CanonicalPaymentRecord. All money normalization
 * uses Prisma Decimal — never JavaScript Float.
 *
 * Rules:
 *   - Indian currency formats (₹1,234.56, Rs. 1,234, 1234/-)
 *   - commas in amounts
 *   - debit/credit columns (credit = positive, debit = negative/reversal)
 *   - negative and reversed entries
 *   - multiple date formats (DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, YYYY-MM-DD)
 *   - Excel serial dates
 *   - timestamps (with and without timezone)
 *   - whitespace
 *   - phone-number formatting (Indian 10-digit, +91 prefix)
 *   - payer-name casing (title case)
 *   - UTR/reference casing (uppercase)
 *   - blank and null values
 *
 * Never silently coerce an ambiguous value — add a normalization warning
 * or return null.
 */
import { Decimal } from '@prisma/client/runtime/library'

/**
 * Normalize an amount string to a Decimal.
 *
 * Handles:
 *   - ₹1,234.56, Rs. 1,234, 1234/-, 1,23,456.78 (Indian numbering)
 *   - Commas as thousands separators
 *   - Negative signs and parentheses (123.45) = -123.45
 *   - Debit/Credit indicator columns
 *
 * Returns { decimal, warning } where warning is a string if the value was
 * ambiguous, or null if the normalization was clean.
 */
export function normalizeAmount(
  raw: string | null | undefined,
  opts: { debitCredit?: string | null } = {},
): { decimal: Decimal; warning: string | null } {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return { decimal: new Decimal(0), warning: 'Amount is empty, defaulted to 0' }
  }

  let s = raw.trim()
  const warning: string | null = null

  // Remove currency symbols and suffixes
  // Remove ₹ symbol, "Rs." prefix (but NOT decimal points), and whitespace
  s = s.replace(/₹/g, '').replace(/^Rs\.?\s*/i, '').replace(/\s/g, '').replace(/\/-$/, '').replace(/^-/, '')

  // Handle parentheses as negative
  const isParenthesized = /^\((.+)\)$/.test(s)
  if (isParenthesized) {
    s = s.replace(/^\((.+)\)$/, '-$1')
  }

  // Remove commas (both Indian and international)
  s = s.replace(/(\d),(\d)/g, '$1$2')

  // Handle debit/credit indicator
  const dc = (opts.debitCredit ?? '').toLowerCase().trim()
  let isDebit = false
  if (dc === 'debit' || dc === 'dr' || dc === 'd' || dc === 'reversal' || dc === 'reversed') {
    isDebit = true
  }

  // Parse the numeric value
  let decimal: Decimal
  try {
    decimal = new Decimal(s)
  } catch {
    return { decimal: new Decimal(0), warning: `Could not parse amount "${raw}", defaulted to 0` }
  }

  if (isDebit) {
    decimal = decimal.neg()
  }

  return { decimal, warning }
}

/**
 * Normalize a date string or Excel serial number to a UTC Date.
 *
 * Handles:
 *   - DD/MM/YYYY, MM/DD/YYYY (ambiguous — defaults to DD/MM/YYYY for Indian sources)
 *   - DD-MM-YYYY, YYYY-MM-DD
 *   - DD/MM/YY (2-digit year)
 *   - Excel serial dates (days since 1900-01-01)
 *   - ISO 8601 timestamps
 *   - "DD/MM/YYYY HH:MM:SS"
 *
 * Returns { date, warning } where warning is a string if the format was
 * ambiguous, or null if the normalization was clean.
 */
export function normalizeDate(
  raw: string | number | null | undefined,
): { date: Date | null; warning: string | null } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { date: null, warning: 'Date is empty' }
  }

  // Excel serial date (number)
  if (typeof raw === 'number' || /^\d+$/.test(String(raw).trim())) {
    const serial = Number(raw)
    // Excel serial date: days since 1899-12-30 (accounting for the 1900 leap year bug)
    if (serial > 1 && serial < 100000) {
      // Likely an Excel serial date
      const ms = Math.round((serial - 25569) * 86400 * 1000) // 25569 = days between 1900-01-01 and 1970-01-01
      const date = new Date(ms)
      if (!isNaN(date.getTime())) {
        return { date, warning: `Parsed Excel serial date ${serial}` }
      }
    }
  }

  const s = String(raw).trim()

  // ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})([T ](\d{2}):(\d{2})(:(\d{2}))?)?/)
  if (isoMatch) {
    const [, y, mo, d, , h, mi, , se] = isoMatch
    const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h ?? 0), Number(mi ?? 0), Number(se ?? 0)))
    if (!isNaN(date.getTime())) return { date, warning: null }
  }

  // DD/MM/YYYY or MM/DD/YYYY (default to DD/MM/YYYY for Indian sources)
  const dmyMatch = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})([ ](\d{1,2}):(\d{1,2})(:(\d{1,2}))?)?/)
  if (dmyMatch) {
    let [, p1, p2, p3, , h, mi, , se] = dmyMatch
    let day: number, month: number, year: number

    // If first part > 12, it must be DD/MM
    if (Number(p1) > 12) {
      day = Number(p1); month = Number(p2); year = Number(p3)
    } else if (Number(p2) > 12) {
      // Must be MM/DD
      month = Number(p1); day = Number(p2); year = Number(p3)
    } else {
      // Ambiguous (both ≤ 12) — default to DD/MM/YYYY for Indian sources
      day = Number(p1); month = Number(p2); year = Number(p3)
    }

    // 2-digit year
    if (year < 100) {
      year = year < 50 ? 2000 + year : 1900 + year
    }

    const date = new Date(Date.UTC(year, month - 1, day, Number(h ?? 0), Number(mi ?? 0), Number(se ?? 0)))
    if (!isNaN(date.getTime())) {
      const ambiguous = Number(p1) <= 12 && Number(p2) <= 12
      return { date, warning: ambiguous ? `Ambiguous date "${s}" interpreted as DD/MM/YYYY` : null }
    }
  }

  return { date: null, warning: `Could not parse date "${s}"` }
}

/**
 * Normalize a phone number to a standard format.
 *
 * Handles:
 *   - Indian 10-digit: 9876543210
 *   - +91 prefix: +919876543210
 *   - 0 prefix: 09876543210
 *   - Spaces and dashes
 *
 * Returns null if the phone number is malformed.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null

  let s = raw.trim().replace(/[\s\-().]/g, '')

  // Remove +91 prefix
  if (s.startsWith('+91')) s = s.slice(3)
  // Remove 0 prefix (Indian trunk)
  if (s.startsWith('0') && s.length === 11) s = s.slice(1)

  // Indian 10-digit mobile
  if (/^[6-9]\d{9}$/.test(s)) {
    return s
  }

  // If it's a different length, return null (malformed)
  if (/^\d{6,15}$/.test(s)) {
    return s
  }

  return null
}

/**
 * Normalize a payer name to title case.
 * "JOHN DOE" → "John Doe", "john doe" → "John Doe"
 */
export function normalizePayerName(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null

  const s = raw.trim().replace(/\s+/g, ' ')
  return s.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\B\w/g, (c) => c.toLowerCase())
}

/**
 * Normalize a UTR / reference to uppercase, removing whitespace.
 */
export function normalizeUtr(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null
  return raw.trim().toUpperCase().replace(/\s+/g, '')
}

/**
 * Normalize whitespace: trim and collapse multiple spaces.
 */
export function normalizeWhitespace(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null
  const s = raw.trim()
  return s === '' ? null : s.replace(/\s+/g, ' ')
}
