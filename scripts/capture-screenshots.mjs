// @ts-nocheck
/**
 * FeeMatch Ops — Screenshot capture script.
 *
 * Captures updated screenshots for the verification round:
 *  - Payment Detail (with business-readable timeline, no raw JSON)
 *  - Student Account (with ₹1,500 credit balance + explanation)
 *  - Fee Ledger (with opening/charge/discount/waiver/allocation/credit/refund/closing)
 *  - Imports (with file upload + spreadsheet grid preview + column mapping)
 *  - Overview (with reconciliation breakdown panel)
 *
 * Also captures the "before" app-shell screenshot from the static HTML
 * reconstruction (clearly labelled).
 *
 * Output: qa/final-visual/{after,states,before}/*.png
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = '/home/z/my-project'
const BASE = 'http://localhost:3000'
const AFTER = resolve(ROOT, 'qa/final-visual/after')
const STATES = resolve(ROOT, 'qa/final-visual/states')
const BEFORE = resolve(ROOT, 'qa/final-visual/before')
mkdirSync(AFTER, { recursive: true })
mkdirSync(STATES, { recursive: true })
mkdirSync(BEFORE, { recursive: true })

async function shoot(page, name, dir, opts = {}) {
  const path = resolve(dir, `${name}.png`)
  await page.screenshot({ path, fullPage: !!opts.fullPage })
  console.log(`  saved ${path}`)
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: true,
  })
  const page = await context.newPage()

  // Helper: navigate + wait for app to mount
  async function go(url, wait = 1500) {
    await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForTimeout(wait)
  }

  console.log('Capturing BEFORE (light sidebar reconstruction)...')
  await page.goto(pathToFileURL(resolve(BEFORE, 'before-app-shell-light.html')).href, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await shoot(page, 'before-app-shell', BEFORE)

  console.log('Capturing AFTER — Overview (with reconciliation breakdown)...')
  await go('/', 2000)
  await shoot(page, 'desktop-1440-overview', AFTER)

  console.log('Capturing AFTER — Payments (with verification source + allocated/unallocated)...')
  await go('/?view=payments', 2000)
  await shoot(page, 'desktop-1440-payments', AFTER)

  console.log('Capturing STATE — Payment Detail (business-readable timeline)...')
  await go('/?view=payments', 2000)
  // Click the first "View" button to open the detail sheet
  const viewBtn = page.getByRole('button', { name: /view/i }).first()
  if (await viewBtn.count()) {
    await viewBtn.click()
    await page.waitForTimeout(1500)
    await shoot(page, 'payment-detail', STATES)
    // Scroll the timeline into view
    const timeline = page.locator('text=Timeline').first()
    if (await timeline.count()) {
      await timeline.scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      await shoot(page, 'payment-detail-timeline', STATES)
    }
  }

  console.log('Capturing AFTER — Students...')
  await go('/?view=students', 2000)
  await shoot(page, 'desktop-1440-students', AFTER)

  console.log('Capturing STATE — Student Account (with ₹1,500 credit balance)...')
  // Click the first student row to open the detail dialog
  const studentRow = page.locator('table tbody tr').first()
  if (await studentRow.count()) {
    await studentRow.click()
    await page.waitForTimeout(1500)
    await shoot(page, 'student-account', STATES)
    // Scroll to the credit balance explanation
    const credit = page.locator('text=Credit balance explanation').first()
    if (await credit.count()) {
      await credit.scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      await shoot(page, 'student-account-credit-explanation', STATES)
    }
  }

  console.log('Capturing AFTER — Fee Ledger (with ledger columns)...')
  await go('/?view=fee-ledger', 2000)
  await shoot(page, 'desktop-1440-fee-ledger', AFTER)
  // Also capture a scrolled view showing the summary footer
  const summary = page.locator('text=Closing').first()
  if (await summary.count()) {
    await summary.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await shoot(page, 'fee-ledger-summary', STATES)
  }

  console.log('Capturing AFTER — Imports (with file upload + spreadsheet preview)...')
  await go('/?view=imports', 2000)
  await shoot(page, 'desktop-1440-imports', AFTER)
  // Try to open the new import dialog to show the file upload flow
  const importCard = page.getByRole('button', { name: /bank statement|student csv|fee ledger csv/i }).first()
  if (await importCard.count()) {
    await importCard.click()
    await page.waitForTimeout(1000)
    await shoot(page, 'import-file-upload', STATES)
    // If there's a paste area, expand it
    const pasteLink = page.getByText(/paste csv/i).first()
    if (await pasteLink.count()) {
      await pasteLink.click()
      await page.waitForTimeout(500)
      await shoot(page, 'import-paste-csv', STATES)
    }
  }

  console.log('Capturing AFTER — Reconciliation...')
  await go('/?view=reconciliation', 2000)
  await shoot(page, 'desktop-1440-reconciliation', AFTER)

  console.log('Capturing AFTER — Analytics (with accessible bar chart)...')
  await go('/?view=analytics', 2000)
  await shoot(page, 'desktop-1440-analytics', AFTER)

  await browser.close()
  console.log('Done.')
}

main().catch(e => { console.error(e); process.exit(1) })
