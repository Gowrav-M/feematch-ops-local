/**
 * FeeMatch Ops — Idempotency Manager (Checkpoint 3).
 *
 * Provides idempotent execution of financial commands. Each command can
 * accept an idempotency key. Behaviour:
 *
 *   - same key + same request   → return the original result (replay)
 *   - same key + different req  → return 409 IDEMPOTENCY_CONFLICT
 *   - same key + concurrent     → execute the command only ONCE; the loser
 *                                 either gets IDEMPOTENCY_PENDING or, on
 *                                 retry, replays the cached result
 *   - same key + previous FAILED → allow retry (the failed record is
 *                                  overwritten by the new attempt)
 *   - failed commands are NEVER stored as successful results
 *
 * Implementation:
 *
 * The `(organizationId, key)` UNIQUE index is the concurrency control.
 * Inserting a row with a duplicate key raises `P2002` (unique violation),
 * which the loser of the race catches. The loser then reads the existing
 * row and either:
 *   - replays the cached result (if status='completed'),
 *   - returns IDEMPOTENCY_PENDING (if status='pending'),
 *   - retries the command (if status='failed') via a FOR UPDATE lock.
 *
 * Organisation boundaries are enforced because the unique index is on
 * `(organizationId, key)` — different orgs can use the same key.
 */
import type { PrismaClient } from '@prisma/client'
import { Prisma } from '@prisma/client'
import crypto from 'crypto'
import { db as globalDb } from '@/lib/db'
import type { FinancialContext, FinancialResult } from './types'
import { ok, err } from './types'

/**
 * Hash a request payload to a deterministic fingerprint.
 * Sorts object keys at every depth so `{"a":1,"b":2}` and `{"b":2,"a":1}`
 * produce the same hash.
 */
export function hashRequest(payload: unknown): string {
  const stableJson = JSON.stringify(payload, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {}
      for (const key of Object.keys(v).sort()) {
        sorted[key] = (v as Record<string, unknown>)[key]
      }
      return sorted
    }
    return v
  })
  return crypto.createHash('sha256').update(stableJson).digest('hex')
}

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

interface ExistingKey {
  id: string
  status: string
  requestHash: string
  resultId: string | null
  resultJson: string | null
  errorCode: string | null
  errorMessage: string | null
}

/**
 * Try to insert a `pending` idempotency record. Returns:
 *   - { created: true, id } if this caller is the winner of the race
 *   - { created: false, existing } if the key already exists
 */
async function tryInsertPending(
  tx: Tx,
  ctx: FinancialContext,
  key: string,
  commandType: string,
  requestHash: string,
): Promise<{ created: true; id: string } | { created: false; existing: ExistingKey }> {
  try {
    const created = await tx.idempotencyKey.create({
      data: {
        organizationId: ctx.organizationId,
        key,
        commandType,
        requestHash,
        status: 'pending',
      },
      select: { id: true },
    })
    return { created: true, id: created.id }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      // Unique violation — a record with this (org, key) already exists.
      const existing = await tx.idempotencyKey.findUnique({
        where: { organizationId_key: { organizationId: ctx.organizationId, key } },
        select: {
          id: true, status: true, requestHash: true, resultId: true,
          resultJson: true, errorCode: true, errorMessage: true,
        },
      })
      if (!existing) throw e
      return { created: false, existing }
    }
    throw e
  }
}

/**
 * Execute a financial command with idempotency protection.
 *
 * If `key` is undefined, idempotency is disabled and the command runs
 * directly.
 *
 * The `fn` callback receives no arguments — it must close over the
 * caller's transaction or use its own. The caller is responsible for
 * running the actual financial mutation inside `prisma.$transaction`.
 * This function only manages the IdempotencyKey lifecycle.
 */
export async function withIdempotency<T>(
  ctx: FinancialContext,
  key: string | undefined,
  commandType: string,
  requestPayload: unknown,
  fn: () => Promise<FinancialResult<T>>,
): Promise<FinancialResult<T>> {
  if (!key) return fn()

  const prisma = ctx.db || globalDb
  const requestHash = hashRequest(requestPayload)

  // Try to insert a `pending` record. If the key is new, this call wins
  // the race and we proceed to execute the command.
  const insertResult = await tryInsertPending(prisma, ctx, key, commandType, requestHash)

  if (!insertResult.created) {
    const existing = insertResult.existing

    if (existing.requestHash === requestHash) {
      // Same key, same request hash → replay or wait.
      if (existing.status === 'completed') {
        // Replay the cached result.
        if (existing.resultJson) {
          try {
            return JSON.parse(existing.resultJson) as FinancialResult<T>
          } catch {
            // Fall through to replay-by-id if JSON is corrupt.
          }
        }
        return ok({ idempotentReplay: true, resultId: existing.resultId } as T)
      }
      if (existing.status === 'pending') {
        return err('IDEMPOTENCY_PENDING', 'A command with this idempotency key is already in progress')
      }
      // status === 'failed' — retry path.
      return retryFailed(ctx, existing.id, key, commandType, requestHash, fn)
    }

    // Same key, different request → conflict.
    return err('IDEMPOTENCY_CONFLICT', 'Idempotency key was used with a different request', {
      key: ['This key was previously used with a different request body'],
    })
  }

  // We won the race — execute the command and update the record.
  const idempotencyId = insertResult.id
  try {
    const result = await fn()
    await prisma.idempotencyKey.update({
      where: { id: idempotencyId },
      data: {
        status: result.ok ? 'completed' : 'failed',
        resultId: result.ok ? ((result.data as { id?: string } | null)?.id ?? 'success') : null,
        resultJson: JSON.stringify(result),
        errorCode: result.ok ? null : (result.error?.code ?? null),
        errorMessage: result.ok ? null : (result.error?.message ?? null),
        completedAt: new Date(),
      },
    })
    return result
  } catch (e) {
    await prisma.idempotencyKey.update({
      where: { id: idempotencyId },
      data: {
        status: 'failed',
        errorCode: 'INTERNAL_ERROR',
        errorMessage: e instanceof Error ? e.message : 'unknown error',
        completedAt: new Date(),
      },
    })
    throw e
  }
}

/**
 * Retry a previously-failed idempotent command. Uses SELECT ... FOR UPDATE
 * on the IdempotencyKey row so two concurrent retries serialise: the first
 * retry to acquire the lock runs the command; the second sees
 * `status='completed'` or `'pending'` and replays / waits.
 */
async function retryFailed<T>(
  ctx: FinancialContext,
  idempotencyId: string,
  _key: string,
  commandType: string,
  requestHash: string,
  fn: () => Promise<FinancialResult<T>>,
): Promise<FinancialResult<T>> {
  const prisma = ctx.db || globalDb

  // Lock the row, check its status, and either replay or claim the retry.
  const earlyReturn = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT * FROM "IdempotencyKey" WHERE "id" = ${idempotencyId} FOR UPDATE`
    const fresh = await tx.idempotencyKey.findUnique({
      where: { id: idempotencyId },
      select: { status: true, requestHash: true, resultId: true, resultJson: true },
    })
    if (!fresh) {
      return err('IDEMPOTENCY_CONFLICT', 'Idempotency record vanished during retry') as FinancialResult<T>
    }
    if (fresh.status === 'completed') {
      if (fresh.resultJson) {
        try {
          return JSON.parse(fresh.resultJson) as FinancialResult<T>
        } catch {
          // fall through
        }
      }
      return ok({ idempotentReplay: true, resultId: fresh.resultId } as T)
    }
    if (fresh.status === 'pending') {
      return err('IDEMPOTENCY_PENDING', 'A concurrent retry is in progress') as FinancialResult<T>
    }
    // status === 'failed' and we hold the lock — mark as pending and commit.
    await tx.idempotencyKey.update({
      where: { id: idempotencyId },
      data: { status: 'pending', commandType, requestHash, completedAt: null },
    })
    return null
  })

  if (earlyReturn) return earlyReturn

  // Run the command outside the lock transaction.
  try {
    const result = await fn()
    await prisma.idempotencyKey.update({
      where: { id: idempotencyId },
      data: {
        status: result.ok ? 'completed' : 'failed',
        resultId: result.ok ? ((result.data as { id?: string } | null)?.id ?? 'success') : null,
        resultJson: JSON.stringify(result),
        errorCode: result.ok ? null : (result.error?.code ?? null),
        errorMessage: result.ok ? null : (result.error?.message ?? null),
        completedAt: new Date(),
      },
    })
    return result
  } catch (e) {
    await prisma.idempotencyKey.update({
      where: { id: idempotencyId },
      data: {
        status: 'failed',
        errorCode: 'INTERNAL_ERROR',
        errorMessage: e instanceof Error ? e.message : 'unknown error',
        completedAt: new Date(),
      },
    })
    throw e
  }
}
