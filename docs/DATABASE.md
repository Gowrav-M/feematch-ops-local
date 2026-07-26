# Database

## PostgreSQL 17

FeeMatch Ops uses PostgreSQL 17 with Prisma ORM.

## Connection

```
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/feematch_dev?schema=public
```

## Migrations

```bash
bunx prisma migrate deploy    # Apply all pending migrations
bunx prisma migrate reset     # Reset database (destructive)
bunx prisma generate          # Generate Prisma client
```

## Schema

See `prisma/schema.prisma` for the complete schema. Key models:

- **Organization** — tenant boundary
- **User / OrganizationMember** — auth + role assignment
- **Student / StudentContact / PayerAlias** — student directory
- **FeePlan / FeeInstance** — fee structure
- **Payment / PaymentMatch / PaymentAllocation** — payment records
- **StudentCredit / CreditConsumption** — credit tracking
- **Refund / Reversal** — compensating records
- **ReconciliationCase / MatchCandidate / MatchEvidence / MatchDecision** — matching
- **PaymentImport / PaymentImportRow / DuplicateCandidate** — ingestion
- **AuditLog** — immutable audit trail
- **IdempotencyKey** — idempotency tracking

## Money

All money fields use `Decimal @db.Decimal(12, 2)` (PostgreSQL NUMERIC(12,2)).
Never use JavaScript Float for money calculations.
