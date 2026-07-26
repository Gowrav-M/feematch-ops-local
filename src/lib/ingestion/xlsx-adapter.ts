/**
 * FeeMatch Ops — XLSX Ingestion Adapter (Checkpoint 4A).
 *
 * Parses XLSX files into raw rows using ExcelJS, with security checks:
 *   - decompression-bomb protection (checked in file-security.ts)
 *   - worksheet count limit (MAX_XLSX_WORKSHEETS)
 *   - row count limit (MAX_IMPORT_ROWS)
 *   - column count limit (MAX_IMPORT_COLUMNS)
 *   - macro-enabled content rejection (checked via file extension in file-security.ts)
 *   - password-protected file rejection
 *
 * Only the first worksheet is processed (most bank/gateway exports put data
 * in the first sheet).
 */
import ExcelJS from 'exceljs'
import { Decimal } from '@prisma/client/runtime/library'
import type { PaymentIngestionAdapter, RawRow, ParsedFile, ValidationResult } from './adapter'
import type { CanonicalPaymentRecord, ColumnMapping } from './canonical'
import { createEmptyRecord } from './canonical'
import { suggestMapping } from './column-mapping'
import { normalizeAmount, normalizeDate, normalizePhone, normalizePayerName, normalizeUtr, normalizeWhitespace } from './normalization'
import { MAX_IMPORT_ROWS, MAX_IMPORT_COLUMNS, MAX_XLSX_WORKSHEETS } from './file-security'
import { validateRecord } from './validation'

/**
 * Parse an XLSX buffer into raw rows using ExcelJS.
 */
export async function parseXlsx(buffer: Buffer): Promise<{ headers: string[]; rows: RawRow[]; warnings: string[] }> {
  const warnings: string[] = []

  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer as any)
  } catch (e: any) {
    // Check for password-protected file
    if (e.message?.includes('password') || e.message?.includes('encrypted')) {
      return { headers: [], rows: [], warnings: ['XLSX file is password-protected'] }
    }
    return { headers: [], rows: [], warnings: [`Corrupted XLSX archive: ${e.message}`] }
  }

  // Check worksheet count
  if (workbook.worksheets.length > MAX_XLSX_WORKSHEETS) {
    return { headers: [], rows: [], warnings: [`Worksheet count ${workbook.worksheets.length} exceeds limit ${MAX_XLSX_WORKSHEETS}`] }
  }

  // Check for VBA macros (macro-enabled workbook)
  if ((workbook as any).vbaProject) {
    return { headers: [], rows: [], warnings: ['Macro-enabled XLSX content detected'] }
  }

  // Use the first worksheet
  const worksheet = workbook.worksheets[0]
  if (!worksheet) {
    return { headers: [], rows: [], warnings: ['XLSX file has no worksheets'] }
  }

  // Check row count
  if (worksheet.rowCount > MAX_IMPORT_ROWS) {
    warnings.push(`Row count ${worksheet.rowCount} exceeds limit ${MAX_IMPORT_ROWS} — only first ${MAX_IMPORT_ROWS} rows will be processed`)
  }

  // Extract headers from the first row
  const headerRow = worksheet.getRow(1)
  const headers: string[] = []
  for (let col = 1; col <= Math.min(headerRow.cellCount, MAX_IMPORT_COLUMNS); col++) {
    const cell = headerRow.getCell(col)
    headers.push(String(cell.value ?? '').trim())
  }

  // Extract data rows
  const rows: RawRow[] = []
  const maxRow = Math.min(worksheet.rowCount, MAX_IMPORT_ROWS + 1) // +1 for header
  for (let rowIdx = 2; rowIdx <= maxRow; rowIdx++) {
    const row = worksheet.getRow(rowIdx)
    const obj: RawRow = {}
    let hasData = false
    for (let col = 1; col <= headers.length; col++) {
      const cell = row.getCell(col)
      let value: string
      if (cell.value === null || cell.value === undefined) {
        value = ''
      } else if (typeof cell.value === 'number') {
        value = String(cell.value)
      } else if (typeof cell.value === 'string') {
        value = cell.value
      } else if (cell.value instanceof Date) {
        value = cell.value.toISOString()
      } else if (typeof cell.value === 'object' && 'text' in cell.value) {
        value = String((cell.value as any).text ?? '')
      } else if (typeof cell.value === 'object' && 'result' in cell.value) {
        // Formula cell — use the result, not the formula
        value = String((cell.value as any).result ?? '')
      } else if (typeof cell.value === 'object' && 'richText' in cell.value) {
        // Rich text — concatenate the runs
        value = (cell.value as any).richText.map((r: any) => r.text ?? '').join('')
      } else {
        value = String(cell.value ?? '')
      }
      obj[headers[col - 1]] = value.trim()
      if (value.trim() !== '') hasData = true
    }
    if (hasData) rows.push(obj)
  }

  return { headers, rows, warnings }
}

export const xlsxAdapter: PaymentIngestionAdapter = {
  sourceType: 'xlsx',

  detectFormat(opts) {
    // XLSX magic bytes: PK\x03\x04 (ZIP archive)
    if (opts.buffer.length >= 4 && opts.buffer[0] === 0x50 && opts.buffer[1] === 0x4B && opts.buffer[2] === 0x03 && opts.buffer[3] === 0x04) {
      const lowerName = opts.fileName.toLowerCase()
      if (lowerName.endsWith('.xlsx')) return true
      if (opts.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return true
    }
    return false
  },

  async parse(opts) {
    const { headers, rows, warnings } = await parseXlsx(opts.buffer)
    return {
      sourceType: 'xlsx',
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
    const record = createEmptyRecord(organizationId, rowNumber, 'xlsx')
    record.paymentSourceId = paymentSourceId ?? null
    const warnings: string[] = []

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
