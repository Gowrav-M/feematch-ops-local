/**
 * FeeMatch Ops — Financial Service Layer Validation (Checkpoint 3).
 *
 * Strict Zod schemas for every financial command. Schemas here are the
 * single source of truth — the API routes and the service layer share them.
 *
 * Money values arrive as JSON numbers from the API and are converted to
 * Prisma `Decimal` inside the service layer. We never perform arithmetic on
 * the floating-point representation; the Zod `.refine` here only validates
 * the value is a positive finite number with at most 2 decimal places.
 */
import { z } from 'zod'

/**
 * Refine a money value: positive, finite, at most 2 decimal places, and
 * less than 1e12 (the Prisma Decimal(12,2) column caps at 999,999,999.99).
 */
const money = z
  .number()
  .finite()
  .refine((n) => n > 0, 'Amount must be greater than zero')
  .refine((n) => n < 1e12, 'Amount exceeds the supported maximum')
  .refine((n) => Math.round(n * 100) === n * 100, 'Amount must have at most 2 decimal places')

/** Optional idempotency key — server-side generated if not supplied. */
const idempotencyKey = z.string().min(8).max(200).optional()

/** Optional note — free-form, capped at 500 chars. */
const note = z.string().max(500).optional()

/** Reason — required for refunds and reversals; capped at 500 chars. */
const reason = z.string().min(1).max(500)

export const createPaymentSchema = z.object({
  type: z.enum(['bank', 'upi', 'gateway', 'cash', 'manual']),
  amount: money,
  payerName: z.string().max(200).optional(),
  payerPhone: z.string().max(20).optional(),
  utr: z.string().min(1).max(100).optional(),
  reference: z.string().max(200).optional(),
  paidAt: z.string().datetime().optional(),
  sourceId: z.string().min(1).max(100).optional(),
  idempotencyKey,
  note,
})

export const allocatePaymentSchema = z.object({
  paymentId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  feeInstanceId: z.string().min(1).max(100),
  amount: money,
  idempotencyKey,
  note,
})

export const splitPaymentSchema = z.object({
  paymentId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  allocations: z
    .array(
      z.object({
        feeInstanceId: z.string().min(1).max(100),
        amount: money,
      })
    )
    .min(1)
    .max(20),
  idempotencyKey,
  note,
})

export const createStudentCreditSchema = z.object({
  studentId: z.string().min(1).max(100),
  paymentId: z.string().min(1).max(100).optional(),
  amount: money,
  source: z.enum(['overpayment', 'adjustment', 'reversal']),
  idempotencyKey,
  note,
})

export const consumeStudentCreditSchema = z.object({
  creditId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  feeInstanceId: z.string().min(1).max(100),
  amount: money,
  idempotencyKey,
  note,
})

export const issueRefundSchema = z.object({
  paymentId: z.string().min(1).max(100),
  amount: money,
  reason,
  idempotencyKey,
  note,
})

export const reverseAllocationSchema = z.object({
  allocationId: z.string().min(1).max(100),
  reason,
  idempotencyKey,
  note,
})

export const reverseRefundSchema = z.object({
  refundId: z.string().min(1).max(100),
  reason,
  idempotencyKey,
  note,
})

export const reverseCreditSchema = z.object({
  creditId: z.string().min(1).max(100),
  reason,
  idempotencyKey,
  note,
})

export const markPaymentDuplicateSchema = z.object({
  paymentId: z.string().min(1).max(100),
  originalPaymentId: z.string().min(1).max(100),
  reason,
  idempotencyKey,
  note,
})

export const unmarkPaymentDuplicateSchema = z.object({
  paymentId: z.string().min(1).max(100),
  reason,
  idempotencyKey,
  note,
})

export const confirmPaymentMatchSchema = z.object({
  paymentId: z.string().min(1).max(100),
  studentId: z.string().min(1).max(100),
  note,
  idempotencyKey,
})

export const generateReceiptSchema = z.object({
  paymentId: z.string().min(1).max(100),
  idempotencyKey,
  note,
})

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>
export type AllocatePaymentInput = z.infer<typeof allocatePaymentSchema>
export type SplitPaymentInput = z.infer<typeof splitPaymentSchema>
export type CreateStudentCreditInput = z.infer<typeof createStudentCreditSchema>
export type ConsumeStudentCreditInput = z.infer<typeof consumeStudentCreditSchema>
export type IssueRefundInput = z.infer<typeof issueRefundSchema>
export type ReverseAllocationInput = z.infer<typeof reverseAllocationSchema>
export type ReverseRefundInput = z.infer<typeof reverseRefundSchema>
export type ReverseCreditInput = z.infer<typeof reverseCreditSchema>
export type MarkPaymentDuplicateInput = z.infer<typeof markPaymentDuplicateSchema>
export type UnmarkPaymentDuplicateInput = z.infer<typeof unmarkPaymentDuplicateSchema>
export type ConfirmPaymentMatchInput = z.infer<typeof confirmPaymentMatchSchema>
export type GenerateReceiptInput = z.infer<typeof generateReceiptSchema>
