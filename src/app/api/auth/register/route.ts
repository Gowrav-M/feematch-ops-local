/**
 * Dev-only registration endpoint.
 *
 * Available ONLY when `NODE_ENV === 'development'` AND
 * `ENABLE_DEV_LOGIN === 'true'`. The build-time constant check means
 * this route is dead-code-eliminated in production builds (Next.js
 * inlines `process.env.NODE_ENV` during build).
 */

import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { registerSchema, parseBody, apiError } from '@/lib/validation'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

const ENABLED =
  process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_LOGIN === 'true'

export async function POST(req: Request) {
  try {

  if (!ENABLED) {
    return NextResponse.json({ error: 'not available' }, { status: 404 })
  }

  const body = await req.json().catch(() => null)
  if (!body) return apiError('invalid JSON body', 400)

  const parsed = parseBody(registerSchema, body)
  if (!parsed.ok) return parsed.response

  const { email, password, name, organizationName } = parsed.value

  const existing = await db.user.findUnique({ where: { email: email.toLowerCase() } })
  if (existing) return apiError('email already registered', 409)

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await db.user.create({
    data: {
      email: email.toLowerCase(),
      name: name || null,
      passwordHash,
      emailVerified: new Date(),
      active: true,
    },
  })

  // Create an organisation + owner membership for the new user.
  const org = await db.organization.create({
    data: {
      name: organizationName || `${name || email.split('@')[0]}'s Institute`,
      isDemo: false,
      retentionDays: 2555,
    },
  })
  await db.organizationMember.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      role: 'owner',
      active: true,
    },
  })

  return NextResponse.json({ ok: true, userId: user.id, organizationId: org.id })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
