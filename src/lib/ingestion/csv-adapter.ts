/**
 * FeeMatch Ops — CSV Ingestion Adapter (Checkpoint 4A).
 *
 * Parses CSV files into raw rows, suggests column mappings, normalizes rows
 * into CanonicalPaymentRecord, and validates them.
 *
 * File security:
 *   - CSV formula-injection detection (=, +, -, @ prefixes)
 *   - row count limit (MAX_IMPORT_ROWS)
 *   - column count limit (MAX_IMPORT_COLUMNS)
 *   - HTML-renamed-as-CSV rejection (handled in file-security.ts)
 */
import { Decimal } from '@prisma/client/runtime/library'
import type { PaymentIngestionAdapter, RawRow, ParsedFile, ValidationResult, ValidationIssue } from './adapter'
import type { CanonicalPaymentRecord, ColumnMapping } from './canonical'
import { createEmptyRecord } from './canonical'
import { suggestMapping } from './column-mapping'
import { normalizeAmount, normalizeDate, normalizePhone, normalizePayerName, normalizeUtr, normalizeWhitespace } from './normalization'
import { MAX_IMPORT_ROWS, MAX_IMPORT_COLUMNS, hasCsvFormulaInjection } from './file-security'
import { validateRecord } from './validation'

/**
 * Parse CSV text into raw rows. Handles quoted fields, escaped quotes,
 * and different delimiters (comma, semicolon, tab).
 */
export function parseCsv(text: string): { headers: string[]; rows: RawRow[]; warnings: string[] } {
  const warnings: string[] = []

  // Detect delimiter (comma, semicolon, or tab) from the first non-empty line
  const firstLine = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? ''
  let delimiter = ','
  const semicolonCount = (firstLine.match(/;/g) ?? []).length
  const tabCount = (firstLine.match(/\t/g) ?? []).length
  const commaCount = (firstLine.match(/,/g) ?? []).length
  if (semicolonCount > commaCount && semicolonCount > tabCount) delimiter = ';'
  else if (tabCount > commaCount && tabCount > semicolonCount) delimiter = '\t'

  // Parse rows using a simple state machine that handles quoted fields
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          currentField += '"'
          i += 2
          continue
        } else {
          inQuotes = false
          i++
          continue
        }
      } else {
        currentField += char
        i++
        continue
      }
    } else {
      if (char === '"') {
        inQuotes = true
        i++
        continue
      } else if (char === delimiter) {
        currentRow.push(currentField)
        currentField = ''
        i++
        continue
      } else if (char === '\r') {
        // Handle \r\n
        i++
        continue
      } else if (char === '\n') {
        currentRow.push(currentField)
        currentField = ''
        rows.push(currentRow)
        currentRow = []
        i++
        continue
      } else {
        currentField += char
        i++
        continue
      }
    }
  }

  // Push the last field/row if there's pending data
  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  if (rows.length === 0) {
    return { headers: [], rows: [], warnings: ['CSV file is empty'] }
  }

  // First row is headers
  const headers = rows[0].map((h) => h.trim())

  // Check column count
  if (headers.length > MAX_IMPORT_COLUMNS) {
    return { headers: [], rows: [], warnings: [`Column count ${headers.length} exceeds limit ${MAX_IMPORT_COLUMNS}`] }
  }

  // Check row count
  const dataRows = rows.slice(1).filter((r) => r.some((c) => c.trim() !== ''))
  if (dataRows.length > MAX_IMPORT_ROWS) {
    warnings.push(`Row count ${dataRows.length} exceeds limit ${MAX_IMPORT_ROWS} — only first ${MAX_IMPORT_ROWS} rows will be processed`)
  }

  const limitedRows = dataRows.slice(0, MAX_IMPORT_ROWS)

  // Check for formula injection in any cell
  for (const row of limitedRows) {
    for (const cell of row) {
      if (hasCsvFormulaInjection(cell)) {
        warnings.push(`CSV formula injection detected in cell "${cell.slice(0, 50)}" — value will be escaped in error report`)
      }
    }
  }

  // Convert to RawRow[]
  const rawRows: RawRow[] = limitedRows.map((row) => {
    const obj: RawRow = {}
    headers.forEach((h, i) => {
      obj[h] = (row[i] ?? '').trim()
    })
    return obj
  })

  return { headers, rows: rawRows, warnings }
}

export const csvAdapter: PaymentIngestionAdapter = {
  sourceType: 'csv',

  detectFormat(opts) {
    // CSV is the fallback format — detect by extension and content type
    const lowerName = opts.fileName.toLowerCase()
    if (lowerName.endsWith('.csv')) return true
    if (opts.mimeType === 'text/csv' || opts.mimeType === 'application/csv' || opts.mimeType === 'text/plain') {
      // Make sure it's not XLSX (which can also have these MIME types sometimes)
      if (opts.buffer.length >= 4 && opts.buffer[0] === 0x50 && opts.buffer[1] === 0x4B) return false
      return true
    }
    return false
  },

  async parse(opts) {
    const text = opts.buffer.toString('utf-8')
    const { headers, rows, warnings } = parseCsv(text)
    return {
      sourceType: 'csv',
      fileName: opts.fileName,
      totalRows: rows.length,
      headers,
      rows,
      warnings,
    }
  },

  suggestColumnMapping(headers) {
    return suggestMapping(headers)
  },

  normalizeRow(opts) {
    const { rawRow, mapping, organizationId, rowNumber, paymentSourceId } = opts
    const record = createEmptyRecord(organizationId, rowNumber, 'csv')
    record.paymentSourceId = paymentSourceId ?? null
    const warnings: string[] = []

    // Apply mapping
    for (const [sourceCol, field] of Object.entries(mapping)) {
      const rawValue = rawRow[sourceCol] ?? ''
      switch (field) {
        case 'externalReference':
          record.externalReference = normalizeWhitespace(rawValue)
          break
        case 'utr':
          record.utr = normalizeUtr(rawValue)
          break
        case 'payerName':
          record.payerName = normalizePayerName(rawValue)
          break
        case 'payerPhone':
          record.payerPhone = normalizePhone(rawValue)
          if (rawValue.trim() !== '' && !record.payerPhone) {
            warnings.push(`Malformed phone "${rawValue}" — set to null`)
          }
          break
        case 'amount': {
          const { decimal, warning } = normalizeAmount(rawValue)
          record.amount = decimal
          if (warning) warnings.push(warning)
          break
        }
        case 'receivedAt': {
          const { date, warning } = normalizeDate(rawValue)
          if (date) {
            record.receivedAt = date
            record.originalReceivedAt = rawValue
          } else {
            warnings.push(`Invalid date "${rawValue}" — set to now`)
          }
          if (warning) warnings.push(warning)
          break
        }
        case 'description':
          record.description = normalizeWhitespace(rawValue)
          break
        case 'sourceAccount':
          record.sourceAccount = normalizeWhitespace(rawValue)
          break
        case 'paymentStatus':
          // Payment status is informational only — we don't commit based on it
          break
      }
    }

    record.normalizationWarnings = warnings
    return record
  },

  validateRow(record) {
    return validateRecord(record)
  },
}
