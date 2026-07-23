/**
 * FeeMatch Ops — Financial Service Layer Types (Checkpoint 3).
 *
 * Shared types, Zod schemas, and result types for all financial commands.
 */
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'

export type Db = PrismaClient

// ─── Financial Command Context ───

export interface FinancialContext {
  db: Db
  organizationId: string
  userId: string
  userName: string
  userRole: string
  correlationId?: string
}

// ─── Result Types ───

export interface FinancialResult<T = unknown> {
  ok: boolean
  data?: T
  error?: {
    code: string
    message: string
    fieldErrors?: Record<string, string[]>
  }
}

export function ok<T>(data: T): FinancialResult<T> {
  return { ok: true, data }
}

export function err(code: string, message: string, fieldErrors?: Record<string, string[]>): FinancialResult<never> {
  return { ok: false, error: { code, message, fieldErrors } }
}

// ─── Zod Schemas ───

export const allocatePaymentSchema = z.object({
  paymentId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  feeInstanceId: z.string().min(1).max(100),
  amount: z.instanceof(Object).refine((v) => {
    const n = Number(v)
    return n > 0 && n < 1e12
  }, 'Amount must be greater than zero'),
  idempotencyKey: z.string().min(1).max(200).optional(),
  note: z.string().max(500).optional(),
})

export const splitPaymentSchema = z.object({
  paymentId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  allocations: z.array(z.object({
    feeInstanceId: z.string().min(1).max(100),
    amount: z.number().positive(),
  })).min(1).max(20),
  idempotencyKey: z.string().min(1).max(200).optional(),
  note: z.string().max(500).optional(),
})

export const issueRefundSchema = z.object({
  paymentId: z.string().min(1).max(100),
  amount: z.number().positive(),
  reason: z.string().min(1).max(500),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

export const reverseAllocationSchema = z.object({
  allocationId: z.string().min(1).max(100),
  reason: z.string().min(1).max(500),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

export const reverseRefundSchema = z.object({
  refundId: z.string().min(1).max(100),
  reason: z.string().min(1).max(500),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

export const markDuplicateSchema = z.object({
  paymentId: z.string().min(1).max(100),
  originalPaymentId: z.string().min(1).max(100),
  reason: z.string().min(1).max(500),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

export const createPaymentSchema = z.object({
  type: z.enum(['bank', 'upi', 'gateway', 'cash', 'manual']),
  amount: z.number().positive(),
  payerName: z.string().max(200).optional(),
  payerPhone: z.string().max(20).optional(),
  utr: z.string().max(100).optional(),
  reference: z.string().max(200).optional(),
  paidAt: z.string().datetime().optional(),
  sourceId: z.string().max(100).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

// ─── Decimal Helpers ───

import { Decimal } from '@prisma/client/runtime/library'

export function toDecimal(v: any): Decimal {
  if (v instanceof Decimal) return v
  return new Decimal(v?.toString() ?? '0')
}

export function decimalToNumber(v: any): number {
  return toDecimal(v).toNumber()
}

export function isPositive(v: any): boolean {
  return toDecimal(v).gt(0)
}

export function isZero(v: any): boolean {
  return toDecimal(v).isZero()
}

export function isNegative(v: any): boolean {
  return toDecimal(v).isNegative()
}
