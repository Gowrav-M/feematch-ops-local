-- Checkpoint 4B — Reconciliation & Matching schema.
--
-- Adds 5 new models for the deterministic matching and reconciliation engine:
--   ReconciliationCase  — top-level case per unmatched payment
--   MatchCandidate      — payment→student suggestion with score + confidence band
--   MatchEvidence       — per-candidate evidence (rule, weight, source/student values)
--   MatchDecision       — confirm/reject/reverse/reopen history (never deleted)
--   MatchingRuleVersion — versioned rule weights for deterministic reruns

-- CreateTable: ReconciliationCase
CREATE TABLE "ReconciliationCase" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unmatched',
    "assignedTo" TEXT,
    "currentCandidateId" TEXT,
    "resolutionType" TEXT,
    "ruleVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,

    CONSTRAINT "ReconciliationCase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReconciliationCase_organizationId_paymentId_key"
    ON "ReconciliationCase"("organizationId", "paymentId");
CREATE INDEX "ReconciliationCase_organizationId_idx" ON "ReconciliationCase"("organizationId");
CREATE INDEX "ReconciliationCase_status_idx" ON "ReconciliationCase"("status");
CREATE INDEX "ReconciliationCase_assignedTo_idx" ON "ReconciliationCase"("assignedTo");

ALTER TABLE "ReconciliationCase" ADD CONSTRAINT "ReconciliationCase_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReconciliationCase" ADD CONSTRAINT "ReconciliationCase_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: MatchCandidate
CREATE TABLE "MatchCandidate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "reconciliationCaseId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "feeInstanceId" TEXT,
    "totalScore" DECIMAL(7,2) NOT NULL,
    "confidenceBand" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "ruleVersion" TEXT NOT NULL,
    "requiresReview" BOOLEAN NOT NULL DEFAULT false,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invalidatedAt" TIMESTAMP(3),

    CONSTRAINT "MatchCandidate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MatchCandidate_organizationId_idx" ON "MatchCandidate"("organizationId");
CREATE INDEX "MatchCandidate_reconciliationCaseId_idx" ON "MatchCandidate"("reconciliationCaseId");
CREATE INDEX "MatchCandidate_paymentId_idx" ON "MatchCandidate"("paymentId");
CREATE INDEX "MatchCandidate_studentId_idx" ON "MatchCandidate"("studentId");
CREATE INDEX "MatchCandidate_confidenceBand_idx" ON "MatchCandidate"("confidenceBand");
CREATE INDEX "MatchCandidate_rank_idx" ON "MatchCandidate"("rank");

ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_reconciliationCaseId_fkey"
    FOREIGN KEY ("reconciliationCaseId") REFERENCES "ReconciliationCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: MatchEvidence
CREATE TABLE "MatchEvidence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "ruleName" TEXT NOT NULL,
    "signalCategory" TEXT NOT NULL,
    "weight" DECIMAL(7,2) NOT NULL,
    "matchedSourceValue" TEXT,
    "studentValue" TEXT,
    "positive" BOOLEAN NOT NULL,
    "explanation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchEvidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MatchEvidence_organizationId_idx" ON "MatchEvidence"("organizationId");
CREATE INDEX "MatchEvidence_candidateId_idx" ON "MatchEvidence"("candidateId");
CREATE INDEX "MatchEvidence_ruleName_idx" ON "MatchEvidence"("ruleName");
CREATE INDEX "MatchEvidence_signalCategory_idx" ON "MatchEvidence"("signalCategory");

ALTER TABLE "MatchEvidence" ADD CONSTRAINT "MatchEvidence_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchEvidence" ADD CONSTRAINT "MatchEvidence_candidateId_fkey"
    FOREIGN KEY ("candidateId") REFERENCES "MatchCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: MatchDecision
CREATE TABLE "MatchDecision" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "reconciliationCaseId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "selectedStudentId" TEXT,
    "selectedFeeInstanceId" TEXT,
    "candidateId" TEXT,
    "decisionType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT,
    "actorRole" TEXT,
    "reason" TEXT,
    "previousDecisionId" TEXT,
    "ruleVersion" TEXT NOT NULL,
    "auditEventId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchDecision_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MatchDecision_organizationId_idx" ON "MatchDecision"("organizationId");
CREATE INDEX "MatchDecision_reconciliationCaseId_idx" ON "MatchDecision"("reconciliationCaseId");
CREATE INDEX "MatchDecision_paymentId_idx" ON "MatchDecision"("paymentId");
CREATE INDEX "MatchDecision_selectedStudentId_idx" ON "MatchDecision"("selectedStudentId");
CREATE INDEX "MatchDecision_decisionType_idx" ON "MatchDecision"("decisionType");

ALTER TABLE "MatchDecision" ADD CONSTRAINT "MatchDecision_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchDecision" ADD CONSTRAINT "MatchDecision_reconciliationCaseId_fkey"
    FOREIGN KEY ("reconciliationCaseId") REFERENCES "ReconciliationCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchDecision" ADD CONSTRAINT "MatchDecision_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MatchDecision" ADD CONSTRAINT "MatchDecision_selectedStudentId_fkey"
    FOREIGN KEY ("selectedStudentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: MatchingRuleVersion
CREATE TABLE "MatchingRuleVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "version" TEXT NOT NULL,
    "description" TEXT,
    "weights" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchingRuleVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MatchingRuleVersion_version_key" ON "MatchingRuleVersion"("version");
CREATE INDEX "MatchingRuleVersion_organizationId_idx" ON "MatchingRuleVersion"("organizationId");
CREATE INDEX "MatchingRuleVersion_version_idx" ON "MatchingRuleVersion"("version");

ALTER TABLE "MatchingRuleVersion" ADD CONSTRAINT "MatchingRuleVersion_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Add unique constraint on ReconciliationCase.paymentId (1:1 relation with Payment)
CREATE UNIQUE INDEX "ReconciliationCase_paymentId_key" ON "ReconciliationCase"("paymentId");
