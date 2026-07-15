/**
 * Upload security tests for /api/screenshots.
 *
 * Verifies:
 *  - Oversized file → 413
 *  - Wrong MIME type → 415
 *  - Wrong magic bytes → 415
 *  - Path-traversal filename → 400
 *  - Executable extension → 400
 *  - Valid PNG → 200
 *
 * Uses the test HTTP server (which uses the test DB).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { loginViaNextAuth, fetchWithCookie, DEV_SERVER_URL } from './test-helpers'

// Minimal valid PNG (8-byte header + IHDR chunk + IEND chunk).
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
function minimalPng(size = 200): Buffer {
  const body = Buffer.alloc(size - PNG_HEADER.length, 0)
  return Buffer.concat([PNG_HEADER, body])
}

// Minimal valid JPEG (FF D8 FF header + minimal body).
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
function minimalJpeg(size = 200): Buffer {
  const body = Buffer.alloc(size - JPEG_HEADER.length, 0)
  return Buffer.concat([JPEG_HEADER, body])
}

// Minimal valid WebP (RIFF....WEBP).
function minimalWebp(size = 200): Buffer {
  const header = Buffer.from([
    0x52, 0x49, 0x46, 0x46, // RIFF
    0x00, 0x00, 0x00, 0x00, // file size (placeholder)
    0x57, 0x45, 0x42, 0x50, // WEBP
  ])
  const body = Buffer.alloc(Math.max(0, size - header.length), 0)
  return Buffer.concat([header, body])
}

describe('Upload security — /api/screenshots', () => {
  let cookie: string

  beforeAll(async () => {
    // Login as finance_manager (has payments.import → accountant-equiv permission).
    const r = await loginViaNextAuth('finance@demo.feematch.in', 'password123', {
      ip: '10.0.3.1',
    })
    cookie = r.cookieHeader
    expect(cookie).toBeTruthy()
  })

  it('rejects an oversized file with 413', async () => {
    // Create a 6 MB PNG (over the 5 MB cap).
    const big = minimalPng(6 * 1024 * 1024)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(big)], { type: 'image/png' }), 'big.png')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(413)
  })

  it('rejects a wrong MIME type with 415', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'application/pdf' }), 'doc.pdf')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(415)
  })

  it('rejects a file with wrong magic bytes with 415', async () => {
    // Declared as image/png but content is plain text.
    const buf = Buffer.from('This is not really a PNG file, just text.')
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'fake.png')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(415)
  })

  it('rejects a path-traversal filename with 400', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), '../../../etc/passwd.png')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(400)
  })

  it('rejects a null-byte filename with 400', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'evil\x00.png')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(400)
  })

  it('rejects an executable extension with 400', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'malicious.exe')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(400)
  })

  it('rejects a .js extension with 400', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'payload.js')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(400)
  })

  it('accepts a valid PNG with 200', async () => {
    const buf = minimalPng(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'screenshot.png')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(200)
    const json = (await res.json()) as { id: string; fileName: string; storagePath: string }
    expect(json.id).toBeTruthy()
    // The on-disk filename is server-generated (UUID), NOT the user-supplied name.
    expect(json.storagePath).toMatch(/[0-9a-f-]{36}\.png$/)
    // The DB stores the original name as metadata only.
    expect(json.fileName).toBe('screenshot.png')
  })

  it('accepts a valid JPEG with 200', async () => {
    const buf = minimalJpeg(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/jpeg' }), 'photo.jpg')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(200)
  })

  it('accepts a valid WebP with 200', async () => {
    const buf = minimalWebp(500)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/webp' }), 'image.webp')
    const res = await fetch(`${DEV_SERVER_URL}/api/screenshots`, {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(res.status).toBe(200)
  })
})

describe('Upload security — unit-level validation', () => {
  it('validateUploadedFilename rejects path traversal', async () => {
    const mod = await import('@/app/api/screenshots/route')
    const { validateUploadedFilename } = mod.__uploadSecurity
    expect(validateUploadedFilename('../etc/passwd')).toBeTruthy()
    expect(validateUploadedFilename('foo/bar.png')).toBeTruthy()
    expect(validateUploadedFilename('foo\\bar.png')).toBeTruthy()
    expect(validateUploadedFilename('evil\x00.png')).toBeTruthy()
  })

  it('validateUploadedFilename rejects executable extensions', async () => {
    const mod = await import('@/app/api/screenshots/route')
    const { validateUploadedFilename } = mod.__uploadSecurity
    for (const ext of ['.exe', '.bat', '.sh', '.cmd', '.com', '.scr', '.js', '.jar', '.app']) {
      expect(validateUploadedFilename(`file${ext}`)).toBeTruthy()
    }
  })

  it('validateUploadedFilename accepts a clean name', async () => {
    const mod = await import('@/app/api/screenshots/route')
    const { validateUploadedFilename } = mod.__uploadSecurity
    expect(validateUploadedFilename('screenshot.png')).toBeNull()
    expect(validateUploadedFilename('my photo.jpg')).toBeNull()
  })

  it('detectMagicBytes identifies PNG, JPEG, WebP', async () => {
    const mod = await import('@/app/api/screenshots/route')
    const { detectMagicBytes } = mod.__uploadSecurity
    expect(detectMagicBytes(minimalPng(100))).toBe('image/png')
    expect(detectMagicBytes(minimalJpeg(100))).toBe('image/jpeg')
    expect(detectMagicBytes(minimalWebp(100))).toBe('image/webp')
    expect(detectMagicBytes(Buffer.from('not an image'))).toBeNull()
  })
})
