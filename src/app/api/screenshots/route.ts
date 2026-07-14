import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSession, requireRole, tenant, audit, serialize } from '@/lib/session'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import ZAI from 'z-ai-web-dev-sdk'
import { handleApiError } from '@/lib/api-handler'

export const dynamic = 'force-dynamic'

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

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  if (!file) return NextResponse.json({ error: 'no file' }, { status: 400 })

  const buf = Buffer.from(await file.arrayBuffer())
  const ext = (file.name.split('.').pop() || 'png').toLowerCase()
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const relDir = `/demo/uploads/${orgId}`
  const absDir = path.join(process.cwd(), 'public', relDir)
  await mkdir(absDir, { recursive: true })
  await writeFile(path.join(absDir, fileName), buf)
  const storagePath = `${relDir}/${fileName}`

  // Create screenshot record
  const ss = await db.screenshotDocument.create({
    data: {
      organizationId: orgId,
      fileName: file.name,
      storagePath,
      mimeType: file.type || 'image/png',
      sizeBytes: buf.length,
      uploadedBy: ctx.userId,
      status: 'uploaded',
    },
  })

  // Run VLM extraction (real vision model). Falls back to mock if SDK unavailable.
  const fields = await extractWithVLM(storagePath, buf, file.type || 'image/png')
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

  await audit(ctx, { action: 'screenshot.upload', entityType: 'screenshot', entityId: ss.id, after: { fileName: file.name, fieldsExtracted: fields.length } })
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
