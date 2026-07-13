// @ts-nocheck
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const BEFORE = '/home/z/my-project/qa/final-visual/before'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const files = [
    'before-app-shell-light.html',
    'before-payment-detail.html',
    'before-student-account.html',
    'before-fee-ledger.html',
    'before-import-mapping.html',
  ]
  for (const f of files) {
    const url = pathToFileURL(resolve(BEFORE, f)).href
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    const out = resolve(BEFORE, f.replace('.html', '.png'))
    await page.screenshot({ path: out, fullPage: true })
    console.log('saved', out)
  }
  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
