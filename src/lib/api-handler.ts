/**
 * FeeMatch Ops — API error helpers (Checkpoint 2).
 *
 * Centralised error → NextResponse conversion so individual route handlers
 * don't need a try/catch in every method. Routes that already have their
 * own try/catch can call `handleApiError(e)` from inside it.
 */

import { NextResponse } from 'next/server'
import { UnauthorizedError, ForbiddenError } from '@/lib/permissions'

/** Convert a thrown auth/permission error into a JSON response. */
export function handleApiError(e: unknown): NextResponse | null {
  if (e instanceof UnauthorizedError) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  }
  if (e instanceof ForbiddenError) {
    return NextResponse.json(
      { error: 'forbidden', required: e.required, your: e.your },
      { status: 403 }
    )
  }
  // Add Zod-safe-parse error conversion as a convenience.
  if (e && typeof e === 'object' && 'issues' in e && Array.isArray((e as { issues: unknown[] }).issues)) {
    return NextResponse.json(
      { error: 'validation_failed', issues: (e as { issues: unknown[] }).issues },
      { status: 400 }
    )
  }
  return null
}

/** Wrap an async route handler with automatic auth/permission error conversion. */
export function withErrorHandler<TArgs extends { params: Promise<unknown> }>(
  handler: (req: Request, args: TArgs) => Promise<NextResponse | Response>
): (req: Request, args: TArgs) => Promise<NextResponse | Response> {
  return async (req, args) => {
    try {
      return await handler(req, args)
    } catch (e) {
      const mapped = handleApiError(e)
      if (mapped) return mapped
      throw e
    }
  }
}

/** Wrap a no-arg route handler (e.g. GET /api/overview) with error conversion. */
export function withErrorHandlerNoArgs(
  handler: () => Promise<NextResponse | Response>
): () => Promise<NextResponse | Response> {
  return async () => {
    try {
      return await handler()
    } catch (e) {
      const mapped = handleApiError(e)
      if (mapped) return mapped
      throw e
    }
  }
}
