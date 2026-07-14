import { NextResponse } from "next/server";
import { handleApiError } from '@/lib/api-handler'

export async function GET() {
  try {

  return NextResponse.json({ message: "Hello, world!" });
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}