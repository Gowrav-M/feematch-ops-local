// @ts-nocheck
/**
 * Capture screenshots for the ledger-and-mobile-fix round.
 * Output: /home/z/my-project/release/ledger-mobile-fix/screenshots/
 */
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createHash } from 'crypto'
import { readFileSync } from 'node:fs'

const BASE = 'http://localhost:3000'
const OUT = '/home/z/my-project/release/ledger-mobile-fix/screenshots'
mkdirSync(OUT, { recursive: true })
mkdirSync(resolve(OUT, 'mobile'), { recursive: true })

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()

  const go = async (url, wait = 1800) => {
    await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForTimeout(wait)
  }

  // 1. Fee Ledger (updated with corrected formula + labels)
  console.log('[1] fee-ledger-breakdown.png')
  await go('/?view=fee-ledger', 2000)
  await page.setViewportSize({ width: 1800, height: 900 })
  await page.waitForTimeout(500)
  const tc = page.locator('.overflow-auto.custom-scroll').first()
  if (await tc.count()) { await tc.evaluate((el) => { el.scrollLeft = 200 }); await page.waitForTimeout(300) }
  await page.screenshot({ path: resolve(OUT, 'fee-ledger-breakdown.png') })
  await page.setViewportSize({ width: 1440, height: 900 })

  // 2. Student Account (credit balance)
  console.log('[2] student-account-view.png')
  await go('/?view=students', 2000)
  const sr = page.locator('table tbody tr').first()
  if (await sr.count()) {
    await sr.click()
    await page.waitForTimeout(1800)
    const ch = page.getByText(/credit balance explanation/i).first()
    if (await ch.count()) { await ch.scrollIntoViewIfNeeded(); await page.waitForTimeout(400) }
    await page.screenshot({ path: resolve(OUT, 'student-account-view.png') })
  }

  // 3. Overview (reconciliation breakdown)
  console.log('[3] overview-reconciliation-breakdown.png')
  await go('/', 2000)
  const bh = page.getByText(/reconciliation breakdown/i).first()
  if (await bh.count()) { await bh.scrollIntoViewIfNeeded(); await page.waitForTimeout(400) }
  await page.screenshot({ path: resolve(OUT, 'overview-reconciliation-breakdown.png') })

  // 4. Mobile screenshots — 4 DISTINCT workflow states at 390px
  await page.setViewportSize({ width: 390, height: 844 })

  // 4a. Queue
  console.log('[4a] mobile-reconciliation-queue.png')
  await go('/?view=reconciliation', 2500)
  await page.screenshot({ path: resolve(OUT, 'mobile', 'mobile-reconciliation-queue.png') })

  // 4b. Evidence — click first payment to open evidence/detail
  console.log('[4b] mobile-reconciliation-evidence.png')
  await go('/?view=reconciliation', 2500)
  // Click first payment button in the queue
  const evBtns = page.locator('button:has-text("₹")')
  const evCount = await evBtns.count()
  if (evCount > 0) {
    for (let i = 0; i < evCount; i++) {
      const btn = evBtns.nth(i)
      const text = await btn.textContent()
      if (text && text.includes('₹') && text.length > 20) {
        try { await btn.click({ timeout: 3000 }); await page.waitForTimeout(2000); break } catch {}
      }
    }
  }
  // Scroll to show evidence section
  await page.evaluate(() => window.scrollBy(0, 200))
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(OUT, 'mobile', 'mobile-reconciliation-evidence.png') })

  // 4c. Match candidate — navigate through workflow to reach the match step
  console.log('[4c] mobile-reconciliation-match.png')
  await go('/?view=reconciliation', 2500)
  // Click first payment to enter Evidence step
  const matchBtns = page.locator('button:has-text("₹")')
  const matchBtnCount = await matchBtns.count()
  if (matchBtnCount > 0) {
    for (let i = 0; i < matchBtnCount; i++) {
      const btn = matchBtns.nth(i)
      const text = await btn.textContent()
      if (text && text.includes('₹') && text.length > 20) {
        try { await btn.click({ timeout: 3000 }); await page.waitForTimeout(2000); break } catch {}
      }
    }
  }
  // Click "Review matches" to enter Match step
  const reviewMatchBtn = page.getByRole('button', { name: /review matches/i }).first()
  if (await reviewMatchBtn.count()) {
    try { await reviewMatchBtn.click({ timeout: 3000 }); await page.waitForTimeout(2000) } catch {}
  }
  await page.screenshot({ path: resolve(OUT, 'mobile', 'mobile-reconciliation-match.png') })

  // 4d. Allocation confirmation — navigate through the mobile workflow to
  // reach the split/allocation dialog:
  //   Queue → click payment button → Evidence → "Review matches" → Match → "Split payment"
  console.log('[4d] mobile-reconciliation-confirmation.png')
  await go('/?view=reconciliation', 2500)
  // Step 1: click first payment button in the queue
  const confBtns = page.locator('button:has-text("₹")')
  const confBtnCount = await confBtns.count()
  if (confBtnCount > 0) {
    for (let i = 0; i < confBtnCount; i++) {
      const btn = confBtns.nth(i)
      const text = await btn.textContent()
      if (text && text.includes('₹') && text.length > 20) {
        try { await btn.click({ timeout: 3000 }); await page.waitForTimeout(2000); break } catch {}
      }
    }
  }
  // Step 2: click "Review matches" button to enter Match step
  const reviewBtn = page.getByRole('button', { name: /review matches/i }).first()
  if (await reviewBtn.count()) {
    try { await reviewBtn.click({ timeout: 3000 }); await page.waitForTimeout(2000) } catch {}
  }
  // Step 3: wait for "Split payment" button to appear (suggestions must load first)
  try {
    await page.waitForSelector('button:has-text("Split payment")', { timeout: 8000 })
    const splitBtn = page.getByRole('button', { name: /split payment/i }).first()
    await splitBtn.click({ timeout: 3000 })
    await page.waitForTimeout(2000)
  } catch {}
  await page.screenshot({ path: resolve(OUT, 'mobile', 'mobile-reconciliation-confirmation.png') })

  await browser.close()

  // Compute SHA-256 for all screenshots
  console.log('\n=== Screenshot SHA-256 hashes ===')
  const files = [
    'fee-ledger-breakdown.png',
    'student-account-view.png',
    'overview-reconciliation-breakdown.png',
    'mobile/mobile-reconciliation-queue.png',
    'mobile/mobile-reconciliation-evidence.png',
    'mobile/mobile-reconciliation-match.png',
    'mobile/mobile-reconciliation-confirmation.png',
  ]
  const hashes = {}
  for (const f of files) {
    const buf = readFileSync(resolve(OUT, f))
    const hash = createHash('sha256').update(buf).digest('hex')
    hashes[f] = hash
    console.log(`  ${f}: ${hash}`)
  }
  // Verify the 4 mobile screenshots are distinct
  const mobileHashes = [
    hashes['mobile/mobile-reconciliation-queue.png'],
    hashes['mobile/mobile-reconciliation-evidence.png'],
    hashes['mobile/mobile-reconciliation-match.png'],
    hashes['mobile/mobile-reconciliation-confirmation.png'],
  ]
  const unique = new Set(mobileHashes)
  console.log(`\nMobile screenshot distinctness: ${unique.size}/4 unique hashes`)
  if (unique.size === 4) {
    console.log('✓ PASS — all 4 mobile screenshots are distinct')
  } else {
    console.log('✗ FAIL — some mobile screenshots are identical')
  }
}
main().catch(e => { console.error(e); process.exit(1) })
