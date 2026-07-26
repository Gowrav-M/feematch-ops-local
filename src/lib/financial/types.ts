/**
 * FeeMatch Ops — Financial Service Layer Types (Checkpoint 3).
 *
 * Shared types, Zod schemas, and result types for all financial commands.
 *
 * `FinancialResult<T>` is a discriminated union so TypeScript narrows
 * `data` / `error` correctly after an `ok` check — no `undefined` access.
 */
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'
import { Decimal } from '@prisma/client/runtime/library'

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
//
// Discriminated union: callers do `if (!result.ok) return result.error.code`
// and TypeScript narrows `result.data` to `T` in the `ok` branch.

export type FinancialResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fieldErrors?: Record<string, string[]> } }

export function ok<T>(data: T): FinancialResult<T> {
  return { ok: true, data }
}

export function err(code: string, message: string, fieldErrors?: Record<string, string[]>): FinancialResult<never> {
  return { ok: false, error: { code, message, fieldErrors } }
}

// ─── Decimal Helpers ───
//
// All money arithmetic uses Prisma Decimal — never JavaScript Float.
// The helpers below convert Prisma row values (Decimal | string | number)
// into Decimal instances for arithmetic, and back to string for storage.

export function toDecimal(v: unknown): Decimal {
  if (v instanceof Decimal) return v
  if (v === null || v === undefined) return new Decimal(0)
  return new Decimal((v as { toString: () => string }).toString())
}

export function decimalToNumber(v: unknown): number {
  return toDecimal(v).toNumber()
}

export function isPositive(v: unknown): boolean {
  return toDecimal(v).gt(0)
}

export function isZero(v: unknown): boolean {
  return toDecimal(v).isZero()
}

export function isNegative(v: unknown): boolean {
  return toDecimal(v).isNegative()
}
