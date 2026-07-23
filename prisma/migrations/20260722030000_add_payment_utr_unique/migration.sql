-- AlterTable
ALTER TABLE "ExtractedPaymentField" ALTER COLUMN "confidence" SET DATA TYPE DECIMAL(5,4);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_organizationId_utr_key" ON "Payment"("organizationId", "utr");
