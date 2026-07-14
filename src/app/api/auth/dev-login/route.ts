/**
 * Dev-only login shortcut.
 *
 * Accepts `{ email, password }` and calls NextAuth's credentials provider
 * to set the session cookie. Only available in development builds with
 * `ENABLE_DEV_LOGIN=true`.
 */

import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/auth'
import { signInSchema, parseBody, apiError } from '@/lib/validation'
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
  const parsed = parseBody(signInSchema, body)
  if (!parsed.ok) return parsed.response

  // Delegate to NextAuth's signIn() via direct fetch — easier than
  // reaching into next-auth's internal CSRF flow.
  const baseUrl = process.env.NEXTAUTH_URL || `http://localhost:3000`
  // Fetch CSRF token first
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, { cache: 'no-store' })
  const csrfJson = await csrfRes.json()
  const csrfToken = csrfJson.csrfToken
  const cookies = csrfRes.headers.get('set-cookie') || ''
  const cookieMatch = cookies.match(/fm_csrf_token[^;]*/i)
  const cookieHeader = cookieMatch ? cookieMatch[0] : ''

  const bodyStr = new URLSearchParams({
    email: parsed.value.email,
    password: parsed.value.password,
    csrfToken,
    json: 'true',
  }).toString()

  const signinRes = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      cookie: cookieHeader,
    },
    body: bodyStr,
    redirect: 'manual',
  })

  if (!signinRes.ok && signinRes.status !== 302) {
    return apiError('invalid credentials', 401)
  }

  // Pull the session cookie out of the response and forward it to the client.
  const setCookie = signinRes.headers.get('set-cookie') || ''
  const sessionMatch = setCookie.match(/fm_session[^;]+/i)
  if (!sessionMatch) return apiError('login failed', 401)

  const response = NextResponse.json({ ok: true })
  response.headers.set('set-cookie', setCookie)
  return response
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function GET() {
  try {

  if (!ENABLED) return NextResponse.json({ error: 'not available' }, { status: 404 })
  const session = await getServerSession()
  return NextResponse.json({ session })
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
