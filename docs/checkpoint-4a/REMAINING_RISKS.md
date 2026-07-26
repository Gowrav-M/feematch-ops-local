# Checkpoint 4A — Remaining Risks

## 1. File storage on local filesystem

**Risk**: Uploaded import files are stored at `/home/z/my-project/data/uploads/`
on the local filesystem. In production (Vercel), this won't work — Vercel's
serverless functions have an ephemeral filesystem.

**Mitigation**: In production, use a cloud storage service (S3, Supabase
Storage, Vercel Blob) for file uploads. The `storagePath` field in
`PaymentImport` is designed to hold a tokenised path that can be resolved
to a cloud storage URL.

**Impact if unmitigated**: Uploaded files are lost when the serverless
function instance is recycled. The import preview phase needs the file to
be present, so preview would fail on a different instance.

## 2. XLSX parsing loads the entire file into memory

**Risk**: The XLSX adapter uses ExcelJS which loads the entire workbook into
memory. For very large XLSX files (close to the 10 MB limit), this could
cause high memory usage.

**Mitigation**: The 10 MB file size limit and 10,000 row limit cap the
memory usage. For larger files, a streaming parser would be needed.

**Impact if unmitigated**: High memory usage on large imports. The row
limit prevents OOM in practice.

## 3. Decompression-bomb detection is heuristic

**Risk**: The `checkDecompressionRatio` function parses ZIP local file
headers manually. A specially crafted ZIP could potentially bypass this
check (e.g. using data descriptors or ZIP64 extensions).

**Mitigation**: The total decompressed size limit (50 MB) is a backstop
even if the per-entry ratio check is bypassed. ExcelJS also has its own
internal limits.

**Impact if unmitigated**: A crafted XLSX could cause excessive memory
usage. The 50 MB total limit prevents OOM.

## 4. Manual entry adapters don't have column mapping

**Risk**: The manual cash and manual bank adapters don't use column mapping
— they expect the canonical field names directly in the raw row. This is
by design (manual entry forms use canonical field names), but it means the
`suggestColumnMapping` method returns an empty mapping for manual sources.

**Mitigation**: The API route for manual entry doesn't call
`suggestColumnMapping` — it builds the raw row directly from the form data.

**Impact if unmitigated**: None — this is the intended behavior.

## 5. Duplicate detection is per-org, not cross-org

**Risk**: Duplicate detection only checks against payments in the same
organisation. A payment that was already imported in a different org would
not be detected as a duplicate.

**Mitigation**: This is by design — different organisations are isolated
tenants. Cross-org duplicate detection would be a privacy violation.

**Impact if unmitigated**: None — this is the intended behavior.

## 6. Rollback marks payments as 'rolled_back' but doesn't delete them

**Risk**: Rolled-back payments remain in the database with
`status='rolled_back'`. They're excluded from most queries (which filter
on `status`), but they still exist.

**Mitigation**: This is by design — we never delete financial history. The
`rolled_back` status clearly indicates the payment was voided. A future
retention policy could archive old rolled-back payments.

**Impact if unmitigated**: Rolled-back payments accumulate over time. The
retention policy (7 years by default) handles this.

## 7. No live bank API integration

**Risk**: The ingestion pipeline only supports file-based imports (CSV, XLSX)
and manual entry. Live bank API integration (via RBI Account Aggregator,
Plaid, etc.) is not implemented.

**Mitigation**: The adapter interface is designed to support live API
adapters in the future — a live adapter would implement the same
`PaymentIngestionAdapter` interface but fetch data from an API instead of
parsing a file.

**Impact if unmitigated**: Users must manually export and upload bank
statements. This is acceptable for the initial pilot.

## Priority recommendations for the next phase

1. **Cloud storage** — Replace local filesystem storage with S3/Supabase
   Storage for production deployment.
2. **Streaming XLSX parser** — For very large XLSX files, use a streaming
   parser to reduce memory usage.
3. **Live bank API** — Add a live bank API adapter (RBI Account Aggregator)
   for automatic import.
4. **RetentionPolicy** — Implement an automated retention policy that
   archives old import files and rolled-back payments.
5. **Column mapping UI** — Build a UI for configuring and saving reusable
   column mappings.
