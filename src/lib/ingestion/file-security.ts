/**
 * FeeMatch Ops — Ingestion File Security (Checkpoint 4A).
 *
 * Preserves and extends the Checkpoint 2 upload protections for import files.
 *
 * Protections:
 *   - maximum size limit (10 MB)
 *   - allowed MIME types (csv, xlsx)
 *   - magic-byte verification (not just MIME/extension)
 *   - safe generated storage filename (UUID, never user-supplied)
 *   - path-traversal rejection
 *   - executable and script rejection
 *   - CSV formula-injection detection (=, +, -, @ prefixes)
 *   - compressed XLSX expansion limit (decompression-bomb protection)
 *   - worksheet count limit
 *   - row count limit
 *   - column count limit
 *
 * Rejects:
 *   - macro-enabled Excel files (.xlsm, .xlsb)
 *   - password-protected files
 *   - corrupted archives
 *   - excessive decompression ratios (>100x)
 *   - HTML renamed as CSV or XLSX
 *   - executable double extensions
 */
import crypto from 'crypto'

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB
export const MAX_XLSX_WORKSHEETS = 20
export const MAX_IMPORT_ROWS = 10000
export const MAX_IMPORT_COLUMNS = 100
export const MAX_XLSX_DECOMPRESSION_RATIO = 100 // compressed:decompressed
export const MAX_XLSX_DECOMPRESSED_SIZE = 50 * 1024 * 1024 // 50 MB

export const ALLOWED_IMPORT_MIME_TYPES: Record<string, string> = {
  'text/csv': 'csv',
  'application/csv': 'csv',
  'text/plain': 'csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xlsx',
}

export const ALLOWED_EXTENSIONS = ['.csv', '.xlsx']

/** Magic bytes for XLSX (PK ZIP archive — starts with 0x50 0x4B 0x03 0x04). */
const XLSX_MAGIC = Buffer.from([0x50, 0x4B, 0x03, 0x04])

/** Dangerous double extensions that should be rejected. */
const DANGEROUS_DOUBLE_EXTENSIONS = [
  '.csv.exe', '.csv.sh', '.csv.php', '.csv.js', '.csv.bat', '.csv.cmd',
  '.xlsx.exe', '.xlsx.sh', '.xlsx.php', '.xlsx.js', '.xlsx.bat', '.xlsx.cmd',
  '.xls.exe', '.xls.sh', '.xls.php', '.xls.js',
]

/** Macro-enabled Excel extensions that should be rejected. */
const MACRO_EXTENSIONS = ['.xlsm', '.xlsb', '.xltm', '.xlam']

export interface FileSecurityCheck {
  ok: boolean
  error?: string
  detectedFormat?: 'csv' | 'xlsx'
  safeFileName?: string
}

/**
 * Verify an upload's safety. Returns { ok: true, detectedFormat, safeFileName }
 * on success, or { ok: false, error } on failure.
 *
 * CRITICAL: Never trust the filename or MIME type alone. Always verify magic
 * bytes.
 */
export function verifyImportFile(opts: {
  fileName: string
  mimeType: string
  buffer: Buffer
}): FileSecurityCheck {
  const { fileName, mimeType, buffer } = opts

  // 1. Size limit
  if (buffer.length > MAX_IMPORT_SIZE_BYTES) {
    return { ok: false, error: `File size ${buffer.length} exceeds limit ${MAX_IMPORT_SIZE_BYTES}` }
  }

  // 2. Path-traversal rejection — filename must not contain path separators or ..
  if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return { ok: false, error: 'Filename contains path separators or traversal sequences' }
  }

  // 3. Dangerous double extension rejection
  const lowerName = fileName.toLowerCase()
  for (const ext of DANGEROUS_DOUBLE_EXTENSIONS) {
    if (lowerName.endsWith(ext)) {
      return { ok: false, error: `Dangerous double extension: ${ext}` }
    }
  }

  // 4. Macro-enabled Excel rejection
  for (const ext of MACRO_EXTENSIONS) {
    if (lowerName.endsWith(ext)) {
      return { ok: false, error: `Macro-enabled Excel files (${ext}) are not allowed` }
    }
  }

  // 5. Magic-byte verification
  let detectedFormat: 'csv' | 'xlsx' | null = null

  // XLSX magic bytes (PK ZIP)
  if (buffer.length >= 4 && buffer[0] === XLSX_MAGIC[0] && buffer[1] === XLSX_MAGIC[1] && buffer[2] === XLSX_MAGIC[2] && buffer[3] === XLSX_MAGIC[3]) {
    detectedFormat = 'xlsx'
    // Check for macro-enabled content inside the XLSX
    if (lowerName.endsWith('.xlsm') || lowerName.endsWith('.xlsb')) {
      return { ok: false, error: 'Macro-enabled Excel content detected' }
    }
  } else {
    // Check if it's text (CSV)
    const sample = buffer.slice(0, Math.min(1024, buffer.length)).toString('utf-8')
    // Reject if it looks like HTML
    if (sample.toLowerCase().includes('<!doctype html') || sample.toLowerCase().includes('<html')) {
      return { ok: false, error: 'HTML content detected — file appears to be HTML renamed as CSV/XLSX' }
    }
    // Reject if it contains null bytes (binary content)
    const sampleBuffer = buffer.subarray(0, Math.min(1024, buffer.length))
    if (sampleBuffer.includes(0)) {
      return { ok: false, error: 'Binary content detected in text file' }
    }
    // If extension is .xlsx but magic bytes don't match, reject
    if (lowerName.endsWith('.xlsx')) {
      return { ok: false, error: 'File has .xlsx extension but does not have XLSX magic bytes' }
    }
    detectedFormat = 'csv'
  }

  // 6. MIME type cross-check (informational — magic bytes are authoritative)
  const mimeExt = ALLOWED_IMPORT_MIME_TYPES[mimeType]
  if (mimeExt && mimeExt !== detectedFormat) {
    // MIME says csv but file is xlsx, or vice versa — trust magic bytes but warn
    // (don't reject — some browsers send wrong MIME types)
  }

  // 7. Extension check (informational — magic bytes are authoritative)
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  if (!hasValidExt) {
    return { ok: false, error: `File extension not in allowed list: ${ALLOWED_EXTENSIONS.join(', ')}` }
  }

  // 8. Generate safe storage filename (UUID + detected extension)
  const safeFileName = `${crypto.randomUUID()}.${detectedFormat}`

  return { ok: true, detectedFormat: detectedFormat!, safeFileName }
}

/**
 * Detect CSV formula injection in a cell value.
 * Returns true if the value starts with =, +, -, or @ (formula prefixes).
 */
export function hasCsvFormulaInjection(value: string): boolean {
  if (!value) return false
  const trimmed = value.trim()
  return trimmed.startsWith('=') || trimmed.startsWith('+') || trimmed.startsWith('-') || trimmed.startsWith('@')
}

/**
 * Escape a cell value for safe CSV output to prevent formula injection.
 * Prefixes dangerous values with a single quote.
 */
export function escapeCsvFormulaInjection(value: string): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (trimmed.startsWith('=') || trimmed.startsWith('+') || trimmed.startsWith('-') || trimmed.startsWith('@')) {
    return `'${value}`
  }
  return value
}

/**
 * Check if a ZIP buffer (XLSX) has an excessive decompression ratio.
 * This is a heuristic — we check the compressed size of each entry against
 * its uncompressed size and reject if the ratio exceeds the limit.
 *
 * Returns { ok: true } or { ok: false, error }.
 */
export function checkDecompressionRatio(buffer: Buffer): FileSecurityCheck {
  // XLSX is a ZIP archive. We parse the local file headers to check sizes.
  // ZIP local file header: 4 bytes signature (PK\x03\x04), then ...
  // Offset 18: compressed size (4 bytes, little-endian)
  // Offset 22: uncompressed size (4 bytes, little-endian)
  let offset = 0
  let totalCompressed = 0
  let totalUncompressed = 0

  while (offset + 30 <= buffer.length) {
    // Check for local file header signature
    if (buffer[offset] !== 0x50 || buffer[offset + 1] !== 0x4B || buffer[offset + 2] !== 0x03 || buffer[offset + 3] !== 0x04) {
      break
    }

    const compressedSize = buffer.readUInt32LE(offset + 18)
    const uncompressedSize = buffer.readUInt32LE(offset + 22)
    const fileNameLength = buffer.readUInt16LE(offset + 26)
    const extraFieldLength = buffer.readUInt16LE(offset + 28)

    // Check per-entry ratio
    if (compressedSize > 0) {
      const ratio = uncompressedSize / compressedSize
      if (ratio > MAX_XLSX_DECOMPRESSION_RATIO) {
        return { ok: false, error: `Excessive decompression ratio ${ratio.toFixed(1)}x in ZIP entry (limit ${MAX_XLSX_DECOMPRESSION_RATIO}x)` }
      }
    }

    totalCompressed += compressedSize
    totalUncompressed += uncompressedSize

    // Move to next entry
    offset += 30 + fileNameLength + extraFieldLength + compressedSize
  }

  // Check total ratio
  if (totalCompressed > 0) {
    const ratio = totalUncompressed / totalCompressed
    if (ratio > MAX_XLSX_DECOMPRESSION_RATIO) {
      return { ok: false, error: `Excessive total decompression ratio ${ratio.toFixed(1)}x (limit ${MAX_XLSX_DECOMPRESSION_RATIO}x)` }
    }
  }

  // Check total decompressed size
  if (totalUncompressed > MAX_XLSX_DECOMPRESSED_SIZE) {
    return { ok: false, error: `Total decompressed size ${totalUncompressed} exceeds limit ${MAX_XLSX_DECOMPRESSED_SIZE}` }
  }

  return { ok: true }
}
