# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.0.x   | ✓         |

## Reporting a Vulnerability

If you discover a security vulnerability, please:

1. **Do NOT** open a public GitHub issue
2. Email: security@feematch.in (or send a private message to the maintainers)
3. Include a description of the vulnerability and steps to reproduce
4. We will acknowledge within 48 hours and provide a timeline for a fix

## Security Measures

### Authentication
- NextAuth.js v4 with CredentialsProvider
- bcrypt password hashing (12 rounds)
- Session version mechanism for instant revocation
- No demo/auto-provisioned sessions in production

### Multi-Tenancy
- Organization-scoped queries on every tenant route
- `requireOrganisationContext()` enforces tenant isolation
- Organization ID is never trusted from the request body

### Financial Security
- All money stored as PostgreSQL `NUMERIC(12,2)` (Prisma `Decimal`)
- Every financial mutation runs inside `prisma.$transaction`
- Row-level locking (`SELECT ... FOR UPDATE`) for concurrent safety
- Immutable audit events for every financial command
- Idempotency keys prevent duplicate operations

### File Upload Security
- Size limit (10 MB)
- MIME type whitelist
- Magic-byte verification
- UUID-generated storage filenames
- Path-traversal rejection
- Macro-enabled Excel rejection
- CSV formula-injection detection and escaping
- Decompression-bomb protection

### Rate Limiting
- Login: 5 attempts per 15 minutes
- Webhook: 100 per minute
- Production requires Upstash Redis (no in-memory fallback)

## Known Limitations

- Row Level Security (RLS) is not activated — server-side scoping is the enforcement layer
- Rate limiter uses in-memory storage in development (requires Upstash Redis in production)
- No live bank API integration (file-based imports only)
- No WhatsApp integration (message delivery uses `setTimeout` mock)
