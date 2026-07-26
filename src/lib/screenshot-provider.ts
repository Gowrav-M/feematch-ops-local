/**
 * FeeMatch Ops — Portable Screenshot Provider Interface.
 *
 * The open-source repository does NOT include any cloud-specific VLM SDK.
 * Screenshot extraction is disabled by default — the API returns HTTP 501
 * explaining that no screenshot provider is configured.
 *
 * Institutes that want VLM extraction can implement this interface and
 * register it in their deployment. See docs/ARCHITECTURE.md for details.
 */

export interface ExtractedField {
  field: string
  value: string
  confidence: number
}

export interface ScreenshotProvider {
  /** Provider name for logging/audit. */
  name: string

  /**
   * Extract payment fields from a screenshot image buffer.
   * Returns an array of extracted fields, or an empty array if extraction fails.
   */
  extract(buf: Buffer, mimeType: string): Promise<ExtractedField[]>
}

/**
 * Default (disabled) screenshot provider.
 * Returns an empty array — no extraction is performed.
 */
export const disabledScreenshotProvider: ScreenshotProvider = {
  name: 'disabled',
  async extract() {
    return []
  },
}

/**
 * The currently registered screenshot provider.
 * Defaults to `disabledScreenshotProvider` — no extraction.
 *
 * To enable extraction in a deployment, set this to a real provider:
 *   setScreenshotProvider(new MyVlmProvider())
 */
let _provider: ScreenshotProvider = disabledScreenshotProvider

export function getScreenshotProvider(): ScreenshotProvider {
  return _provider
}

export function setScreenshotProvider(provider: ScreenshotProvider): void {
  _provider = provider
}

export function isScreenshotExtractionEnabled(): boolean {
  return _provider.name !== 'disabled'
}
