import { handleApiError } from '@/lib/api-handler'
/** Sign-out endpoint — delegates to NextAuth's built-in signOut flow. */
export const dynamic = 'force-dynamic'

export async function POST() {
  try {

  // NextAuth's /api/auth/signout handles the actual cookie clear.
  // This route exists so the frontend can POST to a stable path.
  return Response.redirect('/api/auth/signout', 303)
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}
