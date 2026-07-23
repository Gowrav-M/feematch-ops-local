/**
 * FeeMatch Ops — Idempotency Manager (Checkpoint 3).
 *
 * Provides idempotent execution of financial commands. Each command can
 * accept an idempotency key. The same key with the same request returns
 * the original result. The same key with a different request is rejected.
 */
import { db as globalDb } from '@/lib/db'
import { FinancialResult, ok, err, FinancialContext } from './types'
import crypto from 'crypto'

/**
 * Hash a request payload to a deterministic fingerprint.
 */
export function hashRequest(payload: unknown): string {
  const json = JSON.stringify(payload, Object.keys(payload as object || {}).sort())
  return crypto.createHash('sha256').update(json).digest('hex')
}

/**
 * Execute a financial command with idempotency protection.
 *
 * If the key was used before:
 * - Same request hash → return cached result
 * - Different request hash → reject (409)
 *
 * If the key is new:
 * - Create an IdempotencyKey record (status=pending)
 * - Execute the command
 * - Update the record with the result (status=completed or failed)
 *
 * @param ctx Financial context
 * @param key Idempotency key (if not provided, no idempotency is applied)
 * @param commandType Command type (e.g. 'allocatePayment')
 * @param requestPayload The request payload (for fingerprinting)
 * @param fn The async function to execute
 * @returns The result of the command
 */
export async function withIdempotency<T>(
  ctx: FinancialContext,
  key: string | undefined,
  commandType: string,
  requestPayload: unknown,
  fn: () => Promise<FinancialResult<T>>,
): Promise<FinancialResult<T>> {
  // If no key, just execute
  if (!key) return fn()

  const requestHash = hashRequest(requestPayload)
  const prisma = ctx.db || globalDb

  // Check if key already exists
  const existing = await prisma.idempotencyKey.findUnique({
    where: {
      organizationId_key: {
        organizationId: ctx.organizationId,
        key,
      },
    },
  })

  if (existing) {
    // Same key, same request → return cached result
    if (existing.requestHash === requestHash) {
      if (existing.status === 'completed' && existing.resultId) {
        return ok({
          idempotentReplay: true,
          resultId: existing.resultId,
        } as T)
      }
      if (existing.status === 'pending') {
        return err('IDEMPOTENCY_PENDING', 'A command with this idempotency key is already in progress')
      }
      // Failed previous attempt — allow retry
    } else {
      // Same key, different request → reject
      return err('IDEMPOTENCY_CONFLICT', 'Idempotency key was used with a different request', {
        key: ['This key was previously used with a different request body'],
      })
    }
  }

  // Create pending idempotency record
  const idempotencyRecord = await prisma.idempotencyKey.create({
    data: {
      organizationId: ctx.organizationId,
      key,
      commandType,
      requestHash,
      status: 'pending',
    },
  })

  try {
    const result = await fn()

    // Update idempotency record
    await prisma.idempotencyKey.update({
      where: { id: idempotencyRecord.id },
      data: {
        status: result.ok ? 'completed' : 'failed',
        resultId: result.ok ? (result.data as any)?.id || 'success' : null,
        completedAt: new Date(),
      },
    })

    return result
  } catch (e: any) {
    // Mark as failed
    await prisma.idempotencyKey.update({
      where: { id: idempotencyRecord.id },
      data: {
        status: 'failed',
        completedAt: new Date(),
      },
    })
    throw e
  }
}
