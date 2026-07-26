/**
 * FeeMatch Ops — Adapter Registry (Checkpoint 4A).
 *
 * Maps source types and file formats to the appropriate adapter. Also
 * provides manual-entry adapters for cash and bank transfers that don't
 * parse files — they produce CanonicalPaymentRecords directly from
 * user-supplied form data.
 */
import type { PaymentIngestionAdapter } from './adapter'
import type { SourceType, CanonicalPaymentRecord } from './canonical'
import { createEmptyRecord } from './canonical'
import { suggestMapping } from './column-mapping'
import { validateRecord } from './validation'
import { normalizeAmount, normalizeDate, normalizePhone, normalizePayerName, normalizeUtr, normalizeWhitespace } from './normalization'
import { csvAdapter } from './csv-adapter'
import { xlsxAdapter } from './xlsx-adapter'

/**
 * File-parsing adapters (CSV, XLSX).
 */
export const FILE_ADAPTERS: PaymentIngestionAdapter[] = [csvAdapter, xlsxAdapter]

/**
 * Get the file adapter that can handle this file. Returns null if no adapter
 * can handle it.
 */
export function getAdapterForFile(opts: {
  fileName: string
  mimeType: string
  buffer: Buffer
}): PaymentIngestionAdapter | null {
  for (const adapter of FILE_ADAPTERS) {
    if (adapter.detectFormat(opts)) return adapter
  }
  return null
}

/**
 * Get the adapter for a specific source type. For file-based sources (csv,
 * xlsx), returns the file adapter. For manual sources (manual_cash,
 * manual_bank), returns a manual adapter.
 */
export function getAdapterForSource(sourceType: SourceType): PaymentIngestionAdapter | null {
  switch (sourceType) {
    case 'csv':
      return csvAdapter
    case 'xlsx':
      return xlsxAdapter
    case 'bank_statement':
    case 'gateway_export':
    case 'upi_export':
      // These are file-based sources — use the file adapter that matches the file
      // (bank statements are usually CSV or XLSX)
      return null // resolved at file-detection time
    case 'manual_cash':
      return manualCashAdapter
    case 'manual_bank':
      return manualBankAdapter
    default:
      return null
  }
}

/**
 * Manual entry adapters — produce a CanonicalPaymentRecord from form data
 * rather than parsing a file. These adapters don't implement detectFormat or
 * parse (they throw if called).
 */

function createManualAdapter(sourceType: SourceType): PaymentIngestionAdapter {
  return {
    sourceType,

    detectFormat() {
      return false
    },

    async parse() {
      throw new Error(`${sourceType} adapter does not parse files — use normalizeRow directly`)
    },

    suggestColumnMapping() {
      return {}
    },

    normalizeRow(opts) {
      const { rawRow, organizationId, rowNumber, paymentSourceId } = opts
      const record = createEmptyRecord(organizationId, rowNumber, sourceType)
      record.paymentSourceId = paymentSourceId ?? null
      const warnings: string[] = []

      // Manual entry rows have canonical field names directly
      const amount = rawRow['amount'] ?? ''
      const date = rawRow['receivedAt'] ?? ''
      const utr = rawRow['utr'] ?? ''
      const reference = rawRow['externalReference'] ?? ''
      const payerName = rawRow['payerName'] ?? ''
      const payerPhone = rawRow['payerPhone'] ?? ''
      const description = rawRow['description'] ?? ''
      const sourceAccount = rawRow['sourceAccount'] ?? ''

      if (amount) {
        const { decimal, warning } = normalizeAmount(amount)
        record.amount = decimal
        if (warning) warnings.push(warning)
      }
      if (date) {
        const { date: d, warning } = normalizeDate(date)
        if (d) {
          record.receivedAt = d
          record.originalReceivedAt = date
        } else {
          warnings.push(`Invalid date "${date}" — set to now`)
        }
        if (warning) warnings.push(warning)
      }
      record.utr = normalizeUtr(utr) || null
      record.externalReference = normalizeWhitespace(reference)
      record.payerName = normalizePayerName(payerName)
      record.payerPhone = normalizePhone(payerPhone)
      if (payerPhone.trim() !== '' && !record.payerPhone) {
        warnings.push(`Malformed phone "${payerPhone}" — set to null`)
      }
      record.description = normalizeWhitespace(description)
      record.sourceAccount = normalizeWhitespace(sourceAccount)

      record.normalizationWarnings = warnings
      return record
    },

    validateRow(record) {
      return validateRecord(record)
    },
  }
}

export const manualCashAdapter: PaymentIngestionAdapter = createManualAdapter('manual_cash')
export const manualBankAdapter: PaymentIngestionAdapter = createManualAdapter('manual_bank')
