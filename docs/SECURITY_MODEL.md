# Security Model

## Authentication

- NextAuth.js v4 with CredentialsProvider
- bcrypt password hashing (12 rounds)
- JWT-based sessions (no DB session table)
- Session version mechanism for instant revocation

## Authorization

- 6 roles: owner, admin, finance_manager, operator, viewer, auditor
- 20 permissions covering all actions
- Server-side enforcement via requirePermission() on every route
- Organization ID never trusted from client

## Multi-Tenancy

- Every tenant-scoped query includes organizationId
- requireOrganisationContext() validates membership on every call
- No client-supplied organizationId accepted

## Financial Security

- All money stored as NUMERIC(12,2)
- prisma.$transaction for all financial mutations
- SELECT ... FOR UPDATE for concurrent safety
- Immutable audit events
- Idempotency keys prevent duplicate operations
- 7 financial invariants (I1-I7) enforced

## File Upload Security

- 10 MB size limit
- MIME type whitelist
- Magic-byte verification
- UUID storage filenames
- Path-traversal rejection
- Macro-enabled Excel rejection
- CSV formula-injection detection
- Decompression-bomb protection

## Known Limitations

- RLS not activated (server-side scoping is enforcement)
- In-memory rate limiter in dev (Upstash Redis in production)
