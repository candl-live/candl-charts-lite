import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'
import { installTestAdapter } from './test-adapter'

// The API_PROVIDER_KEY picker in the top bar: the adapters' providers (here the made-up test
// adapter's) and their keys, saved in this browser only, each provider its own. It sends nothing anywhere.

const KEY = 'candl-charts-data.provider.v1'

async function chartWithPicker(page: Page, option: unknown = undefined): Promise<string[]> {
  const watch = await openHarness(page)
  await installTestAdapter(page)
  await page.evaluate(async (option) => {
    const w = window as unknown as { testAdapter(): unknown }
    const chart = window.makeChart('chart', { options: { topBar: true, adapters: [w.testAdapter()], ...(option === undefined ? {} : { apiProviderKey: option }) } })
    const events: unknown[] = []
    ;(window as unknown as { keyEvents: unknown[] }).keyEvents = events
    chart.on('apiProviderKeyChange', (value: unknown) => events.push(value))
    await chart.ready()
    await window.settled()
  }, option)
  return watch.requests
}

const stored = (page: Page) => page.evaluate((key) => ({ local: localStorage.getItem(key), session: sessionStorage.getItem(key) }), KEY)
const events = (page: Page) => page.evaluate(() => (window as unknown as { keyEvents: unknown[] }).keyEvents)

test.describe('the API_PROVIDER_KEY picker', () => {
  test('a token typed into a secret field stays in the session it logs in to (the field itself is never saved)', async ({ page }) => {
    await openHarness(page)
    await installTestAdapter(page)
    await page.evaluate(async () => {
      const w = window as unknown as { testAdapter(options: unknown): unknown }
      const chart = window.makeChart('chart', { options: { topBar: true, adapters: [w.testAdapter({ secretToken: true })] } })
      const ended: unknown[] = []
      ;(window as unknown as { ended: unknown[] }).ended = ended
      chart.on('apiProviderKeyExpired', (value: unknown) => ended.push(value))
      await chart.ready()
      await window.settled()
    })
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await panel.getByLabel('Data provider').selectOption('test-secret-token')
    await panel.getByLabel('Access token', { exact: true }).fill('tok-123')
    await panel.getByRole('button', { name: /log in/i }).click()
    await expect(panel.getByRole('button', { name: /log out/i })).toBeVisible()
    expect(await page.evaluate(() => window.chart.getApiProviderKey('test-secret-token'))).toMatchObject({ provider: 'test-secret-token', fields: {}, session: { access_token: 'tok-123' } })
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => (window as unknown as { ended: unknown[] }).ended)).toEqual([])
  })

  test('a key button right after the market, on with a provider that takes a key; none with false', async ({ page }) => {
    await chartWithPicker(page)
    const order = await page.locator('.candl-topbar').evaluate((element) => [...element.children].map((child) => (child as HTMLElement).dataset.item ?? child.className))
    expect(order.slice(0, 5)).toEqual(['symbol', 'candl-topbar-sep', 'apiProviderKey', 'candl-topbar-sep', 'periods'])
    const button = page.locator('[data-item="apiProviderKey"]')
    await expect(button).toHaveAttribute('aria-label', 'Connect a data provider')
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    expect(await button.locator('img').count()).toBe(0)
    expect(await button.locator('svg').count()).toBe(1)
    await page.evaluate(() => window.lib.dispose('chart'))
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true, apiProviderKey: false, adapters: [(window as unknown as { testAdapter(): unknown }).testAdapter()] } })
      await window.chart.ready()
    })
    expect(await page.locator('[data-item="apiProviderKey"]').count()).toBe(0)
  })

  test('saves on this device and for this session, each provider its own, says so, removes; no requests', async ({ page }) => {
    const requests = await chartWithPicker(page)
    await page.evaluate(() => window.drawn(4))
    const before = requests.length
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await expect(panel).toBeVisible()
    await expect(page.locator('[data-item="apiProviderKey"]')).toHaveAttribute('aria-expanded', 'true')
    await expect(panel.getByLabel('Data provider')).toBeFocused()
    await panel.getByLabel('Data provider').selectOption('test-token')
    const token = panel.getByLabel('Token', { exact: true })
    await expect(token).toHaveAttribute('type', 'password')
    await panel.getByRole('button', { name: 'Show Token' }).click()
    await expect(token).toHaveAttribute('type', 'text')
    await panel.getByRole('button', { name: 'Hide Token' }).click()
    await expect(token).toHaveAttribute('type', 'password')
    // An empty field is asked for.
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('status')).toHaveText('Fill in Token.')
    await token.fill('my-token')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved on this device.')
    expect(await stored(page)).toEqual({ local: JSON.stringify({ last: 'test-token', keys: { 'test-token': { fields: { token: 'my-token' } } } }), session: null })
    expect(await page.evaluate(() => window.chart.getApiProviderKey())).toEqual({ provider: 'test-token', fields: { token: 'my-token' } })
    // This session only: the copy on the device goes, the keys move.
    await panel.getByLabel('This session only').check()
    await token.fill('my-token-2')
    await token.press('Enter')
    await expect(panel.getByRole('status')).toHaveText('Saved for this session.')
    expect((await stored(page)).local).toBeNull()
    // Opened again, it shows what is saved.
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(page.locator('[data-item="apiProviderKey"]')).toBeFocused()
    await page.locator('[data-item="apiProviderKey"]').click()
    await expect(panel.getByLabel('Data provider')).toHaveValue('test-token')
    await expect(panel.getByLabel('Token', { exact: true })).toHaveValue('my-token-2')
    await expect(panel.getByLabel('This session only')).toBeChecked()
    await panel.getByRole('button', { name: 'Remove' }).click()
    await expect(panel.getByRole('status')).toHaveText('Removed. No key is kept for Test Token in this browser.')
    expect(await stored(page)).toEqual({ local: null, session: null })
    expect(await page.evaluate(() => window.chart.getApiProviderKey())).toBeNull()
    expect(await events(page)).toEqual([
      { provider: 'test-token', fields: { token: 'my-token' } },
      { provider: 'test-token', fields: { token: 'my-token-2' } },
      null,
    ])
    // Nothing went out but the picker's own chunk.
    const after = requests.slice(before)
    expect(after.filter((url) => !/\/chunks\/provider-picker-[\w-]{8}\.js$/.test(url))).toEqual([])
    expect(after.some((url) => /my-token/.test(url))).toBe(false)
  })

  test('another tab\'s change is the chart\'s apiProviderKeyChange too', async ({ page }) => {
    await chartWithPicker(page)
    await page.locator('[data-item="apiProviderKey"]').click()
    await expect(page.getByRole('dialog', { name: 'Data provider key' })).toBeVisible()
    await page.evaluate((key) => {
      const value = JSON.stringify({ last: 'test-token', keys: { 'test-token': { fields: { token: 'z' } } } })
      localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))
    }, KEY)
    expect(await events(page)).toEqual([{ provider: 'test-token', fields: { token: 'z' } }])
    await expect(page.getByRole('dialog', { name: 'Data provider key' }).getByLabel('Data provider')).toHaveValue('test-token')
  })

  test('the words go through setLocale; a narrow chart has it as a sheet', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 700 })
    await chartWithPicker(page)
    await page.evaluate(() => window.lib.setLocale({ words: { providerConnect: 'Datenanbieter verbinden', providerRemove: 'Entfernen' } }))
    const button = page.locator('[data-item="apiProviderKey"]')
    await expect(button).toHaveAttribute('aria-label', 'Datenanbieter verbinden')
    await button.click()
    const panel = page.locator('.candl-apikey-panel')
    await expect(panel).toHaveClass(/is-sheet/)
    await panel.getByLabel('Data provider').selectOption('test-token')
    await expect(panel.getByRole('button', { name: 'Entfernen' })).toBeVisible()
    const box = await panel.boundingBox()
    expect(box!.x).toBe(0)
    expect(box!.width).toBe(420)
    await page.evaluate(() => window.lib.setLocale({}))
  })
})
