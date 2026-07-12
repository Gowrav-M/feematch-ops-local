// @ts-nocheck
import { chromium } from 'playwright'

const BASE = 'http://localhost:3000'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.keyboard.press('Control+K')
  await page.waitForTimeout(800)
  // Dump all elements with cmdk-* attributes and ids
  const html = await page.evaluate(() => {
    const out = []
    document.querySelectorAll('[cmdk-list],[cmdk-input],[cmdk-root],[cmdk-empty],[cmdk-item]').forEach(el => {
      out.push({
        tag: el.tagName,
        cmdk: el.getAttribute('cmdk-list') !== null ? 'list' : el.getAttribute('cmdk-input') !== null ? 'input' : el.getAttribute('cmdk-root') !== null ? 'root' : el.getAttribute('cmdk-empty') !== null ? 'empty' : 'item',
        id: el.id,
        role: el.getAttribute('role'),
        ariaControls: el.getAttribute('aria-controls'),
        ariaLabel: el.getAttribute('aria-label'),
        childCount: el.children.length,
        html: el.outerHTML.slice(0, 300),
      })
    })
    // Also check if any element has the id that aria-controls points to
    const input = document.querySelector('[cmdk-input]')
    const controls = input ? input.getAttribute('aria-controls') : null
    const target = controls ? document.getElementById(controls) : null
    return { out, inputControls: controls, targetExists: !!target, targetHtml: target ? target.outerHTML.slice(0, 300) : null }
  })
  console.log(JSON.stringify(html, null, 2))
  await browser.close()
}

main().catch(e => { console.error(e); process.exit(1) })
