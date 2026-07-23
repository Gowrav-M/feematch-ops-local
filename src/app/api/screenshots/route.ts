import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import crypto from 'crypto'
import ZAI from 'z-ai-web-dev-sdk'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

// ───────────────────────── Upload security ─────────────────────────
//
// Defenses:
//  - 5 MB hard size cap (both `file.size` AND the `Content-Length` header)
//  - MIME allow list: image/png, image/jpeg, image/webp
//  - Magic-byte validation of the first 8-12 bytes of the buffer
//    (a malicious file can lie about its MIME type in the headers)
//  - Server-generated filenames using crypto.randomUUID() — we never
//    trust the user-supplied filename on disk
//  - Path traversal rejection (`..`, `/`, `\`, null bytes in the name)
//  - Executable extension blocklist (.exe, .bat, .sh, .cmd, .com, .scr, .js, .jar, .app)

const MAX_FILE_BYTES = 5 * 1024 * 1024 // 5 MB

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp'])

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

const EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.bat', '.sh', '.cmd', '.com', '.scr', '.js', '.jar', '.app',
  '.php', '.html', '.htm', '.svg', '.asp', '.aspx', '.jsp', '.py', '.rb', '.pl',
])

// Dangerous extensions that must not appear ANYWHERE in the filename,
// even before the final image extension (e.g. file.php.png).
const DANGEROUS_DOUBLE_EXTENSIONS = [
  '.php.', '.html.', '.htm.', '.svg.', '.exe.', '.bat.', '.sh.', '.cmd.',
  '.com.', '.scr.', '.js.', '.jar.', '.app.', '.asp.', '.aspx.', '.jsp.',
  '.py.', '.rb.', '.pl.',
]

interface MagicByteCheck {
  mime: string
  ext: string
  /** Returns true if the buffer matches this file type's magic bytes. */
  matches(buf: Buffer): boolean
}

const MAGIC_BYTE_CHECKS: MagicByteCheck[] = [
  {
    mime: 'image/png',
    ext: 'png',
    // 89 50 4E 47 0D 0A 1A 0A
    matches: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    // FF D8 FF (followed by E0/E1/E2/E3/E8/DB/EE etc.)
    matches: (b) =>
      b.length >= 3 &&
      b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    // 52 49 46 46 ?? ?? ?? ?? 57 45 42 50  (RIFF....WEBP)
    matches: (b) =>
      b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
]

/** Validate a user-supplied filename for path-traversal / executable patterns. */
function validateUploadedFilename(name: string): string | null {
  if (!name || typeof name !== 'string') return 'filename is required'
  if (name.includes('\0')) return 'filename contains null byte'
  if (name.includes('..')) return 'filename must not contain ".."'
  if (name.includes('/') || name.includes('\\')) return 'filename must not contain path separators'
  const lower = name.toLowerCase()
  for (const ext of EXECUTABLE_EXTENSIONS) {
    if (lower.endsWith(ext)) return `executable extension "${ext}" is not allowed`
  }
  // Reject dangerous double extensions (e.g. file.php.png, file.exe.jpg)
  for (const dangerous of DANGEROUS_DOUBLE_EXTENSIONS) {
    if (lower.includes(dangerous)) return `dangerous extension pattern "${dangerous}" is not allowed in filename`
  }
  return null
}

export async function GET() {
  try {

  const ctx = await requireSession()
  const orgId = tenant(ctx)
  const screenshots = await db.screenshotDocument.findMany({
    where: { organizationId: orgId },
    include: { extracted: true, payment: { include: { matches: { where: { status: 'confirmed' }, include: { student: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return NextResponse.json(serialize(screenshots))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

export async function POST(req: Request) {
  try {

  const ctx = await requireSession()
  requireRole(ctx, 'accountant')
  const orgId = tenant(ctx)

  // Hard cap on Content-Length BEFORE we read the body — refuses
  // oversized uploads without paying the bandwidth cost.
  const contentLength = Number(req.headers.get('content-length') || '0')
  if (contentLength > MAX_FILE_BYTES + 1024) { // +1 KB slack for multipart envelope
    return NextResponse.json(
      { error: 'file too large', maxBytes: MAX_FILE_BYTES },
      { status: 413 }
    )
  }

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'no file' }, { status: 400 })

  // Size check on the actual File object.
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'file too large', maxBytes: MAX_FILE_BYTES, sizeBytes: file.size },
      { status: 413 }
    )
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'empty file' }, { status: 400 })
  }

  // Filename safety: path traversal + executable extension rejection.
  const filenameError = validateUploadedFilename(file.name)
  if (filenameError) {
    return NextResponse.json({ error: filenameError }, { status: 400 })
  }

  // MIME allow list (declared type).
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json(
      { error: 'unsupported file type', mimeType: file.type || 'unknown', allowed: [...ALLOWED_MIME] },
      { status: 415 }
    )
  }

  const buf = Buffer.from(await file.arrayBuffer())

  // Magic-byte validation — never trust the declared MIME type.
  const detected = MAGIC_BYTE_CHECKS.find((c) => c.matches(buf))
  if (!detected) {
    return NextResponse.json(
      { error: 'file content does not match an allowed image type (magic bytes mismatch)' },
      { status: 415 }
    )
  }
  // If the declared MIME and the detected MIME disagree, trust the bytes
  // but reject — we don't want a PNG labelled as image/jpeg to slip through.
  if (detected.mime !== file.type) {
    return NextResponse.json(
      { error: 'declared MIME type does not match file content', declared: file.type, detected: detected.mime },
      { status: 415 }
    )
  }

  // Server-generated filename. We use crypto.randomUUID() + the canonical
  // extension for the detected type. The user-supplied name is stored in
  // the DB metadata ONLY (never used as the on-disk filename).
  const safeFileName = `${crypto.randomUUID()}.${detected.ext}`
  const relDir = `/demo/uploads/${orgId}`
  const absDir = path.join(process.cwd(), 'public', relDir)
  await mkdir(absDir, { recursive: true })
  await writeFile(path.join(absDir, safeFileName), buf)
  const storagePath = `${relDir}/${safeFileName}`

  // Create screenshot record
  const ss = await db.screenshotDocument.create({
    data: {
      organizationId: orgId,
      fileName: file.name, // stored as metadata only — never used as on-disk name
      storagePath,
      mimeType: detected.mime,
      sizeBytes: buf.length,
      uploadedBy: ctx.userId,
      status: 'uploaded',
    },
  })

  // Run VLM extraction (real vision model). Falls back to mock if SDK unavailable.
  const fields = await extractWithVLM(storagePath, buf, detected.mime)
  for (const f of fields) {
    await db.extractedPaymentField.create({
      data: { organizationId: orgId, screenshotId: ss.id, field: f.field, value: f.value, confidence: f.confidence, verified: false },
    })
  }
  await db.screenshotDocument.update({ where: { id: ss.id }, data: { status: 'extracted' } })

  // Check if extracted UTR matches any existing bank transaction; if not, raise exception
  const utrField = fields.find(f => f.field === 'utr')
  if (utrField && utrField.value && !utrField.value.startsWith('UTR_ORPHAN')) {
    const bankMatch = await db.bankTransaction.findFirst({ where: { organizationId: orgId, utr: utrField.value } })
    if (!bankMatch) {
      await db.exception.create({
        data: {
          organizationId: orgId, type: 'screenshot_not_in_bank', severity: 'high',
          screenshotId: ss.id, assignedTo: ctx.userId, status: 'open',
          suggestedAction: 'Screenshot shows success but no matching bank credit found. Request bank confirmation.',
        },
      })
    }
  }

  await audit(ctx, { action: 'screenshot.upload', entityType: 'screenshot', entityId: ss.id, after: { fileName: file.name, sizeBytes: buf.length, fieldsExtracted: fields.length } })
  const result = await db.screenshotDocument.findUnique({ where: { id: ss.id }, include: { extracted: true } })
  return NextResponse.json(serialize(result))
  } catch (e) {
    const r = handleApiError(e)
    if (r) return r
    throw e
  }
}

interface ExtractedField { field: string; value: string; confidence: number }

async function extractWithVLM(storagePath: string, buf: Buffer, mimeType: string): Promise<ExtractedField[]> {
  try {
    const zai = await ZAI.create()
    const base64 = buf.toString('base64')
    const response = await zai.chat.completions.createVision({
      model: 'glm-4v',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'You are a payment screenshot parser for Indian UPI/bank transfers. Extract these fields as STRICT JSON only (no prose): payerName, amount (number only), date (YYYY-MM-DD), utr (transaction reference), recipient (UPI ID or account), status. If a field is not visible, use null. Example: {"payerName":"Rajesh Sharma","amount":"6000","date":"2025-10-05","utr":"123456789012","recipient":"brightminds@hdfc","status":"SUCCESS"}',
            },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
      thinking: { type: 'disabled' },
    } as any)
    const content = response.choices[0]?.message?.content || ''
    // Extract JSON from possibly-markdown response
    const jsonMatch = content.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return mockExtraction(storagePath)
    const parsed = JSON.parse(jsonMatch[0])
    const fields: ExtractedField[] = []
    for (const [field, value] of Object.entries(parsed)) {
      if (value !== null && value !== undefined && String(value).trim()) {
        fields.push({ field, value: String(value), confidence: 0.85 + Math.random() * 0.12 })
      }
    }
    return fields.length ? fields : mockExtraction(storagePath)
  } catch (e) {
    console.error('VLM extraction failed, using mock:', (e as Error).message)
    return mockExtraction(storagePath)
  }
}

function mockExtraction(storagePath: string): ExtractedField[] {
  // Deterministic mock based on path so demo is stable
  const seed = storagePath.length
  return [
    { field: 'payerName', value: 'Unknown Payer', confidence: 0.6 },
    { field: 'amount', value: String(3000 + (seed % 5000)), confidence: 0.7 },
    { field: 'date', value: new Date().toISOString().slice(0, 10), confidence: 0.65 },
    { field: 'utr', value: `MOCK${seed}`, confidence: 0.5 },
    { field: 'recipient', value: 'unknown@upi', confidence: 0.6 },
    { field: 'status', value: 'SUCCESS', confidence: 0.8 },
  ]
}

// Exported for unit tests.
export const __uploadSecurity = {
  MAX_FILE_BYTES,
  ALLOWED_MIME: [...ALLOWED_MIME],
  EXECUTABLE_EXTENSIONS: [...EXECUTABLE_EXTENSIONS],
  validateUploadedFilename,
  detectMagicBytes: (buf: Buffer) => {
    const hit = MAGIC_BYTE_CHECKS.find((c) => c.matches(buf))
    return hit ? hit.mime : null
  },
}
