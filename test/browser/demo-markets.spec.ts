import { expect, test, type Page } from '@playwright/test'

// The markets demo (demo/markets.html) with a made-up adapter in place of the packages: two providers with invented
// ids that answer from memory (they imitate no real provider). It opens as a workspace; each chart has its own
// provider and market; the layout and desktop menus and the sync switches work; an empty state stays under the
// symbol search; a kept market whose provider isn't given asks for a pick; typing on a chart opens the search.

/** Runs in the page before the demo: window.candlDemoAdapters, and window.adapterLog of what each provider was asked. */
function testAdapter(): void {
  const w = window as unknown as Record<string, unknown>
  const log: string[] = []
  w.adapterLog = log
  const markets: Record<string, Array<{ id: string; ticker: string; name: string; type: string; exchange: string }>> = {
    'test-a': [{ id: 'A-1', ticker: 'AAA', name: 'Alpha', type: 'spot', exchange: 'Test X' }, { id: 'A-2', ticker: 'RELX', name: 'Rel X', type: 'stock', exchange: 'Test X' }],
    'test-b': [{ id: 'B-1', ticker: 'BBB', name: 'Beta', type: 'spot', exchange: 'Test Y' }, { id: 'B-2', ticker: 'RELY', name: 'Rel Y', type: 'stock', exchange: 'Test Y' }],
  }
  const bars = (count: number) => {
    const out = []
    let price = 100
    const start = Date.UTC(2026, 0, 1)
    for (let i = 0; i < count; i++) {
      const open = price
      price = Math.max(1, price + Math.sin(i / 9))
      out.push({ timestamp: start + i * 3_600_000, open, high: Math.max(open, price) + 0.5, low: Math.min(open, price) - 0.5, close: price, volume: 100 })
    }
    return out
  }
  const provider = (id: string, name: string) => ({
    id, name, market: 'Test markets',
    search: async (query: string) => markets[id]!.filter((entry) => query === '' || entry.ticker.startsWith(query.toUpperCase())),
    resolve: async (ticker: string) => markets[id]!.find((entry) => entry.ticker === ticker) ?? null,
    loader: () => ({
      getBars: ({ symbol, type, callback }: { symbol: { ticker: string }; type: string; callback(bars: unknown[], more: boolean): void }) => {
        log.push(`${id} ${symbol.ticker} ${type}`)
        callback(type === 'init' ? bars(300) : [], false)
      },
    }),
  })
  w.candlDemoAdapters = [{ id: 'test-adapter', providers: [provider('test-a', 'Test A'), provider('test-b', 'Test B')] }]
  w.candlDemoFirst = { ticker: 'AAA', provider: 'test-a' }
}

async function open(page: Page, before?: () => void): Promise<void> {
  await page.addInitScript(testAdapter)
  if (before) await page.addInitScript(before)
  await page.goto('/demo/markets.html')
  await page.waitForFunction(() => (window as unknown as { demoReady?: boolean }).demoReady === true)
  // Every chart's bars and menus there.
  await page.evaluate(() => Promise.all((window as unknown as { workspace: { charts(): Array<{ ready(): Promise<boolean> }> } }).workspace.charts().map((chart) => chart.ready())))
}

type Ws = { charts(): Array<typeof window.chart>; activeChart(): typeof window.chart; getLayout(): string; getSync(): Record<string, boolean>; getDesktops(): Array<{ name: string; active: boolean }>; setActiveChart(index: number): void }
const charts = (page: Page) => page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.charts().map((chart) => `${String(chart.getSymbol()?.provider)} ${chart.getSymbol()?.ticker}`))
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Chart tools' }).filter({ visible: true })

test.describe('the markets demo', () => {
  test('opens as a workspace with the layout button and the desktops menu, on the adapters\' first market', async ({ page }) => {
    await open(page)
    await expect(bar(page).locator('button[data-item="layout"]')).toBeVisible()
    await expect(bar(page).locator('button[data-item="desktops"]')).toHaveText('Default')
    expect(await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.getLayout())).toBe('2h')
    expect(await charts(page)).toEqual(['test-a AAA', 'test-a AAA'])
  })

  test('four charts from the layout menu, each with its own provider and market; the sync switches and the desktops menu work', async ({ page }) => {
    await open(page)
    await bar(page).locator('button[data-item="layout"]').click()
    const menu = page.getByRole('menu', { name: 'Chart layout' })
    await menu.getByRole('menuitemradio', { name: 'Two by two' }).click()
    await expect(page.locator('.candl-ws-cell')).toHaveCount(4)
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      const w = (window as unknown as { workspace: Ws }).workspace
      w.charts()[1].setSymbol({ ticker: 'BBB', provider: 'test-b' })
      w.charts()[3].setSymbol({ ticker: 'RELY', provider: 'test-b' })
    })
    await expect.poll(() => charts(page)).toEqual(['test-a AAA', 'test-b BBB', 'test-a AAA', 'test-b RELY'])
    await expect.poll(() => page.evaluate(() => (window as unknown as { adapterLog: string[] }).adapterLog.filter((entry) => entry.endsWith('init')))).toEqual(
      expect.arrayContaining(['test-a AAA init', 'test-b BBB init', 'test-b RELY init']),
    )
    for (const chart of [0, 1, 2, 3]) await expect.poll(() => page.evaluate((at) => (window as unknown as { workspace: Ws }).workspace.charts()[at].getDataList().length, chart)).toBe(300)
    // Sync in layout: Symbol puts the active chart's market (with its provider) on every chart.
    await bar(page).locator('button[data-item="layout"]').click()
    await menu.getByRole('menuitemcheckbox', { name: /^Symbol/ }).click()
    expect(await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.getSync().symbol)).toBe(true)
    await expect.poll(() => charts(page)).toEqual(['test-a AAA', 'test-a AAA', 'test-a AAA', 'test-a AAA'])
    await page.keyboard.press('Escape')
    await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.charts()[2].setSymbol({ ticker: 'BBB', provider: 'test-b' }))
    await expect.poll(() => charts(page)).toEqual(['test-b BBB', 'test-b BBB', 'test-b BBB', 'test-b BBB'])
    // The desktops menu: a new desktop, then back to Default with its four charts.
    await bar(page).locator('button[data-item="desktops"]').click()
    const desktops = page.getByRole('menu', { name: 'Workspaces' })
    await desktops.getByRole('menuitem', { name: 'New workspace' }).click()
    await page.getByRole('menuitem', { name: /^Create|^Save|^Ok/ }).first().click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.getDesktops().length)).toBe(2)
    expect(await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.getLayout())).toBe('1')
    await bar(page).locator('button[data-item="desktops"]').click()
    await page.getByRole('menuitemradio', { name: 'Default' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.getLayout())).toBe('4')
    await expect.poll(() => charts(page)).toEqual(['test-b BBB', 'test-b BBB', 'test-b BBB', 'test-b BBB'])
  })

  test('an empty state stays under the symbol search: the search\'s rows are what is at their points', async ({ page }) => {
    // No first market: every chart asks for a pick.
    await open(page, () => ((window as unknown as Record<string, unknown>).candlDemoFirst = null))
    await expect(page.locator('.candl-empty').first()).toBeVisible()
    await page.evaluate(() => (window as unknown as { workspace: { setLayout(id: string): void } }).workspace.setLayout('4'))
    await expect(page.locator('.candl-empty')).toHaveCount(4)
    await bar(page).locator('[data-item="symbol"]').click()
    const rows = page.locator('.candl-ss-choice')
    await expect(rows).toHaveCount(2)
    const topmost = await rows.evaluateAll((buttons) => buttons.map((button) => {
      const box = button.getBoundingClientRect()
      const points = [[box.left + 8, box.top + box.height / 2], [box.left + box.width / 2, box.top + box.height / 2], [box.right - 8, box.top + box.height / 2]]
      return points.every(([x, y]) => button.contains(document.elementFromPoint(x!, y!)))
    }))
    expect(topmost).toEqual([true, true])
    // And the window's title.
    const title = page.getByRole('dialog', { name: 'Symbol search' })
    const box = (await title.boundingBox())!
    expect(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[role="dialog"]'), { x: box.x + box.width / 2, y: box.y + 20 })).toBe(true)
  })

  test('a kept desktop whose market\'s provider isn\'t given asks for a pick; a market set by the page from a missing provider says so', async ({ page }) => {
    await open(page, () => {
      const chart = { version: 1, symbol: { ticker: 'GONEUSDT', provider: 'not-given' }, period: { span: 1, type: 'hour' }, theme: 'light', indicators: [], drawings: [], visibleRange: null }
      localStorage.setItem('candl-charts-lite.demo.markets.v1', JSON.stringify({ version: 1, active: 'default', desktops: [{ id: 'default', name: 'Default', layout: '2h', charts: [chart, chart] }] }))
    })
    await expect(page.locator('.candl-empty')).toHaveCount(2)
    await expect(page.locator('.candl-empty').first()).toContainText('Pick a market')
    await expect(page.locator('.candl-empty').first().getByRole('button', { name: 'Search markets' })).toBeVisible()
    await expect(page.getByText('No provider for GONEUSDT')).toHaveCount(0)
    await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.charts()[0].setSymbol({ ticker: 'GONEUSDT', provider: 'not-given' }))
    await expect(page.getByText('No provider for GONEUSDT')).toHaveCount(1)
  })

  test('typing on the chart opens the symbol search with what was typed; not in a text field; Escape gives the focus back', async ({ page }) => {
    await open(page)
    await page.mouse.click(300, 300)
    await page.keyboard.type('rel')
    const dialog = page.getByRole('dialog', { name: 'Symbol search' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('combobox')).toHaveValue('rel')
    await expect(dialog.locator('.candl-ss-choice')).toHaveCount(1)
    await expect(dialog.locator('.candl-ss-choice')).toContainText('RELX')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await page.evaluate(() => !!document.activeElement?.closest('.candl-ws-cell'))).toBe(true)
    // In a text field of the page: nothing opens.
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.id = 'page-field'
      input.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:5000'
      document.body.appendChild(input)
    })
    await page.locator('#page-field').click()
    await page.keyboard.type('abc')
    await expect(page.locator('#page-field')).toHaveValue('abc')
    await expect(dialog).toHaveCount(0)
  })

  test('a time frame typed is offered first: Switch to 15m, and Enter switches the active chart', async ({ page }) => {
    await open(page)
    await page.mouse.click(300, 300)
    await page.keyboard.type('15')
    const dialog = page.getByRole('dialog', { name: 'Symbol search' })
    await expect(dialog.locator('[role="option"]').first()).toHaveText('Switch to 15m')
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { workspace: Ws }).workspace.activeChart().getPeriod())).toEqual({ span: 15, type: 'minute' })
  })

  test('symbolSearch.typeToOpen: false leaves the keys alone', async ({ page }) => {
    await page.goto('/test/browser/pages/harness.html')
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    await page.evaluate(testAdapter)
    await page.evaluate(async () => {
      const w = window as unknown as Record<string, unknown> & { lib: { init(id: string, options: unknown): typeof window.chart } }
      const chart = w.lib.init('chart', { topBar: true, layouts: false, adapters: w.candlDemoAdapters, symbolSearch: { typeToOpen: false } })
      chart.setPeriod({ span: 1, type: 'hour' })
      chart.setSymbol({ ticker: 'AAA', provider: 'test-a' })
      window.chart = chart
      await chart.ready()
    })
    await page.mouse.click(400, 300)
    await page.keyboard.type('rel')
    await page.waitForTimeout(300)
    await expect(page.getByRole('dialog', { name: 'Symbol search' })).toHaveCount(0)
  })
})
