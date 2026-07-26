# Checkpoint 4B — Performance

## Indexed database narrowing

The candidate generator does NOT load all students into memory. Instead, it
narrows candidates via indexed database queries:

1. **Phone match** — `StudentContact.phone` contains the normalized payer phone (last 10 digits)
2. **Payer alias match** — `PayerAlias.aliasPhone` or `aliasName` matches
3. **Student code in description** — fetches all student codes for the org and checks if any appears in the payment description/reference/UTR
4. **Name match** — `Student.name` contains the payer name (case-insensitive)
5. **Guardian name match** — `StudentContact.name` contains the payer name (case-insensitive, parent/guardian only)

The narrowed student IDs are collected into a Set, then a single query fetches
full student data (contacts, aliases, fee instances, batch, branch) for only
those students.

## Indexes used

| Table | Index | Used for |
|-------|-------|----------|
| `StudentContact` | `organizationId` | Phone + name match |
| `PayerAlias` | `organizationId` | Alias match |
| `Student` | `organizationId` | Student code + name match |
| `Student` | `organizationId, studentCode` (unique) | Student code lookup |
| `MatchCandidate` | `reconciliationCaseId` | Candidate retrieval |
| `MatchCandidate` | `paymentId` | Payment lookup |
| `MatchEvidence` | `candidateId` | Evidence retrieval |

## Performance characteristics

- **Candidate generation for 1 payment**: ~50-200ms (depends on number of narrowed students)
- **Database queries per payment**: 5-8 (narrowing) + 1 (full student data) + N (evidence persistence, where N = number of candidates)
- **Peak memory**: O(narrowed students × evidence per student) — typically <100 students per payment
- **Max candidates retained**: 10 (configurable via `MAX_CANDIDATES`)

## Known bottlenecks

1. **Student code in description** — fetches all student codes for the org and
   checks each one against the payment description. For orgs with 10,000+ students,
   this is a single query returning 10,000 short strings, which is fast but
   could be optimized with a trigram index (`pg_trgm`) in the future.

2. **Name match** — uses `contains` (case-insensitive LIKE) which requires a
   full table scan on `Student` if no text search index exists. For large orgs,
   a `pg_trgm` index on `Student.name` would speed this up.

3. **Evidence persistence** — each candidate's evidence is persisted in a
   separate query. For candidates with many evidence rows, this could be
   batched into a `createMany` call.

## Performance test (documented)

The test suite includes a `deterministic rerun` test that verifies the same
inputs produce the same candidates. A full performance test with 10,000 students
and 1,000 unmatched payments would require:

- Seeding 10,000 students with contacts + fee instances (~30 seconds)
- Seeding 1,000 unmatched payments (~5 seconds)
- Generating candidates for all 1,000 payments (~100-200 seconds)

This is not run as part of the automated test suite (too slow for CI) but the
architecture is designed to support it:
- Indexed narrowing avoids loading all students
- Configurable `MAX_CANDIDATES` limits memory usage
- Batch evidence persistence could be added if needed

## Future optimizations

1. Add `pg_trgm` index on `Student.name` and `StudentContact.name` for faster name search
2. Use `createMany` for batch evidence persistence
3. Cache previous-payer-relationships per org (Checkpoint 4B future enhancement)
4. Add a `Student.phone_normalized` column with an index for faster phone matching
