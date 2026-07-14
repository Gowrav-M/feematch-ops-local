/**
 * FeeMatch Ops — Zod input validation (Checkpoint 2, Part G).
 *
 * Single source of truth for request body shapes. Every security-sensitive
 * route must call `Schema.parse(body)` and pass the result through.
 * Validation errors return 400 with a consistent JSON envelope.
 */

import { NextResponse } from 'next/server'
import { z } from 'zod'

// ───────────────────────── Error helpers ─────────────────────────

export function apiError(message: string, status: number = 400) {
  return NextResponse.json({ error: message }, { status })
}

export function apiValidationError(issues: z.ZodIssue[]) {
  return NextResponse.json(
    {
      error: 'validation_failed',
      issues: issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    },
    { status: 400 }
  )
}

/** Parse `body` with `schema`. On failure, returns a 400 Response. */
export function parseBody<T>(
  schema: z.ZodType<T>,
  body: unknown
): { ok: true; value: T } | { ok: false; response: NextResponse } {
  const result = schema.safeParse(body)
  if (result.success) return { ok: true, value: result.data }
  return { ok: false, response: apiValidationError(result.error.issues) }
}

// ───────────────────────── Auth ─────────────────────────

export const signInSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(256),
})

export const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(256),
  name: z.string().min(1).max(120).optional(),
  organizationName: z.string().min(1).max(160).optional(),
})

// ───────────────────────── Organisation switching ─────────────────────────

export const switchOrgSchema = z.object({
  organizationId: z.string().min(1).max(120),
  // `role` is intentionally NOT in this schema — see Critical Fix C2.
})

// ───────────────────────── Payment import ─────────────────────────

export const paymentImportMetaSchema = z.object({
  type: z.enum(['bank', 'upi', 'gateway', 'cash', 'manual']),
  sourceId: z.string().min(1).max(120).optional(),
  fileName: z.string().max(255).optional(),
  rowCount: z.number().int().min(0).max(100000).optional(),
})

export const paymentImportRowSchema = z.object({
  amount: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  payerName: z.string().max(200).optional().nullable(),
  payerPhone: z.string().max(40).optional().nullable(),
  utr: z.string().max(120).optional().nullable(),
  reference: z.string().max(200).optional().nullable(),
  paidAt: z.string().or(z.date()),
  notes: z.string().max(500).optional().nullable(),
})

// ───────────────────────── Reconciliation ─────────────────────────

export const matchConfirmSchema = z.object({
  studentId: z.string().min(1).max(120),
  allocations: z
    .array(
      z.object({
        feeInstanceId: z.string().min(1).max(120),
        amount: z.union([z.number(), z.string()]).transform((v) => Number(v)),
      })
    )
    .max(50),
  note: z.string().max(500).optional().nullable(),
})

export const splitSchema = z.object({
  splits: z
    .array(
      z.object({
        studentId: z.string().min(1).max(120),
        amount: z.union([z.number(), z.string()]).transform((v) => Number(v)),
        feeInstanceId: z.string().min(1).max(120).optional(),
      })
    )
    .min(2)
    .max(20),
  note: z.string().max(500).optional().nullable(),
})

export const allocationConfirmSchema = z.object({
  paymentMatchId: z.string().min(1).max(120),
  allocations: z
    .array(
      z.object({
        feeInstanceId: z.string().min(1).max(120),
        amount: z.union([z.number(), z.string()]).transform((v) => Number(v)),
      })
    )
    .max(50),
})

// ───────────────────────── Refunds ─────────────────────────

export const refundSchema = z.object({
  paymentId: z.string().min(1).max(120),
  amount: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  reason: z.string().max(500).optional().nullable(),
})

// ───────────────────────── Webhooks ─────────────────────────
//
// We don't strongly type the provider-specific payloads (Razorpay and
// Cashfree schemas are complex and version-flux). Instead we verify the
// envelope shape and require an `event_id` (or fall back to a derived id).

export const webhookEnvelopeSchema = z
  .object({
    event: z.string().optional(),
    event_id: z.string().optional(),
  })
  .passthrough()

// ───────────────────────── Generic ─────────────────────────

export const idParamSchema = z.object({
  id: z.string().min(1).max(120),
})

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().max(200).optional(),
})
