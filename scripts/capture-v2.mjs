// @ts-nocheck
/**
 * Capture fresh screenshots for the v2 release.
 * All output goes to /home/z/my-project/release/frontend-final-v2/qa/screenshots/
 *
 * Screenshots captured:
 *   1. payment-detail.png            — business-readable timeline (no raw JSON, "Receipt generated")
 *   2. student-account-view.png      — ₹1,500 credit balance + explanation
 *   3. fee-ledger-breakdown.png      — opening/charge/allocation/credit/closing columns
 *   4. import-upload.png             — file upload dropzone
 *   5. import-grid-preview.png       — spreadsheet grid preview
 *   6. import-mapping.png            — column mapping UI
 *   7. overview-reconciliation-breakdown.png — allocated/credit/unresolved buckets
 *   8. payments-register.png         — verification source + allocated/unallocated columns + total footer
 */
import { chromium } from 'playwright'
import { resolve } from 'node:path'

const BASE = 'http://localhost:3000'
const OUT = '/home/z/my-project/release/frontend-final-v2/qa/screenshots'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()

  const go = async (url, wait = 1800) => {
    await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForTimeout(wait)
  }

  console.log('[1/8] payment-detail.png ...')
  await go('/?view=payments', 2000)
  // Click first "View" button to open payment detail sheet
  const viewBtn = page.getByRole('button', { name: /^view$/i }).first()
  if (await viewBtn.count()) {
    await viewBtn.click()
    await page.waitForTimeout(1800)
    // Scroll to timeline section
    const timelineHeading = page.getByText(/timeline/i).first()
    if (await timelineHeading.count()) {
      await timelineHeading.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: resolve(OUT, 'payment-detail.png') })
    console.log('  saved payment-detail.png')
  }

  console.log('[2/8] student-account-view.png ...')
  await go('/?view=students', 2000)
  // Click first student row to open the detail dialog
  const studentRow = page.locator('table tbody tr').first()
  if (await studentRow.count()) {
    await studentRow.click()
    await page.waitForTimeout(1800)
    // Scroll to the credit balance explanation
    const creditHeading = page.getByText(/credit balance explanation/i).first()
    if (await creditHeading.count()) {
      await creditHeading.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: resolve(OUT, 'student-account-view.png') })
    console.log('  saved student-account-view.png')
  }

  console.log('[3/8] fee-ledger-breakdown.png ...')
  await go('/?view=fee-ledger', 2000)
  // The fee ledger table has 12 columns (Student, Description, Opening, Charge,
  // Discount, Waiver, Allocation, Credit, Refund, Closing, Status, Due) — too
  // wide for 1440px. We capture at a wider viewport so all ledger columns are
  // visible in one screenshot, then restore the viewport.
  await page.setViewportSize({ width: 1800, height: 900 })
  await page.waitForTimeout(500)
  // Scroll the table container horizontally to the right so the ledger columns
  // (Opening, Charge, Discount, Waiver, Allocation, Credit, Refund, Closing)
  // are visible.
  const tableContainer = page.locator('.overflow-auto.custom-scroll').first()
  if (await tableContainer.count()) {
    await tableContainer.evaluate((el) => { el.scrollLeft = 200 })
    await page.waitForTimeout(300)
  }
  await page.screenshot({ path: resolve(OUT, 'fee-ledger-breakdown.png') })
  console.log('  saved fee-ledger-breakdown.png')
  // Restore viewport
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(300)

  console.log('[4/8] import-upload.png ...')
  await go('/?view=imports', 2000)
  // Each import card has a "Start import" button. Find the one for "Bank Statement CSV".
  // Strategy: locate the heading "Bank Statement CSV", then click the nearest "Start import" button.
  const bankHeading = page.getByRole('heading', { name: /bank statement csv/i }).first()
  let openedDialog = false
  if (await bankHeading.count()) {
    // Find the parent card, then click its "Start import" button
    const card = bankHeading.locator('xpath=ancestor::*[contains(@class,"rounded") or contains(@class,"border")][1]')
    if (await card.count()) {
      const startBtn = card.getByRole('button', { name: /start import/i }).first()
      if (await startBtn.count()) {
        await startBtn.click()
        await page.waitForTimeout(1800)
        openedDialog = true
      }
    }
  }
  if (!openedDialog) {
    // Fallback: click the third "Start import" button (Bank Statement is the 3rd card)
    const startBtns = page.getByRole('button', { name: /start import/i })
    const count = await startBtns.count()
    if (count >= 3) {
      await startBtns.nth(2).click()
      await page.waitForTimeout(1800)
      openedDialog = true
    }
  }
  if (openedDialog) {
    await page.screenshot({ path: resolve(OUT, 'import-upload.png') })
    console.log('  saved import-upload.png')

    console.log('[5/8] import-grid-preview.png ...')
    // Click "Or paste CSV data" link to expand textarea
    const pasteLink = page.getByText(/paste csv/i).first()
    if (await pasteLink.count()) {
      await pasteLink.click()
      await page.waitForTimeout(600)
    }
    const textarea = page.locator('textarea').first()
    if (await textarea.count()) {
      await textarea.fill('date,amount,payerName,utr,reference\n2026-07-12,6000,Rajesh Sharma,ABCD1234567,REF001\n2026-07-12,3500,Priya Patel,XYZ7890123,REF002\n2026-07-11,12000,,REF5678901,REF003\n2026-07-11,7500,Aarav Sharma,UPI4567890,REF004\n2026-07-10,16000,Sara Kulkarni,HDFC9876543,REF005\n2026-07-10,6000,Meena Iyer,UTR5550001,REF006\n2026-07-09,9000,Vikram Nair,UTR6660002,REF007\n2026-07-09,3000,Anjali Rao,UTR7770003,REF008')
      await page.waitForTimeout(800)
    }
    // Step 1 (paste/preview) shows the spreadsheet grid preview once CSV is entered
    await page.screenshot({ path: resolve(OUT, 'import-grid-preview.png') })
    console.log('  saved import-grid-preview.png')

    console.log('[6/8] import-mapping.png ...')
    // Click "Next" to advance from Step 1 (paste/preview) to Step 2 (mapping)
    const nextBtn1 = page.getByRole('button', { name: /^next$/i }).first()
    if (await nextBtn1.count()) {
      await nextBtn1.click()
      await page.waitForTimeout(1500)
      // Step 2 is the mapping step
      await page.screenshot({ path: resolve(OUT, 'import-mapping.png') })
      console.log('  saved import-mapping.png')
    } else {
      console.log('  WARNING: Next button not found for mapping step')
    }
  } else {
    console.log('  WARNING: could not open import dialog')
  }

  console.log('[7/8] overview-reconciliation-breakdown.png ...')
  await go('/', 2000)
  // Scroll to reconciliation breakdown panel
  const breakdownHeading = page.getByText(/reconciliation breakdown/i).first()
  if (await breakdownHeading.count()) {
    await breakdownHeading.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
  }
  await page.screenshot({ path: resolve(OUT, 'overview-reconciliation-breakdown.png') })
  console.log('  saved overview-reconciliation-breakdown.png')

  console.log('[8/8] payments-register.png ...')
  await go('/?view=payments', 2000)
  // Scroll to bottom to show summary footer
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(OUT, 'payments-register.png') })
  console.log('  saved payments-register.png')

  await browser.close()
  console.log('Done.')
}
main().catch(e => { console.error(e); process.exit(1) })
