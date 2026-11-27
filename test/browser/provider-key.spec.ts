import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// The API_PROVIDER_KEY picker in the top bar: a data provider and its key, saved in this browser
// only, under the key the data packages share. It sends nothing anywhere.

const KEY = 'candl-charts-data.provider.v1'

async function chartWithPicker(page: Page, option: unknown = true): Promise<string[]> {
  const watch = await openHarness(page)
  await page.evaluate(async (option) => {
    localStorage.removeItem('candl-charts-data.provider.v1')
    sessionStorage.removeItem('candl-charts-data.provider.v1')
    const chart = window.makeChart('chart', { options: { topBar: true, apiProviderKey: option } })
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
  test('a key button at the top bar\'s right, after the spacer; none without the option', async ({ page }) => {
    await chartWithPicker(page)
    const order = await page.locator('.candl-topbar').evaluate((element) => [...element.children].map((child) => (child as HTMLElement).dataset.item ?? child.className))
    expect(order.slice(-4)).toEqual(['candl-topbar-spacer', 'apiProviderKey', 'screenshot', 'fullscreen'])
    const button = page.locator('[data-item="apiProviderKey"]')
    await expect(button).toHaveAttribute('aria-label', 'Data provider key')
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    // An icon, no provider's logo.
    expect(await button.locator('img').count()).toBe(0)
    expect(await button.locator('svg').count()).toBe(1)
    await page.evaluate(() => window.lib.dispose('chart'))
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true } })
      await window.chart.ready()
    })
    expect(await page.locator('[data-item="apiProviderKey"]').count()).toBe(0)
  })

  test('saves on this device and for this session under the shared key, says so, removes; no requests', async ({ page }) => {
    const requests = await chartWithPicker(page)
    await page.evaluate(() => window.drawn(4))
    const before = requests.length
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await expect(panel).toBeVisible()
    await expect(page.locator('[data-item="apiProviderKey"]')).toHaveAttribute('aria-expanded', 'true')
    // The provider drop-down has focus; the default list.
    await expect(panel.getByLabel('Data provider')).toBeFocused()
    expect(await panel.getByLabel('Data provider').locator('option').allTextContents()).toEqual(['Kite Connect (Zerodha)', 'Dhan', 'Groww', 'Binance', 'Kraken', 'Coinbase', 'Hyperliquid'])
    const fetchedPicker = requests.slice(before).filter((url) => /provider-picker/.test(url)).length
    // Kite: api_key and access_token, hidden until shown.
    const apiKey = panel.getByLabel('API key', { exact: true })
    await expect(apiKey).toHaveAttribute('type', 'password')
    await panel.getByRole('button', { name: 'Show API key' }).click()
    await expect(apiKey).toHaveAttribute('type', 'text')
    await panel.getByRole('button', { name: 'Hide API key' }).click()
    await expect(apiKey).toHaveAttribute('type', 'password')
    // An empty field is asked for.
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('status')).toHaveText('Fill in API key.')
    await apiKey.fill('my-api-key')
    await panel.getByLabel('Access token', { exact: true }).fill('my-token')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved on this device.')
    expect(await stored(page)).toEqual({ local: JSON.stringify({ provider: 'kite', fields: { api_key: 'my-api-key', access_token: 'my-token' } }), session: null })
    expect(await page.evaluate(() => window.chart.getApiProviderKey())).toEqual({ provider: 'kite', fields: { api_key: 'my-api-key', access_token: 'my-token' } })
    // Dhan, this session only: the copy on the device goes.
    await panel.getByLabel('Data provider').selectOption('dhan')
    await panel.getByLabel('Client ID', { exact: true }).fill('1001')
    await panel.getByLabel('Access token', { exact: true }).fill('dhan-token')
    await panel.getByLabel('This session only').check()
    await panel.getByLabel('Access token', { exact: true }).press('Enter')
    await expect(panel.getByRole('status')).toHaveText('Saved for this session.')
    expect(await stored(page)).toEqual({ local: null, session: JSON.stringify({ provider: 'dhan', fields: { client_id: '1001', access_token: 'dhan-token' } }) })
    // Opened again, it shows what is saved.
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(page.locator('[data-item="apiProviderKey"]')).toBeFocused()
    await page.locator('[data-item="apiProviderKey"]').click()
    await expect(panel.getByLabel('Data provider')).toHaveValue('dhan')
    await expect(panel.getByLabel('Client ID', { exact: true })).toHaveValue('1001')
    await expect(panel.getByLabel('This session only')).toBeChecked()
    // Remove clears both.
    await panel.getByRole('button', { name: 'Remove' }).click()
    await expect(panel.getByRole('status')).toHaveText('Removed. No key is kept in this browser.')
    expect(await stored(page)).toEqual({ local: null, session: null })
    expect(await page.evaluate(() => window.chart.getApiProviderKey())).toBeNull()
    expect(await events(page)).toEqual([
      { provider: 'kite', fields: { api_key: 'my-api-key', access_token: 'my-token' } },
      { provider: 'dhan', fields: { client_id: '1001', access_token: 'dhan-token' } },
      null,
    ])
    // Nothing went out but the picker's own chunk: no request carries the key, none goes to a provider.
    const after = requests.slice(before)
    expect(after.filter((url) => !/\/chunks\/provider-picker-[\w-]{8}\.js$/.test(url))).toEqual([])
    expect(fetchedPicker).toBeLessThanOrEqual(1)
    expect(after.some((url) => /my-token|dhan-token|my-api-key/.test(url))).toBe(false)
  })

  test('a provider list of its own and session by default; a provider without fields saves its choice', async ({ page }) => {
    await chartWithPicker(page, { providers: [{ id: 'mine', name: 'My feed', fields: [] }, { id: 'other', name: 'Other', fields: [{ key: 'token', label: 'Token' }] }], storage: 'session' })
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await expect(panel).toBeVisible()
    expect(await panel.getByLabel('Data provider').locator('option').allTextContents()).toEqual(['My feed', 'Other'])
    await expect(panel).toContainText('My feed needs no API_PROVIDER_KEY.')
    await panel.getByRole('button', { name: 'Save' }).click()
    expect(await stored(page)).toEqual({ local: null, session: JSON.stringify({ provider: 'mine', fields: {} }) })
    await panel.getByLabel('Data provider').selectOption('other')
    await expect(panel.getByLabel('This session only')).toBeChecked()
  })

  test('another tab\'s change is the chart\'s apiProviderKeyChange too', async ({ page }) => {
    await chartWithPicker(page)
    await page.locator('[data-item="apiProviderKey"]').click()
    await expect(page.getByRole('dialog', { name: 'Data provider key' })).toBeVisible()
    await page.evaluate((key) => {
      const value = JSON.stringify({ provider: 'groww', fields: { access_token: 'z' } })
      localStorage.setItem(key, value)
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))
    }, KEY)
    expect(await events(page)).toEqual([{ provider: 'groww', fields: { access_token: 'z' } }])
    await expect(page.getByRole('dialog', { name: 'Data provider key' }).getByLabel('Data provider')).toHaveValue('groww')
  })

  test('the words go through setLocale; a narrow chart has it as a sheet', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 700 })
    await chartWithPicker(page)
    await page.evaluate(() => window.lib.setLocale({ words: { providerButton: 'Datenanbieter-Schlüssel', providerSave: 'Speichern' } }))
    const button = page.locator('[data-item="apiProviderKey"]')
    await expect(button).toHaveAttribute('aria-label', 'Datenanbieter-Schlüssel')
    await button.click()
    const panel = page.locator('.candl-apikey-panel')
    await expect(panel).toHaveClass(/is-sheet/)
    await expect(panel.getByRole('button', { name: 'Speichern' })).toBeVisible()
    const box = await panel.boundingBox()
    expect(box!.x).toBe(0)
    expect(box!.width).toBe(420)
    await page.evaluate(() => window.lib.setLocale({}))
  })
})
