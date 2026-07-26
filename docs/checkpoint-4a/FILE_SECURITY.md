# Checkpoint 4A — File Security

Preserves and extends the Checkpoint 2 upload protections for import files.

## Protections

### Size limit
- Maximum import file size: 10 MB (`MAX_IMPORT_SIZE_BYTES`)
- Enforced before any parsing begins

### MIME type whitelist
- `text/csv`, `application/csv`, `text/plain` → CSV
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` → XLSX
- MIME type is cross-checked with magic bytes (magic bytes are authoritative)

### Magic-byte verification
- XLSX: must start with `PK\x03\x04` (ZIP archive signature)
- CSV: must not contain null bytes in the first 1024 bytes (text content)
- HTML content (starting with `<!doctype html` or `<html`) is rejected even if the extension is `.csv`

### Safe storage filename
- UUID-generated, never the user-supplied name
- Format: `{uuid}.{detected_format}` (e.g. `abc-123.csv`)
- File extension is determined by magic bytes, not the user-supplied name

### Path-traversal rejection
- Filename must not contain `/`, `\`, or `..`
- Prevents directory traversal attacks

### Dangerous double extension rejection
- Rejects: `.csv.exe`, `.csv.sh`, `.csv.php`, `.csv.js`, `.csv.bat`, `.csv.cmd`
- Rejects: `.xlsx.exe`, `.xlsx.sh`, `.xlsx.php`, `.xlsx.js`, `.xlsx.bat`, `.xlsx.cmd`

### Macro-enabled Excel rejection
- Rejects `.xlsm`, `.xlsb`, `.xltm`, `.xlam` extensions
- Detects VBA project inside XLSX (via ExcelJS `vbaProject` property)

### Password-protected file rejection
- XLSX parsing fails on encrypted files → returns "password-protected" warning

### Corrupted archive rejection
- XLSX parsing fails on corrupted ZIP archives → returns "corrupted" warning

### CSV formula-injection detection
- Cell values starting with `=`, `+`, `-`, `@` are flagged as formula injection
- `hasCsvFormulaInjection(value)` detects these prefixes
- `escapeCsvFormulaInjection(value)` prefixes dangerous values with a single quote
- Error reports are escaped to prevent spreadsheet formula injection

### Decompression-bomb protection
- Maximum decompression ratio: 100x (`MAX_XLSX_DECOMPRESSION_RATIO`)
- Maximum total decompressed size: 50 MB (`MAX_XLSX_DECOMPRESSED_SIZE`)
- Per-entry and total ratios are checked by parsing ZIP local file headers

### Row and column limits
- Maximum rows per import: 10,000 (`MAX_IMPORT_ROWS`)
- Maximum columns per import: 100 (`MAX_IMPORT_COLUMNS`)
- Maximum worksheets per XLSX: 20 (`MAX_XLSX_WORKSHEETS`)

## What is rejected

- Files exceeding the 10 MB size limit
- Files with unsupported extensions
- Files with dangerous double extensions
- Macro-enabled Excel files (.xlsm, .xlsb)
- Password-protected XLSX files
- Corrupted XLSX archives
- HTML content renamed as CSV or XLSX
- Binary content in text files (null bytes)
- XLSX files with excessive decompression ratios
- XLSX files exceeding the total decompressed size
- XLSX files with too many worksheets
- Files with path traversal sequences in the filename
- CSV cells with formula-injection prefixes (flagged, escaped in error reports)
