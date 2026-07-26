-- Checkpoint 3 — extend IdempotencyKey for full result replay + add CreditConsumption.
--
-- IdempotencyKey gains three columns:
--   resultJson   — full deterministic JSON of the result, for byte-for-byte replay
--   errorCode    — populated when status='failed'
--   errorMessage — populated when status='failed'
--
-- CreditConsumption is a new auditable record of each credit consumption.
-- Each row links a StudentCredit to a FeeInstance and records the amount
-- consumed. Reversals of consumptions create Reversal rows with
-- originalType='credit_consumption'.

ALTER TABLE "IdempotencyKey" ADD COLUMN "resultJson" TEXT;
ALTER TABLE "IdempotencyKey" ADD COLUMN "errorCode" TEXT;
ALTER TABLE "IdempotencyKey" ADD COLUMN "errorMessage" TEXT;

-- CreateTable
CREATE TABLE "CreditConsumption" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "feeInstanceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "consumedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditConsumption_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CreditConsumption_organizationId_idx" ON "CreditConsumption"("organizationId");
CREATE INDEX "CreditConsumption_creditId_idx" ON "CreditConsumption"("creditId");
CREATE INDEX "CreditConsumption_studentId_idx" ON "CreditConsumption"("studentId");
CREATE INDEX "CreditConsumption_feeInstanceId_idx" ON "CreditConsumption"("feeInstanceId");

ALTER TABLE "CreditConsumption" ADD CONSTRAINT "CreditConsumption_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditConsumption" ADD CONSTRAINT "CreditConsumption_creditId_fkey"
    FOREIGN KEY ("creditId") REFERENCES "StudentCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditConsumption" ADD CONSTRAINT "CreditConsumption_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreditConsumption" ADD CONSTRAINT "CreditConsumption_feeInstanceId_fkey"
    FOREIGN KEY ("feeInstanceId") REFERENCES "FeeInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
