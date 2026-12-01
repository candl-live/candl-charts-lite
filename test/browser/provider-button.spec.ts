import { expect, test, type Page } from '@playwright/test'
import { openWithTestAdapter } from './test-adapter'

// The key button: right after the market, a line between them; the icon of the provider the chart
// uses once it is in use (public, logged in, or its key saved), the key before; in a workspace the
// active chart's. The providers and their marks are the made-up test adapter's.

const KEY = 'candl-charts-data.provider.v1'
const button = (page: Page) => page.locator('[data-item="apiProviderKey"]:visible')

async function chart(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(async (options) => {
    const w = window as unknown as { testAdapter(options: unknown): unknown }
    const chart = window.lib.init('chart', { topBar: true, adapters: [w.testAdapter({ icons: true })], ...options })!
    window.chart = chart
    chart.setPeriod({ span: 1, type: 'minute' })
    await chart.ready()
  }, options)
}

/** The bar's children in order: an item's name, or a separator's or spacer's class. */
const order = (page: Page) => page.locator('.candl-topbar:visible').evaluate((bar) => [...bar.children].map((child) => (child as HTMLElement).dataset.item ?? child.className))

test.describe('the key button', () => {
  test.beforeEach(async ({ page }) => openWithTestAdapter(page))

  test('sits right after the market with a line between them, and one before the time frame', async ({ page }) => {
    await chart(page)
    expect(await order(page)).toEqual(['symbol', 'candl-topbar-sep', 'apiProviderKey', 'candl-topbar-sep', 'periods', 'chartType', 'candl-topbar-sep', 'indicators', 'candl-topbar-spacer', 'screenshot', 'fullscreen'])
    // No market yet: the key, and a name that says what it is for.
    await expect(button(page)).toHaveAttribute('aria-label', 'Connect a data provider')
    await expect(button(page)).toHaveAttribute('title', 'Connect a data provider')
    expect(await button(page).locator('.candl-pi').count()).toBe(0)
    expect(await button(page).locator('svg').count()).toBe(1)
    // The separators look alike.
    const heights = await page.locator('.candl-topbar-sep').evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().height))
    expect(new Set(heights).size).toBe(1)
  })

  test('a page\'s own items keep their order; items that leave it out get it after the market', async ({ page }) => {
    await chart(page, { topBar: { items: ['periods', 'spacer', 'apiProviderKey', 'fullscreen', 'symbol'] } })
    expect(await order(page)).toEqual(['periods', 'candl-topbar-spacer', 'apiProviderKey', 'fullscreen', 'symbol'])
    await page.evaluate(() => window.chart.setTopBar({ items: ['indicators', 'symbol', 'spacer', 'fullscreen'] }))
    expect(await order(page)).toEqual(['indicators', 'candl-topbar-sep', 'symbol', 'candl-topbar-sep', 'apiProviderKey', 'candl-topbar-spacer', 'fullscreen'])
  })

  test('swaps the key for the provider\'s icon after a login, and back after the logout', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'AAA1', provider: 'test-keyed', nativeId: 'TA-1' }))
    await expect(button(page)).toHaveAttribute('aria-label', 'Connect a data provider')
    expect(await button(page).locator('[data-mark]').count()).toBe(0)
    await button(page).click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    // The picker shows the provider's icon by its drop-down.
    await expect(panel.locator('.candl-apikey-pick [data-mark="test-keyed"]')).toHaveCount(1)
    await panel.getByLabel('API key', { exact: true }).fill('k1')
    await panel.getByLabel('API secret', { exact: true }).fill('s')
    await panel.getByRole('button', { name: 'Log in with Test Keyed' }).click()
    await expect(panel).toContainText('Logged in as Tester')
    await expect(button(page).locator('.candl-pi [data-mark="test-keyed"]')).toHaveCount(1)
    await expect(button(page)).toHaveAttribute('aria-label', 'Test Keyed · logged in as Tester')
    await expect(button(page)).toHaveAttribute('title', 'Test Keyed · logged in as Tester')
    // The icon is taken in as a custom button's is: no script, no handler.
    expect(await button(page).locator('script').count()).toBe(0)
    expect(await button(page).locator('svg').getAttribute('onload')).toBeNull()
    expect(await page.evaluate(() => (window as unknown as { iconRan?: number }).iconRan)).toBeUndefined()
    const box = await button(page).locator('.candl-pi').boundingBox()
    expect([box!.width, box!.height]).toEqual([20, 20])
    // Still the picker's button.
    await expect(button(page)).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true')
    await panel.getByRole('button', { name: 'Log out' }).click()
    await expect(button(page).locator('[data-mark]')).toHaveCount(0)
    await expect(button(page)).toHaveAttribute('aria-label', 'Connect a data provider')
  })

  test('a provider that takes no key shows its icon at once; its session ending puts the key and the prompt back', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'AAA1', provider: 'test-public', nativeId: 'TA-1' }))
    await expect(button(page).locator('[data-mark="test-public"]')).toHaveCount(1)
    await expect(button(page)).toHaveAttribute('aria-label', 'Test Public')
    // A session that ends: the key, the dot and the prompt.
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ last: 'test-keyed', keys: { 'test-keyed': { fields: { api_key: 'k' }, session: { token: 't' }, user: 'Tester', expiresAt: Date.now() + 60_000 } } }))
      window.chart.setSymbol({ ticker: 'AAA1', provider: 'test-keyed', nativeId: 'TA-1' })
    }, KEY)
    await expect(button(page).locator('[data-mark="test-keyed"]')).toHaveCount(1)
    await page.evaluate(() => ((window as unknown as { contexts: Record<string, { sessionEnded(reason: string): void }> }).contexts['test-keyed']!.sessionEnded('refused')))
    await expect(page.locator('.candl-apikey-ended')).toHaveText('Test Keyed session ended, log in again')
    await expect(page.locator('.candl-apikey.has-ended')).toHaveCount(1)
    await expect(button(page).locator('[data-mark]')).toHaveCount(0)
    await expect(button(page)).toHaveAttribute('aria-label', 'Connect a data provider')
  })

  test('a provider without an icon gets its first letter; the search\'s tabs show the icons', async ({ page }) => {
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ last: 'test-token', keys: { 'test-token': { fields: { token: 'z' } } } })), KEY)
    await chart(page)
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'AAA1', provider: 'test-token', nativeId: 'TA-1' }))
    await expect(button(page).locator('.candl-pi.is-letter')).toHaveAttribute('data-letter', 'T')
    await expect(button(page)).toHaveAttribute('aria-label', 'Test Token')
    await page.locator('[data-item="symbol"]').click()
    const tabs = page.locator('.candl-ss-tabs [data-provider]')
    await expect(tabs).toHaveText(['Test Public', 'Test Keyed', 'Test Token'])
    await expect(tabs.nth(0).locator('[data-mark="test-public"]')).toHaveCount(1)
    await expect(tabs.nth(2).locator('.candl-pi.is-letter')).toHaveAttribute('data-letter', 'T')
  })

  test('in a workspace it follows the active chart\'s provider', async ({ page }) => {
    await page.evaluate(async (key) => {
      localStorage.setItem(key, JSON.stringify({ last: 'test-token', keys: { 'test-token': { fields: { token: 'z' } } } }))
      const w = window as unknown as { testAdapter(options: unknown): unknown; workspace: unknown }
      const space = await window.lib.initWorkspace('chart', { topBar: true, adapters: [w.testAdapter({ icons: true })], layout: '2h', period: { span: 1, type: 'minute' }, desktops: { storage: false } })
      w.workspace = space
      space!.charts()[0]!.setSymbol({ ticker: 'AAA1', provider: 'test-public', nativeId: 'TA-1' })
      space!.charts()[1]!.setSymbol({ ticker: 'ZZZ', provider: 'test-token', nativeId: 'TA-3' })
      space!.setActiveChart(0)
    }, KEY)
    await expect(button(page)).toHaveCount(1)
    await expect(button(page).locator('[data-mark="test-public"]')).toHaveCount(1)
    await page.evaluate(() => (window as unknown as { workspace: { setActiveChart(index: number): void } }).workspace.setActiveChart(1))
    await expect(button(page).locator('.candl-pi.is-letter')).toHaveAttribute('data-letter', 'T')
    await expect(button(page)).toHaveAttribute('aria-label', 'Test Token')
    // The key button is still right after the market, with the workspace's buttons at the right.
    expect((await order(page)).slice(0, 5)).toEqual(['symbol', 'candl-topbar-sep', 'apiProviderKey', 'candl-topbar-sep', 'periods'])
    await page.evaluate(() => (window as unknown as { workspace: { setActiveChart(index: number): void } }).workspace.setActiveChart(0))
    await expect(button(page).locator('[data-mark="test-public"]')).toHaveCount(1)
  })
})
