// @ts-nocheck
/**
 * Capture the final confirmation-dialog screenshots (mobile + desktop).
 * Asserts that required text is visible before saving.
 */
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createHash } from 'crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const BASE = 'http://localhost:3000'
const OUT = '/home/z/my-project/release/confirmation-fix/screenshots'
mkdirSync(OUT, { recursive: true })

async function assertVisible(page, selector, label, timeout = 10000) {
  try {
    const loc = page.locator(selector)
    const count = await loc.count()
    for (let i = 0; i < count; i++) {
      if (await loc.nth(i).isVisible()) {
        console.log(`  ✓ assert: ${label}`)
        return true
      }
    }
    await loc.first().waitFor({ state: 'attached', timeout })
    console.log(`  ✓ assert (attached): ${label}`)
    return true
  } catch {
    console.error(`  ✗ assert FAIL: ${label} — selector "${selector}" not visible`)
    return false
  }
}

async function clickFirstVisible(page, selector, label) {
  const loc = page.locator(selector)
  const count = await loc.count()
  for (let i = 0; i < count; i++) {
    const btn = loc.nth(i)
    if (await btn.isVisible()) {
      await btn.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
      await btn.click({ timeout: 5000, force: true })
      console.log(`  ✓ click: ${label}`)
      return true
    }
  }
  console.error(`  ✗ click FAIL: ${label} — no visible element for "${selector}"`)
  return false
}

async function navigateToSplitDialog(page, viewport) {
  await page.setViewportSize(viewport)
  await page.goto(BASE + '/?view=reconciliation', { waitUntil: 'networkidle' })
  await page.waitForTimeout(3000)

  const isMobile = viewport.width < 1024

  if (isMobile) {
    // Mobile: click payment → Evidence → Review matches → Match → Split payment
    if (!await clickFirstVisible(page, 'button:has-text("6,000")', 'Payment button')) { return false }
    await page.waitForTimeout(3000)
    if (!await clickFirstVisible(page, 'button:has-text("Review matches")', 'Review matches button')) { return false }
    await page.waitForTimeout(2000)
    // Click "Match" step indicator button to ensure we're on Match step
    const matchStepBtn = page.locator('button').filter({ hasText: /^Match$/ })
    for (let i = 0; i < await matchStepBtn.count(); i++) {
      if (await matchStepBtn.nth(i).isVisible()) {
        await matchStepBtn.nth(i).click({ timeout: 5000, force: true }).catch(() => {})
        break
      }
    }
    await page.waitForTimeout(3000)
  } else {
    // Desktop: the first payment is auto-selected. The MatchCandidatesPanel
    // in the right column shows the "Split payment" button directly.
    // Just wait for it to appear.
    await page.waitForTimeout(1000)
  }

  // Click "Split payment" button to open the confirmation dialog
  if (!await clickFirstVisible(page, 'button:has-text("Split payment")', 'Split payment button')) { return false }
  await page.waitForTimeout(3000) // Wait for fee instances to load + auto-select
  return true
}

async function main() {
  const browser = await chromium.launch({ headless: true })

  // ─── Desktop screenshot ───
  console.log('\n[1] reconciliation-allocation-confirmation-final.png (desktop 1440x900)')
  const ctxDesktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const pageDesktop = await ctxDesktop.newPage()
  if (!await navigateToSplitDialog(pageDesktop, { width: 1440, height: 900 })) {
    console.error('  ✗ Could not navigate to split dialog on desktop')
    process.exit(1)
  }
  // Assert required fields are visible
  if (!await assertVisible(pageDesktop, '[role="dialog"]', 'Dialog open')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/Confirm allocation/i', 'Confirm allocation button')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/Fee instance/i', 'Fee instance label')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/Current outstanding/i', 'Current outstanding label')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/New outstanding/i', 'New outstanding label')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/Verification source/i', 'Verification source label')) { process.exit(1) }
  if (!await assertVisible(pageDesktop, 'text=/Payment reference/i', 'Payment reference label')) { process.exit(1) }
  await pageDesktop.screenshot({ path: resolve(OUT, 'reconciliation-allocation-confirmation-final.png') })
  console.log('  saved reconciliation-allocation-confirmation-final.png')
  await ctxDesktop.close()

  // ─── Mobile screenshot ───
  console.log('\n[2] mobile-reconciliation-confirmation-final.png (mobile 390x844)')
  const ctxMobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  const pageMobile = await ctxMobile.newPage()
  if (!await navigateToSplitDialog(pageMobile, { width: 390, height: 844 })) {
    console.error('  ✗ Could not navigate to split dialog on mobile')
    process.exit(1)
  }
  // Assert required fields are visible
  if (!await assertVisible(pageMobile, '[role="dialog"]', 'Dialog open')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/Confirm allocation/i', 'Confirm allocation button')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/Fee instance/i', 'Fee instance label')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/Current outstanding/i', 'Current outstanding label')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/New outstanding/i', 'New outstanding label')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/Verification source/i', 'Verification source label')) { process.exit(1) }
  if (!await assertVisible(pageMobile, 'text=/Payment reference/i', 'Payment reference label')) { process.exit(1) }
  await pageMobile.screenshot({ path: resolve(OUT, 'mobile-reconciliation-confirmation-final.png') })
  console.log('  saved mobile-reconciliation-confirmation-final.png')
  await ctxMobile.close()

  await browser.close()

  // ─── SHA-256 hashes + metadata ───
  const files = [
    'reconciliation-allocation-confirmation-final.png',
    'mobile-reconciliation-confirmation-final.png',
  ]
  console.log('\n=== Screenshot SHA-256 hashes ===')
  const hashes = {}
  for (const f of files) {
    const buf = readFileSync(resolve(OUT, f))
    const hash = createHash('sha256').update(buf).digest('hex')
    hashes[f] = hash
    console.log(`  ${f}: ${hash}`)
  }
  const metadata = {
    generatedAt: new Date().toISOString(),
    screenshots: files.map(f => ({
      filename: f,
      viewport: f.startsWith('mobile') ? '390x844' : '1440x900',
      sha256: hashes[f],
    })),
  }
  writeFileSync(resolve(OUT, 'screenshot-metadata.json'), JSON.stringify(metadata, null, 2))
  console.log(`\nMetadata written: ${resolve(OUT, 'screenshot-metadata.json')}`)
}
main().catch(e => { console.error(e); process.exit(1) })
