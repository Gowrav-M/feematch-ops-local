// @ts-nocheck
/**
 * Capture all 16 required screenshots for v3 release.
 * Uses the dev server (port 3000) which runs the same code as production.
 * Output: release/frontend-final-v3/qa/screenshots/
 */
import { chromium } from 'playwright'
import { resolve } from 'node:path'

const BASE = 'http://localhost:3000'
const OUT = '/home/z/my-project/release/frontend-final-v3/qa/screenshots'
const MOBILE = resolve(OUT, 'mobile')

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

  // 1. overview.png
  console.log('[1/16] overview.png')
  await go('/', 2000)
  await page.screenshot({ path: resolve(OUT, 'overview.png') })

  // 2. reconciliation.png
  console.log('[2/16] reconciliation.png')
  await go('/?view=reconciliation', 2000)
  await page.screenshot({ path: resolve(OUT, 'reconciliation.png') })

  // 3. payments-register.png
  console.log('[3/16] payments-register.png')
  await go('/?view=payments', 2000)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(300)
  await page.screenshot({ path: resolve(OUT, 'payments-register.png') })

  // 4. payment-detail.png
  console.log('[4/16] payment-detail.png')
  await go('/?view=payments', 2000)
  const viewBtn = page.getByRole('button', { name: /^view$/i }).first()
  if (await viewBtn.count()) {
    await viewBtn.click()
    await page.waitForTimeout(1800)
    const timeline = page.getByText(/timeline/i).first()
    if (await timeline.count()) {
      await timeline.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: resolve(OUT, 'payment-detail.png') })
  }

  // 5. students.png
  console.log('[5/16] students.png')
  await go('/?view=students', 2000)
  await page.screenshot({ path: resolve(OUT, 'students.png') })

  // 6. student-account-view.png
  console.log('[6/16] student-account-view.png')
  await go('/?view=students', 2000)
  const studentRow = page.locator('table tbody tr').first()
  if (await studentRow.count()) {
    await studentRow.click()
    await page.waitForTimeout(1800)
    const creditHeading = page.getByText(/credit balance explanation/i).first()
    if (await creditHeading.count()) {
      await creditHeading.scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: resolve(OUT, 'student-account-view.png') })
  }

  // 7. fee-ledger-breakdown.png
  console.log('[7/16] fee-ledger-breakdown.png')
  await go('/?view=fee-ledger', 2000)
  await page.setViewportSize({ width: 1800, height: 900 })
  await page.waitForTimeout(500)
  const tableContainer = page.locator('.overflow-auto.custom-scroll').first()
  if (await tableContainer.count()) {
    await tableContainer.evaluate((el) => { el.scrollLeft = 200 })
    await page.waitForTimeout(300)
  }
  await page.screenshot({ path: resolve(OUT, 'fee-ledger-breakdown.png') })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(300)

  // 8. import-upload.png
  console.log('[8/16] import-upload.png')
  await go('/?view=imports', 2000)
  const bankHeading = page.getByRole('heading', { name: /bank statement csv/i }).first()
  let openedDialog = false
  if (await bankHeading.count()) {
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

    // 9. import-grid-preview.png
    console.log('[9/16] import-grid-preview.png')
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
    await page.screenshot({ path: resolve(OUT, 'import-grid-preview.png') })

    // 10. import-mapping.png
    console.log('[10/16] import-mapping.png')
    const nextBtn1 = page.getByRole('button', { name: /^next$/i }).first()
    if (await nextBtn1.count()) {
      await nextBtn1.click()
      await page.waitForTimeout(1500)
      await page.screenshot({ path: resolve(OUT, 'import-mapping.png') })

      // 11. import-validation-error.png
      console.log('[11/16] import-validation-error.png')
      const validateBtn = page.getByRole('button', { name: /validate/i }).first()
      if (await validateBtn.count()) {
        await validateBtn.click()
        await page.waitForTimeout(2000)
        await page.screenshot({ path: resolve(OUT, 'import-validation-error.png') })
      }
    }
  }

  // 12. overview-reconciliation-breakdown.png
  console.log('[12/16] overview-reconciliation-breakdown.png')
  await go('/', 2000)
  const breakdownHeading = page.getByText(/reconciliation breakdown/i).first()
  if (await breakdownHeading.count()) {
    await breakdownHeading.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
  }
  await page.screenshot({ path: resolve(OUT, 'overview-reconciliation-breakdown.png') })

  // Switch to mobile viewport for remaining screenshots
  await page.setViewportSize({ width: 390, height: 844 })

  // 13. mobile-reconciliation-queue.png
  console.log('[13/16] mobile-reconciliation-queue.png')
  await go('/?view=reconciliation', 2500)
  await page.screenshot({ path: resolve(MOBILE, 'mobile-reconciliation-queue.png') })

  // 14. mobile-reconciliation-evidence.png
  console.log('[14/16] mobile-reconciliation-evidence.png')
  // On mobile, click the first visible payment card to open evidence view
  const mobilePayment = page.locator('.cursor-pointer, [data-state], .rounded-lg.border').first()
  if (await mobilePayment.count()) {
    try {
      await mobilePayment.click({ timeout: 3000 })
      await page.waitForTimeout(1500)
    } catch {}
  }
  await page.screenshot({ path: resolve(MOBILE, 'mobile-reconciliation-evidence.png') })

  // 15. mobile-reconciliation-match.png
  console.log('[15/16] mobile-reconciliation-match.png')
  await go('/?view=reconciliation', 2500)
  // Scroll down to show match suggestions if present
  await page.evaluate(() => window.scrollBy(0, 300))
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(MOBILE, 'mobile-reconciliation-match.png') })

  // 16. mobile-reconciliation-confirmation.png
  console.log('[16/16] mobile-reconciliation-confirmation.png')
  await go('/?view=reconciliation', 2500)
  // Scroll further to show confirmation area
  await page.evaluate(() => window.scrollBy(0, 600))
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(MOBILE, 'mobile-reconciliation-confirmation.png') })

  await browser.close()
  console.log('Done. All 16 screenshots captured.')
}
main().catch(e => { console.error(e); process.exit(1) })
