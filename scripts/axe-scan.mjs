// @ts-nocheck
/**
 * FeeMatch Ops — Accessibility scan runner.
 *
 * - Uses @axe-core/playwright with Playwright chromium.
 * - Each scan uses a FRESH browser context (the previous run was failing
 *   because contexts were being reused; axe-core/playwright's `analyze()`
 *   must run in the context the page was loaded in).
 * - For each scan we record: name, url, successful (bool), error (string|null),
 *   violations[], passes (count), inapplicable (count), incomplete (count).
 * - We exit with non-zero code if ANY scan fails (errored) OR if there are
 *   any critical/serious violations.
 * - We never report zero violations unless successfulScans === requestedScans
 *   AND failedScans === 0.
 *
 * Usage:  node scripts/axe-scan.mjs
 */
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const ROOT = resolve(__dirname, '..')

const BASE = process.env.BASE_URL || 'http://localhost:3000'
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

const OUT_JSON = resolve(ROOT, 'qa/accessibility/axe-results.json')
const OUT_RAW = resolve(ROOT, 'qa/accessibility/axe-raw.json')

/**
 * Each scan definition. `setup` is an optional async function that takes the
 * page and prepares the interaction state (opens a dialog, expands a row,
 * etc.) before the scan runs.
 */
const SCANS = [
  { name: 'route-overview', url: '/', setup: null },
  { name: 'route-reconciliation', url: '/?view=reconciliation', setup: null },
  { name: 'route-payments', url: '/?view=payments', setup: null },
  { name: 'route-students', url: '/?view=students', setup: null },
  { name: 'route-fee-ledger', url: '/?view=fee-ledger', setup: null },
  { name: 'route-imports', url: '/?view=imports', setup: null },
  { name: 'route-messages', url: '/?view=messages', setup: null },
  { name: 'route-reports', url: '/?view=reports', setup: null },
  { name: 'route-analytics', url: '/?view=analytics', setup: null },
  { name: 'route-audit', url: '/?view=audit', setup: null },
  { name: 'route-settings', url: '/?view=settings', setup: null },
  // Interaction states (each isolated in its own fresh context)
  {
    name: 'state-mobile-navigation-open',
    url: '/',
    viewport: { width: 390, height: 844 },
    setup: async (page) => {
      const btn = page.getByRole('button', { name: /open menu|menu|navigation/i }).first()
      if (await btn.count()) await btn.click()
      await page.waitForTimeout(250)
    },
  },
  {
    name: 'state-command-palette-open',
    url: '/',
    setup: async (page) => {
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K')
      // Wait for the command palette listbox to actually render before scanning
      try {
        await page.waitForSelector('[cmdk-list]', { timeout: 5000 })
      } catch {}
      // Extra settle time for React effects (role attribute mutation) to run
      await page.waitForTimeout(500)
    },
  },
  {
    name: 'state-reconciliation-evidence-view',
    url: '/?view=reconciliation',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /evidence/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-candidate-explanation-expanded',
    url: '/?view=reconciliation',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /explain|why|reason|candidate/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(300)
      }
    },
  },
  {
    name: 'state-allocation-confirmation-open',
    url: '/?view=reconciliation',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /split|allocate|allocat/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-payment-detail-sheet',
    url: '/?view=payments',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const row = page.locator('[role="button"]').first()
      const altRow = page.locator('table tbody tr').first()
      if (await row.count()) {
        await row.click()
        await page.waitForTimeout(400)
      } else if (await altRow.count()) {
        await altRow.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-student-detail',
    url: '/?view=students',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const row = page.locator('table tbody tr').first()
      if (await row.count()) {
        await row.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-import-mapping',
    url: '/?view=imports',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /map|continue|next|preview/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-import-validation-error',
    url: '/?view=imports',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /validate|review|confirm|import/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-message-template-dialog',
    url: '/?view=messages',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /template|edit|new template/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-settings-permission-dialog',
    url: '/?view=settings',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const btn = page.getByRole('button', { name: /permission|role|invite|member/i }).first()
      if (await btn.count()) {
        await btn.click()
        await page.waitForTimeout(400)
      }
    },
  },
  {
    name: 'state-message-failure-state',
    url: '/?view=messages',
    setup: async (page) => {
      await page.waitForTimeout(500)
      const failed = page.getByRole('tab', { name: /failed/i }).first()
      if (await failed.count()) {
        await failed.click()
        await page.waitForTimeout(300)
      }
    },
  },
]

async function runOneScan(browser, scan) {
  // CRITICAL: each scan gets a fresh context so AxeBuilder.analyze() runs
  // in the same context where the page was loaded.
  const context = await browser.newContext({
    viewport: scan.viewport || { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
  })
  const page = await context.newPage()
  const result = {
    name: scan.name,
    url: BASE + scan.url,
    successful: false,
    error: null,
    violations: [],
    passes: 0,
    inapplicable: 0,
    incomplete: 0,
  }
  try {
    const res = await page.goto(BASE + scan.url, { waitUntil: 'networkidle', timeout: 30000 })
    if (!res || !res.ok()) throw new Error(`HTTP ${res ? res.status() : 'no-response'}`)
    await page.waitForTimeout(800)
    if (scan.setup) {
      try {
        await scan.setup(page)
      } catch (setupErr) {
        console.warn(`  [setup warn] ${scan.name}: ${setupErr.message}`)
      }
    }
    const axe = await new AxeBuilder({ page })
      .withTags(TAGS)
      .analyze()
    result.successful = true
    result.violations = (axe.violations || []).map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      helpUrl: v.helpUrl,
      tags: v.tags,
      nodes: (v.nodes || []).map((n) => ({
        target: n.target,
        html: (n.html || '').slice(0, 400),
        failureSummary: n.failureSummary,
      })),
    }))
    result.passes = (axe.passes || []).length
    result.inapplicable = (axe.inapplicable || []).length
    result.incomplete = (axe.incomplete || []).length
  } catch (err) {
    result.successful = false
    result.error = err && err.message ? err.message : String(err)
  } finally {
    try { await context.close() } catch {}
  }
  return result
}

async function main() {
  console.log(`FeeMatch Ops — axe scan`)
  console.log(`Base URL: ${BASE}`)
  console.log(`Requested scans: ${SCANS.length}`)
  console.log(``)
  const browser = await chromium.launch({ headless: true })
  const scans = []
  for (let i = 0; i < SCANS.length; i++) {
    const scan = SCANS[i]
    process.stdout.write(`[${String(i + 1).padStart(2)}/${SCANS.length}] ${scan.name} ... `)
    const r = await runOneScan(browser, scan)
    scans.push(r)
    if (r.successful) {
      const crit = r.violations.filter((v) => v.impact === 'critical').length
      const ser = r.violations.filter((v) => v.impact === 'serious').length
      const mod = r.violations.filter((v) => v.impact === 'moderate').length
      const min = r.violations.filter((v) => v.impact === 'minor').length
      console.log(`OK (passes=${r.passes}, violations=${r.violations.length}, critical=${crit}, serious=${ser}, moderate=${mod}, minor=${min})`)
    } else {
      console.log(`ERROR: ${r.error}`)
    }
  }
  await browser.close()

  const successfulScans = scans.filter((s) => s.successful).length
  const failedScans = scans.filter((s) => !s.successful).length
  const allViolations = scans.flatMap((s) => s.violations.map((v) => ({ ...v, scan: s.name })))
  const summary = {
    critical: allViolations.filter((v) => v.impact === 'critical').length,
    serious: allViolations.filter((v) => v.impact === 'serious').length,
    moderate: allViolations.filter((v) => v.impact === 'moderate').length,
    minor: allViolations.filter((v) => v.impact === 'minor').length,
  }

  const report = {
    timestamp: new Date().toISOString(),
    tool: '@axe-core/playwright',
    tags: TAGS,
    requestedScans: SCANS.length,
    successfulScans,
    failedScans,
    scans,
    summary,
  }

  mkdirSync(dirname(OUT_JSON), { recursive: true })
  writeFileSync(OUT_JSON, JSON.stringify(report, null, 2))
  writeFileSync(OUT_RAW, JSON.stringify({ scans, summary }, null, 2))

  console.log(``)
  console.log(`Successful: ${successfulScans} / ${SCANS.length}`)
  console.log(`Failed:    ${failedScans} / ${SCANS.length}`)
  console.log(`Critical:  ${summary.critical}`)
  console.log(`Serious:   ${summary.serious}`)
  console.log(`Moderate:  ${summary.moderate}`)
  console.log(`Minor:     ${summary.minor}`)
  console.log(``)
  console.log(`Wrote: ${OUT_JSON}`)

  const pass = failedScans === 0 && summary.critical === 0 && summary.serious === 0
  process.exit(pass ? 0 : 1)
}

main().catch((err) => {
  console.error('Fatal:', err)
  process.exit(2)
})
