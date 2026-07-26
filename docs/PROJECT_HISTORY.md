# Project History

## Checkpoints

### Checkpoint 1: Production Readiness Audit
- Full audit of the codebase
- 10 planning documents
- 5 critical, 7 high, 8 medium, 5 low security risks identified

### Checkpoint 2: Auth, PostgreSQL, Tenant Security
- Migrated SQLite → PostgreSQL 17
- Implemented NextAuth.js with 6-role permission system
- Fixed 5 critical security vulnerabilities
- 62 automated tests

### Checkpoint 3: Financial Transaction Engine
- 13 financial commands with atomic transactions
- Prisma Decimal for all money
- 7 financial invariants
- Idempotency with request fingerprinting
- 42 financial tests (36 integration + 6 concurrency)

### Checkpoint 4A: Payment Ingestion Pipeline
- CSV/XLSX import with column mapping
- Duplicate detection with fingerprints
- File security (formula injection, macros, decompression bombs)
- Transactional commit with idempotency keys
- 39 ingestion tests

### Checkpoint 4B: Deterministic Matching Engine
- 23 versioned matching rules
- Confidence bands (not probability)
- Evidence-based candidates
- Atomic confirmation in single transaction
- Previous payer relationships
- Concurrent decision safety
- 40 matching tests (29 integration + 10 hardening + 1 performance)

### Checkpoint 5: Local Portability
- Docker Compose for local PostgreSQL
- Safe idempotent seed
- Open-source documentation
- GitHub CI workflow
- Clean-machine verification
