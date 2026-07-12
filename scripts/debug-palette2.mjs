// @ts-nocheck
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const BASE = 'http://localhost:3000'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.keyboard.press('Control+K')
  await page.waitForTimeout(800)
  // Check the DOM state
  const state = await page.evaluate(() => {
    const input = document.querySelector('[cmdk-input]')
    const list = document.querySelector('[cmdk-list]')
    const label = document.querySelector('[cmdk-label]')
    return {
      input: input ? { id: input.id, ariaControls: input.getAttribute('aria-controls'), ariaLabelledby: input.getAttribute('aria-labelledby') } : null,
      list: list ? { id: list.id, role: list.getAttribute('role'), childCount: list.children.length, visible: list.offsetParent !== null } : null,
      label: label ? { id: label.id, html: label.outerHTML.slice(0, 200) } : null,
      allRadix5: Array.from(document.querySelectorAll('[id="radix-_r_5_"]')).map(el => ({ tag: el.tagName, cmdk: el.getAttribute('cmdk-list') })),
    }
  })
  console.log('DOM state:', JSON.stringify(state, null, 2))
  // Run axe
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  console.log('Violations:')
  for (const v of axe.violations) {
    console.log(`  ${v.id} (${v.impact}): ${v.help}`)
    for (const n of v.nodes) {
      console.log(`    target: ${JSON.stringify(n.target)}, html: ${n.html.slice(0, 200)}`)
      console.log(`    failureSummary: ${n.failureSummary}`)
    }
  }
  await browser.close()
}

main().catch(e => { console.error(e); process.exit(1) })
