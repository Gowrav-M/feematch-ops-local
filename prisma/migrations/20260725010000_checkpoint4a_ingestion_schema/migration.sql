-- Checkpoint 4A — Payment Ingestion Pipeline schema.
--
-- Adds 6 new models for the payment ingestion pipeline:
--   PaymentImport          — top-level import job
--   PaymentImportRow       — per-row data + validation + commit status
--   PaymentEvidence        — evidence files linked to an import
--   ImportColumnMapping    — reusable column mappings per org + source type
--   ImportValidationIssue  — per-row validation issues for the error report
--   DuplicateCandidate     — duplicate detection results

-- CreateTable: PaymentImport
CREATE TABLE "PaymentImport" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "safeStoredFileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedBy" TEXT,
    "status" TEXT NOT NULL DEFAULT 'uploaded',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "validRows" INTEGER NOT NULL DEFAULT 0,
    "invalidRows" INTEGER NOT NULL DEFAULT 0,
    "duplicateRows" INTEGER NOT NULL DEFAULT 0,
    "committedRows" INTEGER NOT NULL DEFAULT 0,
    "rollbackable" BOOLEAN NOT NULL DEFAULT true,
    "commitMode" TEXT NOT NULL DEFAULT 'partial',
    "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "validAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "invalidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "duplicateAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "committedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paymentSourceId" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "parsedAt" TIMESTAMP(3),
    "previewedAt" TIMESTAMP(3),
    "committedAt" TIMESTAMP(3),
    "rolledBackAt" TIMESTAMP(3),

    CONSTRAINT "PaymentImport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PaymentImport_organizationId_idx" ON "PaymentImport"("organizationId");
CREATE INDEX "PaymentImport_status_idx" ON "PaymentImport"("status");
CREATE INDEX "PaymentImport_uploadedBy_idx" ON "PaymentImport"("uploadedBy");

ALTER TABLE "PaymentImport" ADD CONSTRAINT "PaymentImport_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: PaymentImportRow
CREATE TABLE "PaymentImportRow" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "rawData" TEXT NOT NULL,
    "normalizedData" TEXT,
    "validationStatus" TEXT NOT NULL DEFAULT 'pending',
    "duplicateStatus" TEXT NOT NULL DEFAULT 'none',
    "duplicateFingerprint" TEXT,
    "commitStatus" TEXT NOT NULL DEFAULT 'pending',
    "resultingPaymentId" TEXT,
    "idempotencyKey" TEXT,
    "normalizationWarnings" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentImportRow_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PaymentImportRow_organizationId_idx" ON "PaymentImportRow"("organizationId");
CREATE INDEX "PaymentImportRow_importId_idx" ON "PaymentImportRow"("importId");
CREATE INDEX "PaymentImportRow_validationStatus_idx" ON "PaymentImportRow"("validationStatus");
CREATE INDEX "PaymentImportRow_commitStatus_idx" ON "PaymentImportRow"("commitStatus");
CREATE INDEX "PaymentImportRow_duplicateFingerprint_idx" ON "PaymentImportRow"("duplicateFingerprint");

ALTER TABLE "PaymentImportRow" ADD CONSTRAINT "PaymentImportRow_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentImportRow" ADD CONSTRAINT "PaymentImportRow_importId_fkey"
    FOREIGN KEY ("importId") REFERENCES "PaymentImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: PaymentEvidence
CREATE TABLE "PaymentEvidence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "importId" TEXT,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PaymentEvidence_organizationId_idx" ON "PaymentEvidence"("organizationId");
CREATE INDEX "PaymentEvidence_importId_idx" ON "PaymentEvidence"("importId");

ALTER TABLE "PaymentEvidence" ADD CONSTRAINT "PaymentEvidence_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentEvidence" ADD CONSTRAINT "PaymentEvidence_importId_fkey"
    FOREIGN KEY ("importId") REFERENCES "PaymentImport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: ImportColumnMapping
CREATE TABLE "ImportColumnMapping" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mapping" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportColumnMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ImportColumnMapping_organizationId_sourceType_name_key"
    ON "ImportColumnMapping"("organizationId", "sourceType", "name");
CREATE INDEX "ImportColumnMapping_organizationId_idx" ON "ImportColumnMapping"("organizationId");
CREATE INDEX "ImportColumnMapping_sourceType_idx" ON "ImportColumnMapping"("sourceType");

ALTER TABLE "ImportColumnMapping" ADD CONSTRAINT "ImportColumnMapping_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: ImportValidationIssue
CREATE TABLE "ImportValidationIssue" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "errorCode" TEXT NOT NULL,
    "errorMessage" TEXT NOT NULL,
    "fieldName" TEXT,
    "rawValue" TEXT,
    "recommendedCorrection" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'error',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportValidationIssue_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ImportValidationIssue_organizationId_idx" ON "ImportValidationIssue"("organizationId");
CREATE INDEX "ImportValidationIssue_importId_idx" ON "ImportValidationIssue"("importId");
CREATE INDEX "ImportValidationIssue_rowId_idx" ON "ImportValidationIssue"("rowId");
CREATE INDEX "ImportValidationIssue_errorCode_idx" ON "ImportValidationIssue"("errorCode");

ALTER TABLE "ImportValidationIssue" ADD CONSTRAINT "ImportValidationIssue_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportValidationIssue" ADD CONSTRAINT "ImportValidationIssue_rowId_fkey"
    FOREIGN KEY ("rowId") REFERENCES "PaymentImportRow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: DuplicateCandidate
CREATE TABLE "DuplicateCandidate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "matchingSignals" TEXT NOT NULL,
    "existingPaymentId" TEXT,
    "existingImportRowId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DuplicateCandidate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DuplicateCandidate_organizationId_idx" ON "DuplicateCandidate"("organizationId");
CREATE INDEX "DuplicateCandidate_importId_idx" ON "DuplicateCandidate"("importId");
CREATE INDEX "DuplicateCandidate_rowId_idx" ON "DuplicateCandidate"("rowId");
CREATE INDEX "DuplicateCandidate_fingerprint_idx" ON "DuplicateCandidate"("fingerprint");
CREATE INDEX "DuplicateCandidate_classification_idx" ON "DuplicateCandidate"("classification");

ALTER TABLE "DuplicateCandidate" ADD CONSTRAINT "DuplicateCandidate_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuplicateCandidate" ADD CONSTRAINT "DuplicateCandidate_importId_fkey"
    FOREIGN KEY ("importId") REFERENCES "PaymentImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DuplicateCandidate" ADD CONSTRAINT "DuplicateCandidate_rowId_fkey"
    FOREIGN KEY ("rowId") REFERENCES "PaymentImportRow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Add unique constraint on DuplicateCandidate.rowId (1:1 relation with PaymentImportRow)
CREATE UNIQUE INDEX "DuplicateCandidate_rowId_key" ON "DuplicateCandidate"("rowId");
