/**
 * FeeMatch Ops — Financial API response helpers (Checkpoint 3).
 *
 * The financial service layer returns `FinancialResult<T>` values. API
 * routes need to convert these to NextResponse objects with the correct
 * HTTP status code and the consistent response envelope:
 *
 *   Success: { "ok": true, "data": {...} }
 *   Error:   { "ok": false, "error": { "code": "...", "message": "...", "fieldErrors": {} } }
 */
import { NextResponse } from 'next/server'
import type { FinancialResult } from './types'
import { toHttpStatus } from './errors'
import { UnauthorizedError, ForbiddenError } from '@/lib/permissions'

/**
 * Convert a `FinancialResult` to a NextResponse.
 * - `ok: true`  → 200 with `{ ok: true, data }`
 * - `ok: false` → HTTP status from `toHttpStatus(code)` with `{ ok: false, error }`
 */
export function toNextResponse<T>(result: FinancialResult<T>): NextResponse {
  if (result.ok) {
    return NextResponse.json({ ok: true, data: result.data })
  }
  const status = toHttpStatus(result.error.code)
  return NextResponse.json(
    { ok: false, error: result.error },
    { status }
  )
}

/**
 * Convert an auth/permission error or a Zod error to a NextResponse.
 * Returns null if the error is not recognised — the caller should re-throw.
 */
export function financialHandleError(e: unknown): NextResponse | null {
  if (e instanceof UnauthorizedError) {
    return NextResponse.json(
      { ok: false, error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } },
      { status: 401 }
    )
  }
  if (e instanceof ForbiddenError) {
    return NextResponse.json(
      { ok: false, error: { code: 'AUTH_FORBIDDEN', message: `Requires ${e.required}` } },
      { status: 403 }
    )
  }
  // Zod errors
  if (e && typeof e === 'object' && 'issues' in e && Array.isArray((e as { issues: unknown[] }).issues)) {
    return NextResponse.json(
      { ok: false, error: { code: 'VALIDATION_FAILED', message: 'Validation failed', issues: (e as { issues: unknown[] }).issues } },
      { status: 400 }
    )
  }
  return null
}
