# Changelog

All notable changes to FeeMatch Ops are documented in this file.

## [1.0.0] — 2026-07-26

### Checkpoint 2: Auth, PostgreSQL, Tenant Security
- Migrated from SQLite to PostgreSQL 17 with Decimal(12,2) for all money fields
- Implemented NextAuth.js v4 with CredentialsProvider + bcrypt password hashing
- 6-role permission system (owner, admin, finance_manager, operator, viewer, auditor) with 20 permissions
- Fixed 5 critical security vulnerabilities (auto-provisioned sessions, role escalation, webhook secret fallback, receipt XSS, webhook org spoofing)
- Session version mechanism for instant revocation
- Invitation + password reset with hashed tokens
- File upload security (size limit, MIME whitelist, magic-byte verification, path-traversal protection)
- Rate limiting with Upstash Redis

### Checkpoint 3: Financial Transaction Engine
- 13 financial commands (createPayment, allocatePayment, splitPayment, createStudentCredit, consumeStudentCredit, reverseCredit, reverseAllocation, issueRefund, reverseRefund, markPaymentDuplicate, confirmPaymentMatch, generateReceipt)
- All commands run inside prisma.$transaction with row-level locking
- Prisma Decimal for all money calculations (never JavaScript Float)
- 7 financial invariants enforced (I1-I7)
- Idempotency with deterministic request fingerprinting
- Immutable audit events in the same transaction as mutations
- CreditConsumption model for auditable credit tracking

### Checkpoint 4A: Payment Ingestion Pipeline
- CSV and XLSX file parsing with ExcelJS
- Column mapping with header aliases (UTR, amount, date, etc.)
- Normalization (Indian currency, dates, phones, names, UTRs)
- Duplicate detection with deterministic fingerprints
- Two-step workflow: preview before commit
- Transactional commit via Checkpoint 3 createPayment with idempotency keys
- File security (formula injection, macro rejection, decompression-bomb protection)
- Rollback eligibility checks

### Checkpoint 4B: Deterministic Matching and Reconciliation Engine
- Versioned, deterministic matching rules (23 rules: 6 strong, 5 medium, 4 weak, 8 negative)
- Confidence bands (verified/high/medium/low/conflicting) — not statistical probability
- Evidence-based: every candidate stores all contributing rule evidence
- ReconciliationCase + MatchCandidate + MatchEvidence + MatchDecision models
- Atomic confirmation (single transaction: lock, verify, create match, create decision, update case, audit)
- Previous payer relationship rules (phone, name, UPI handle, source account)
- Concurrent decision safety (FOR UPDATE locks, double-reversal prevention)
- Performance: 10K students / 1K payments in 47.5s (48ms avg per payment)

### Checkpoint 5: Local Portability and Open-Source Release
- Docker Compose for local PostgreSQL
- Safe idempotent demo seed (upsert, non-destructive, production guard)
- Complete open-source documentation (README, LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT)
- GitHub CI workflow
- Secret scan and privacy review
- Clean-machine verification
