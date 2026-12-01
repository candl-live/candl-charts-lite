import { expect, test, type Page } from '@playwright/test'
import { openWithTestAdapter } from './test-adapter'

// The chart as a shell: its providers, markets and bars come from the adapters given to it, here
// a test adapter defined in test-adapter.ts. Without adapters there are no providers and no data.

const KEY = 'candl-charts-data.provider.v1'
const log = (page: Page) => page.evaluate(() => (window as unknown as { adapterLog: unknown[][] }).adapterLog)

async function chart(page: Page, options: Record<string, unknown> = {}, adapter: Record<string, unknown> | null = {}): Promise<void> {
  await page.evaluate(async ({ options, adapter }) => {
    const w = window as unknown as { testAdapter(options: unknown): unknown; events: unknown[]; lib: typeof window.lib }
    const chart = w.lib.init('chart', { topBar: true, ...(adapter ? { adapters: [w.testAdapter(adapter)] } : {}), ...options })!
    w.events = []
    for (const name of ['apiProviderKeyChange', 'apiProviderKeyExpired', 'symbolChange'] as const) chart.on(name, (value: unknown) => w.events.push([name, value]))
    window.chart = chart
    chart.setPeriod({ span: 1, type: 'minute' })
    await chart.ready()
  }, { options, adapter })
}

test.describe('adapters', () => {
  test.beforeEach(async ({ page }) => openWithTestAdapter(page))

  test('no adapters: no providers, no data, and the chart says so until a data loader is given', async ({ page }) => {
    await chart(page, {}, null)
    const empty = page.locator('.candl-empty')
    await expect(empty).toContainText('No market data')
    await expect(empty).toContainText('adapter package')
    expect(await page.locator('[data-item="apiProviderKey"]').count()).toBe(0)
    expect(await page.locator('button[data-item="symbol"]').count()).toBe(0)
    // Asked for, the picker lists nothing.
    await page.evaluate(async () => {
      window.lib.dispose('chart')
      const chart = window.lib.init('chart', { topBar: true, apiProviderKey: true })!
      window.chart = chart
      await chart.ready()
    })
    await page.locator('[data-item="apiProviderKey"]').click()
    await expect(page.getByRole('dialog', { name: 'Data provider key' })).toContainText('No data providers')
    await page.evaluate(() => window.chart.setDataLoader({ getBars: ({ callback }) => callback([], false) }))
    await expect(page.locator('.candl-empty')).toHaveCount(0)
  })

  test('with adapters and no market: the chart asks for a pick, and its button opens the search', async ({ page }) => {
    await chart(page)
    const empty = page.locator('.candl-empty')
    await expect(empty).toContainText('Pick a market')
    await expect(empty).toContainText('Test Public, Test Keyed, Test Token')
    await empty.getByRole('button', { name: 'Search markets' }).click()
    await expect(page.getByRole('dialog', { name: 'Symbol search' })).toBeVisible()
  })

  test('the picker lists only the adapters\' providers, by market, with their fields, help and note', async ({ page }) => {
    await chart(page)
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    const select = panel.getByLabel('Data provider')
    await expect(select.locator('optgroup')).toHaveCount(2)
    expect(await select.locator('optgroup').evaluateAll((groups) => groups.map((group) => (group as HTMLOptGroupElement).label))).toEqual(['Market A', 'Market B'])
    expect(await select.locator('option').allTextContents()).toEqual(['Test Public', 'Test Keyed', 'Test Token'])
    await expect(panel).toContainText('Test Public needs no API_PROVIDER_KEY.')
    await select.selectOption('test-keyed')
    await expect(panel.getByLabel('API key', { exact: true })).toHaveAttribute('type', 'password')
    await expect(panel).toContainText('The test key.')
    await expect(panel).toContainText('Used once to log in, not saved.')
    await expect(panel.getByRole('textbox', { name: 'Redirect URL to register' })).toHaveValue('http://127.0.0.1:9/test/callback')
    await expect(panel).toContainText('Register exactly this address with Test Keyed.')
    await expect(panel).toContainText('A test note.')
    await expect(panel.getByRole('button', { name: 'Log in with Test Keyed' })).toBeVisible()
    // A provider with plain fields saves them; each provider keeps its own key.
    await select.selectOption('test-token')
    await panel.getByLabel('Token', { exact: true }).fill('t-1')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('status')).toHaveText('Saved on this device.')
    expect(JSON.parse((await page.evaluate((key) => localStorage.getItem(key), KEY))!)).toEqual({ last: 'test-token', keys: { 'test-token': { fields: { token: 't-1' } } } })
  })

  test('a login goes to the adapter, saves its session (never the secret), and logs out', async ({ page }) => {
    await chart(page)
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await panel.getByLabel('Data provider').selectOption('test-keyed')
    await panel.getByLabel('API key', { exact: true }).fill('k1')
    await panel.getByLabel('API secret', { exact: true }).fill('s3cret')
    await panel.getByRole('button', { name: 'Log in with Test Keyed' }).click()
    await expect(panel).toContainText('Logged in as Tester')
    expect((await log(page)).find((entry) => entry[0] === 'login')).toEqual(['login', { api_key: 'k1', api_secret: 's3cret' }])
    const saved = await page.evaluate((key) => localStorage.getItem(key), KEY)
    expect(saved).not.toContain('s3cret')
    const key = await page.evaluate(() => window.chart.getApiProviderKey('test-keyed'))
    expect(key).toMatchObject({ provider: 'test-keyed', fields: { api_key: 'k1' }, session: { token: 'tok-k1' }, user: 'Tester' })
    await panel.getByRole('button', { name: 'Log out' }).click()
    await expect(panel.getByRole('status')).toHaveText('Logged out.')
    expect((await log(page)).find((entry) => entry[0] === 'logout')).toEqual(['logout', { token: 'tok-k1' }])
    expect(await page.evaluate(() => window.chart.getApiProviderKey('test-keyed'))).toEqual({ provider: 'test-keyed', fields: { api_key: 'k1' } })
  })

  test('a session ends at its expiresAt and when the adapter says so; the top bar asks to log in again', async ({ page }) => {
    await chart(page, {}, { expiresIn: 1500 })
    await page.locator('[data-item="apiProviderKey"]').click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await panel.getByLabel('Data provider').selectOption('test-keyed')
    await panel.getByLabel('API key', { exact: true }).fill('k1')
    await panel.getByLabel('API secret', { exact: true }).fill('s')
    await panel.getByRole('button', { name: 'Log in with Test Keyed' }).click()
    await expect(panel).toContainText('Logged in as Tester')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'AAA1', provider: 'test-keyed', nativeId: 'TA-1' }))
    await expect(page.locator('[data-ended]')).toHaveText('Test Keyed session ended, log in again', { timeout: 5000 })
    const events = await page.evaluate(() => (window as unknown as { events: unknown[][] }).events)
    expect(events.filter((entry) => entry[0] === 'apiProviderKeyExpired')).toEqual([['apiProviderKeyExpired', { provider: 'test-keyed', reason: 'time' }]])
    expect(await page.evaluate(() => window.chart.getApiProviderKey('test-keyed')?.session)).toBeUndefined()
    await expect(page.locator('.candl-empty')).toContainText('Log in to Test Keyed')
    // The prompt opens the picker, which says the session ended.
    await page.locator('[data-ended]').click()
    await expect(panel.getByRole('status')).toHaveText('Test Keyed session ended, log in again')
    // Refused by the provider: the adapter says so through its context.
    await panel.getByLabel('API key', { exact: true }).fill('k2')
    await panel.getByLabel('API secret', { exact: true }).fill('s')
    await panel.getByRole('button', { name: 'Log in with Test Keyed' }).click()
    await expect(panel).toContainText('Logged in as Tester')
    await page.evaluate(() => (window as unknown as { contexts: Record<string, { sessionEnded(r: string): void }> }).contexts['test-keyed']!.sessionEnded('refused'))
    await expect.poll(async () => (await page.evaluate(() => (window as unknown as { events: unknown[][] }).events)).filter((entry) => entry[0] === 'apiProviderKeyExpired').length).toBe(2)
    expect((await page.evaluate(() => (window as unknown as { events: unknown[][] }).events)).filter((entry) => entry[0] === 'apiProviderKeyExpired').at(-1)).toEqual(['apiProviderKeyExpired', { provider: 'test-keyed', reason: 'refused' }])
  })

  test('the search asks the provider as you type, once you stop; a pick loads that provider\'s bars', async ({ page }) => {
    await chart(page)
    await page.locator('button[data-item="symbol"]').click()
    const search = page.getByRole('dialog', { name: 'Symbol search' })
    await expect(search.getByRole('tablist', { name: 'Data providers' }).getByRole('tab')).toHaveText(['Test Public', 'Test Keyed', 'Test Token'])
    await expect(search.getByRole('option')).toHaveCount(3)
    await search.getByRole('combobox').pressSequentially('AA', { delay: 40 })
    await expect(search.getByRole('option')).toHaveCount(2)
    const asked = (await log(page)).filter((entry) => entry[0] === 'search')
    // One for the default list, then one for the whole query: none for 'A' alone.
    expect(asked).toEqual([['search', 'test-public', ''], ['search', 'test-public', 'AA']])
    await expect(search.getByRole('option').first()).toContainText('AAA1')
    await expect(search.getByRole('option').first()).toContainText('Alpha One')
    await page.keyboard.press('Enter')
    await expect(search).toBeHidden()
    const symbol = await page.evaluate(() => window.chart.getSymbol())
    expect(symbol).toMatchObject({ ticker: 'AAA1', provider: 'test-public', nativeId: 'TA-1', instrumentType: 'spot', pricePrecision: 3 })
    await expect.poll(async () => (await log(page)).filter((entry) => entry[0] === 'getBars')).toEqual([['getBars', 'test-public', 'TA-1', 'init']])
    const events = await page.evaluate(() => (window as unknown as { events: unknown[][] }).events)
    expect(events.find((entry) => entry[0] === 'symbolChange')?.[1]).toMatchObject({ symbol: { ticker: 'AAA1', provider: 'test-public' }, instrument: { id: 'TA-1', provider: 'test-public' } })
    await expect(page.locator('.candl-empty')).toHaveCount(0)
    // Nothing kept: no IndexedDB and no lists in storage.
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0)
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /symbol|instrument|list/i.test(key)))).toEqual([])
  })

  test('a provider that needs a login says so in the search, and its button opens the picker', async ({ page }) => {
    await chart(page)
    await page.locator('button[data-item="symbol"]').click()
    const search = page.getByRole('dialog', { name: 'Symbol search' })
    await search.getByRole('tab', { name: 'Test Keyed' }).click()
    await expect(search).toContainText('Test Keyed needs a login before it can be searched.')
    await search.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('dialog', { name: 'Data provider key' })).toBeVisible()
  })

  test('a load the adapter refuses: the chart says so in the adapter\'s words', async ({ page }) => {
    await chart(page, { loading: { retry: false } })
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'BAD', provider: 'test-public', nativeId: 'TA-FAIL' }))
    await expect(page.locator('.candl-empty')).toContainText('Test Public couldn’t load BAD')
    await expect(page.locator('.candl-empty')).toContainText('the test provider refused this market')
  })

  test('a symbol set by hand with only its provider is looked up with resolve', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'ZZZ', provider: 'test-public' }))
    await expect.poll(async () => (await log(page)).filter((entry) => entry[0] === 'getBars')).toEqual([['getBars', 'test-public', 'TA-3', 'init']])
  })

  test('in a workspace each chart keeps its own provider and market, with its desktop', async ({ page }) => {
    await page.evaluate(async () => {
      const w = window as unknown as { testAdapter(): unknown; workspace: unknown }
      const space = await window.lib.initWorkspace('chart', { topBar: true, adapters: [w.testAdapter()], layout: '2h', period: { span: 1, type: 'minute' }, desktops: { storage: false } })
      w.workspace = space
      space!.charts()[0]!.setSymbol({ ticker: 'AAA1', provider: 'test-public', nativeId: 'TA-1' })
      space!.charts()[1]!.setSymbol({ ticker: 'ZZZ', provider: 'test-token', nativeId: 'TA-3' })
    })
    await expect.poll(async () => (await log(page)).filter((entry) => entry[0] === 'getBars').map((entry) => `${entry[1]} ${entry[2]}`).sort()).toEqual(['test-public TA-1', 'test-token TA-3'])
    const charts = await page.evaluate(() => {
      const space = (window as unknown as { workspace: { getState(): { desktops: Array<{ charts: Array<{ symbol: { provider: string; nativeId: string } }> }> } } }).workspace
      return space.getState().desktops[0]!.charts.map((entry) => [entry.symbol.provider, entry.symbol.nativeId])
    })
    expect(charts).toEqual([['test-public', 'TA-1'], ['test-token', 'TA-3']])
  })

  test('the same ticker from another provider is another market: it loads again, and sync carries it', async ({ page }) => {
    await page.evaluate(async () => {
      const w = window as unknown as { testAdapter(): unknown; workspace: unknown }
      const space = await window.lib.initWorkspace('chart', { topBar: true, adapters: [w.testAdapter()], layout: '2h', period: { span: 1, type: 'minute' }, sync: { symbol: true }, desktops: { storage: false } })
      w.workspace = space
      space!.charts()[0]!.setSymbol({ ticker: 'AAA1', provider: 'test-public', nativeId: 'TA-1' })
    })
    await expect.poll(async () => (await log(page)).filter((entry) => entry[0] === 'getBars').length).toBe(2)
    await page.evaluate(() => {
      const space = (window as unknown as { workspace: { charts(): Array<{ setSymbol(s: unknown): void }> } }).workspace
      space.charts()[0]!.setSymbol({ ticker: 'AAA1', provider: 'test-token', nativeId: 'TA-1' })
    })
    await expect.poll(async () => (await log(page)).filter((entry) => entry[0] === 'getBars' && entry[1] === 'test-token').length).toBe(2)
    const providers = await page.evaluate(() => (window as unknown as { workspace: { charts(): Array<{ getSymbol(): { provider: string } }> } }).workspace.charts().map((chart) => chart.getSymbol().provider))
    expect(providers).toEqual(['test-token', 'test-token'])
  })

  test('a login on one chart reaches every chart on the page', async ({ page }) => {
    await page.evaluate(async () => {
      const w = window as unknown as { testAdapter(): unknown; workspace: unknown; heard: number }
      const space = await window.lib.initWorkspace('chart', { topBar: true, adapters: [w.testAdapter()], layout: '2h', period: { span: 1, type: 'minute' }, desktops: { storage: false } })
      w.workspace = space
      w.heard = 0
      space!.charts()[1]!.on('apiProviderKeyChange', () => w.heard++)
      for (const chart of space!.charts()) chart.setSymbol({ ticker: 'AAA1', provider: 'test-keyed', nativeId: 'TA-1' })
    })
    await expect(page.locator('.candl-empty').first()).toContainText('Log in to Test Keyed')
    await page.locator('.candl-empty').first().getByRole('button', { name: 'Log in' }).click()
    const panel = page.getByRole('dialog', { name: 'Data provider key' })
    await panel.getByLabel('API key', { exact: true }).fill('k1')
    await panel.getByLabel('API secret', { exact: true }).fill('s')
    await panel.getByRole('button', { name: 'Log in with Test Keyed' }).click()
    await expect(panel).toContainText('Logged in as Tester')
    await expect.poll(() => page.evaluate(() => (window as unknown as { heard: number }).heard)).toBeGreaterThan(0)
    await expect(page.locator('.candl-empty')).toHaveCount(0)
  })

  test('the chart\'s words for adapters go through setLocale without a warning', async ({ page }) => {
    const warnings: string[] = []
    page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()))
    await page.evaluate(() => window.lib.setLocale({ words: { adapterPick: 'Markt wählen', providerSearchTitle: 'Symbolsuche', noData: 'Keine Marktdaten', symbolSearch: 'Märkte suchen' } }))
    await chart(page)
    await expect(page.locator('.candl-empty')).toContainText('Markt wählen')
    await expect(page.locator('button[data-item="symbol"]')).toContainText('Märkte suchen')
    await page.locator('button[data-item="symbol"]').click()
    await expect(page.getByRole('dialog', { name: 'Symbolsuche' })).toBeVisible()
    expect(warnings.filter((text) => /setLocale/.test(text))).toEqual([])
    await page.evaluate(() => window.lib.setLocale({}))
  })
})
