// @ts-nocheck
import { chromium } from 'playwright'

const BASE = 'http://localhost:3000'
const STATES = '/home/z/my-project/qa/final-visual/states'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(BASE + '/?view=imports', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2000)

  // Click the "Bank Statement CSV" import card to open the dialog
  // The card is a button with text matching "bank statement"
  const bankCard = page.getByText(/bank statement csv/i).first()
  if (await bankCard.count()) {
    await bankCard.click()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${STATES}/import-file-upload.png` })
    console.log('saved import-file-upload.png')

    // Look for the "Or paste CSV data" link and expand it
    const pasteLink = page.getByText(/paste csv/i).first()
    if (await pasteLink.count()) {
      await pasteLink.click()
      await page.waitForTimeout(800)
      await page.screenshot({ path: `${STATES}/import-paste-csv.png` })
      console.log('saved import-paste-csv.png')
    }

    // Try typing some CSV data to trigger the spreadsheet preview
    const textarea = page.locator('textarea').first()
    if (await textarea.count()) {
      await textarea.fill('date,amount,payerName,utr,reference\n2026-07-12,6000,Rajesh Sharma,ABCD1234567,REF001\n2026-07-12,3500,Priya Patel,XYZ7890123,REF002\n2026-07-11,12000,,REF5678901,REF003\n2026-07-11,7500,Aarav Sharma,UPI4567890,REF004')
      await page.waitForTimeout(500)
      // Click parse/continue button
      const continueBtn = page.getByRole('button', { name: /parse|continue|next|preview/i }).first()
      if (await continueBtn.count()) {
        await continueBtn.click()
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${STATES}/import-spreadsheet-preview.png` })
        console.log('saved import-spreadsheet-preview.png')

        // Try clicking next to get to mapping
        const nextBtn = page.getByRole('button', { name: /continue|next|map|confirm/i }).first()
        if (await nextBtn.count()) {
          await nextBtn.click()
          await page.waitForTimeout(1500)
          await page.screenshot({ path: `${STATES}/import-mapping-new.png` })
          console.log('saved import-mapping-new.png')
        }
      }
    }
  } else {
    console.log('Bank statement card not found')
  }

  await browser.close()
}
main().catch(e => { console.error(e); process.exit(1) })
