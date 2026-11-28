import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// CandL's own cases for indicator scripts, run in the browser through the script engine's workers: what a script can
// reach, a runaway one, the classic syntax's tints and marks, a failing script on the chart, and a strategy's trades.

type Output = { name: string; style?: string; values: Array<number | null>; colors?: Array<string | null> }
type Computed = { outputs: Output[]; shapes?: { markers: Array<{ shape: string; tip?: boolean; text?: string }>; lines: unknown[] }; notice?: string; failed?: boolean }
type Row = { id: string; color: string; label: string; values: string; failed: boolean }
type Layer = {
  results: Map<string, Computed>
  legendRows(): Row[]
  paneRegions(): Array<{ top: number; bottom: number }>
  strategyReports(): Array<{ uid: string; strategy: { stats: { netProfit: number; totalTrades: number }; trades: unknown[]; open: unknown[] } }>
}

async function chart(page: Page, makeOptions: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (makeOptions) => {
    window.makeChart('chart', makeOptions)
    await window.chart.ready()
    await window.settled()
  }, makeOptions)
}

/**
 * Adds a script indicator and waits for its first run: its id. Saved to the scripts' list and added by its name, as
 * a page that kept it does, so a script that fails when it runs is on the chart too (createScriptIndicator refuses it).
 */
const addScript = (page: Page, source: string, pane: 'main' | 'separate' = 'main'): Promise<string> => page.evaluate(async ({ source, pane }) => {
  const saved = window.chart.saveCustomScript({ name: 'Script A', source, pane })
  const id = window.chart.createIndicator(`script:${saved.id}`) as string
  await window.chart.ready()
  const layer = (window.chart as unknown as { indicators: Layer }).indicators
  for (let tries = 0; tries < 300 && !layer.results.get(id)?.outputs.length && !layer.results.get(id)?.notice; tries += 1) await new Promise((done) => setTimeout(done, 30))
  return id
}, { source, pane })

const result = (page: Page, id: string): Promise<Computed | undefined> => page.evaluate((id) => {
  const found = (window.chart as unknown as { indicators: Layer }).indicators.results.get(id)
  return found ? JSON.parse(JSON.stringify(found, (key, value) => (key === 'instance' || key === 'definition' ? undefined : value))) as Computed : undefined
}, id)

const row = (page: Page, id: string): Promise<Row | undefined> => page.evaluate((id) => (window.chart as unknown as { indicators: Layer }).indicators.legendRows().find((entry) => entry.id === id), id)

/** The average colour of a strip of the chart as toImage draws it, in CSS px from its top left. */
const stripColour = (page: Page, x: number, y: number, width: number): Promise<{ r: number; g: number; b: number }> => page.evaluate(async ({ x, y, width }) => {
  const image = new Image()
  image.src = window.chart.toImage()
  await image.decode()
  const box = document.querySelector('#chart')!.getBoundingClientRect()
  const scale = image.width / box.width
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  const data = context.getImageData(Math.round(x * scale), Math.round(y * scale), Math.round(width * scale), 1).data
  let r = 0, g = 0, b = 0
  for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2] }
  const n = data.length / 4
  return { r: r / n, g: g / n, b: b / n }
}, { x, y, width })

const frame = (page: Page) => page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotTop: number; plotHeight: number; plotWidth: number } } }).surface.getFrame())

test.describe('a script in the classic syntax', () => {
  test('tints the price chart behind the candles, marks bars with a character and arrows, and its legend reads its line', async ({ page }) => {
    await chart(page)
    const id = await addScript(page, `// @name Classic
bgcolor(close.map(() => color.new('red', 50)))
plotchar(close.map((_, i) => i % 5 === 0), { char: '★', color: color.yellow })
plotarrow(ta.change(close))
plot(ta.sma(close, 10), { color: color.rgb(41, 98, 255), name: 'Average' })
`)
    const shown = (await result(page, id))!
    expect({ styles: shown.outputs.map((output) => output.style), shapes: [...new Set(shown.shapes?.markers.map((marker) => marker.shape))].sort(), notice: shown.notice ?? null })
      .toEqual({ styles: ['bgcolor', 'line'], shapes: ['arrowDown', 'arrowUp', 'char'], notice: null })
    await expect.poll(async () => (await row(page, id))?.values ?? '').toMatch(/^[\d,.]+$/)
    const { plotTop, plotWidth } = await frame(page)
    await expect.poll(async () => {
      const { r, g, b } = await stripColour(page, plotWidth * 0.3, plotTop + 2, plotWidth * 0.5)
      return r > g + 40 && r > b + 40
    }).toBe(true)
  })

  test('in its own pane, the tint fills the pane behind the bars it gives a colour', async ({ page }) => {
    await chart(page)
    await addScript(page, `// @name Classic oscillator
const r = ta.rsi(close, 14)
bgcolor(r.map((v) => (v === null ? null : 'rgba(0, 200, 0, 0.6)')))
plot(r, { name: 'RSI' })
`, 'separate')
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions().length)).toBe(1)
    const region = await page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions()[0])
    const { plotWidth } = await frame(page)
    await expect.poll(async () => {
      const { r, g, b } = await stripColour(page, plotWidth * 0.5, region.top + 3, plotWidth * 0.3)
      return g > r + 40 && g > b + 40
    }).toBe(true)
  })

  test('a saved script written for the first API runs through the workers, in its own colour', async ({ page }) => {
    await chart(page)
    const id = await addScript(page, 'const average = sma(close, 20);\nplot(average, { name: "Custom MA", color: "#f2b84b", lineWidth: 2 });')
    await expect.poll(async () => (await row(page, id))?.color.toLowerCase()).toBe('#f2b84b')
  })
})

/** Each probe gives the thing a script must not reach; 1 = reachable (a hole). */
const ESCAPE_PROBES: Record<string, string> = {
  selfFetch: 'self.fetch',
  globalThisFetch: 'globalThis.fetch',
  bareFetch: 'fetch',
  sloppyThis: '(function () { return this })().fetch',
  fnConstructor: "(() => 0).constructor('return fetch')()",
  arrayCtorCtor: "[].constructor.constructor('return self')().fetch",
  asyncFnConstructor: "Object.getPrototypeOf(async function () {}).constructor('return fetch')",
  genFnConstructor: "Object.getPrototypeOf(function* () {}).constructor('return fetch')",
  importScripts: 'importScripts',
  xhr: 'XMLHttpRequest',
  webSocket: 'WebSocket',
  eventSource: 'EventSource',
  indexedDB: 'indexedDB',
  broadcast: 'BroadcastChannel',
  worker: 'Worker',
  evalGlobal: 'eval',
  setTimeoutString: 'setTimeout',
  postMessage: 'postMessage',
  addEventListener: 'addEventListener',
  eventTarget: 'EventTarget',
  navigator: 'navigator',
}

test.describe('what a script can reach, in a worker', () => {
  test('not the network, eval, or the worker\'s messaging', async ({ page }) => {
    await chart(page)
    const leaked: string[] = []
    page.on('request', (request) => { if (request.url().includes('exfil.invalid')) leaked.push(request.url()) })
    const source = Object.entries(ESCAPE_PROBES).map(([name, expr]) =>
      `{ let open = 0; try { const v = ${expr}; open = v === undefined || v === null ? 0 : 1 } catch (e) { open = 0 }\n  plot(close.map(() => open), { name: '${name}' }) }`).join('\n')
    const id = await addScript(page, source, 'separate')
    const found = (await result(page, id))!
    expect(found.notice ?? null).toBeNull()
    const values = Object.fromEntries(found.outputs.map((output) => [output.name, output.values[0]]))
    expect(Object.keys(values).sort()).toEqual(Object.keys(ESCAPE_PROBES).sort())
    expect(Object.entries(values).filter(([, value]) => value !== 0).map(([name]) => name), 'escape hatches still reachable').toEqual([])
    expect(leaked).toEqual([])
  })

  test('patching an intrinsic fails, and the scripts after it are unharmed', async ({ page }) => {
    const bars = Array.from({ length: 30 }, (_, i) => ({ timestamp: Date.UTC(2026, 0, 1) + i * 60_000, open: i + 1, high: i + 2, low: i, close: i + 1, volume: 1 }))
    await chart(page, { bars })
    const failed: Array<string | null> = []
    for (const vandal of ['Array.prototype.map = () => []; plot(close)', 'ta.sma = () => []; plot(close)', 'Math.max = () => 0; plot(close)']) {
      const id = await addScript(page, vandal)
      failed.push((await result(page, id))?.failed ? 'refused' : 'allowed')
    }
    expect(failed).toEqual(['refused', 'refused', 'refused'])
    const honest = await addScript(page, 'plot(ta.sma(close, 3).map((v) => v)); plot(close.map(() => Math.max(1, 2)))')
    const found = (await result(page, honest))!
    expect(found.outputs[0].values[29]).toBe(29)
    expect(found.outputs[1].values[0]).toBe(2)
  })

  test('a runaway script is stopped within its budget, says so, isn\'t run again on every tick, and the rest keep working', async ({ page }) => {
    await chart(page)
    const sma = await page.evaluate(() => window.chart.createIndicator('SMA') as string)
    const started = Date.now()
    const loop = await addScript(page, 'while (true) {}\nplot(close)')
    await expect.poll(async () => (await row(page, loop))?.values ?? '').toMatch(/Stopped: took more than/)
    expect(Date.now() - started).toBeLessThan(5_000)
    expect((await row(page, loop))!.failed).toBe(true)
    // Live updates for a while: it stays stopped, and the SMA still has its values.
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => {
        const last = window.chart.getDataList().at(-1)
        window.push({ ...last, close: last.close + 0.1, high: Math.max(last.high, last.close + 0.1) })
      })
      await page.waitForTimeout(400)
    }
    expect((await row(page, loop))!.values).toMatch(/Stopped: took more than/)
    await expect.poll(async () => (await row(page, sma))?.values ?? '').toMatch(/\d/)
  })
})

test.describe('a script that fails on the chart', () => {
  test('its legend row carries the error and says it with the line; a healthy row has none; the console hears it once', async ({ page }) => {
    const warnings: string[] = []
    page.on('console', (message) => { if (message.type() === 'warning' && message.text().includes('nope')) warnings.push(message.text()) })
    await chart(page)
    const sma = await page.evaluate(() => window.chart.createIndicator('SMA') as string)
    const bad = await addScript(page, 'plot(close)\nplot(nope)')
    await expect.poll(async () => (await row(page, bad))?.values).toBe('Error: Line 2, column 6: nope is not defined')
    expect((await row(page, bad))!.failed).toBe(true)
    await expect.poll(async () => (await row(page, sma))?.values ?? '').toMatch(/\d/)
    expect((await row(page, sma))!.failed).toBe(false)
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => {
        const last = window.chart.getDataList().at(-1)
        window.push({ ...last, close: last.close + 0.1, high: Math.max(last.high, last.close + 0.1) })
      })
      await page.waitForTimeout(500)
    }
    expect(warnings.length).toBeLessThanOrEqual(1)
  })

  test('more than five different requests is an error in the legend, in words', async ({ page }) => {
    await chart(page)
    const calls = Array.from({ length: 6 }, (_, i) => `request('M${i}USDT', '1D')`).join('; ')
    const id = await addScript(page, `${calls}\nplot(close)`)
    await expect.poll(async () => (await row(page, id))?.values ?? '').toContain('A script can request at most 5 different markets or time frames')
    expect((await row(page, id))!.failed).toBe(true)
  })

  test.fixme('request() reads another market and another time frame, lined up with the chart\'s bars', async () => {
    // The package passes no request host to the indicator layer, so a script's request() has nothing to read from.
  })
})

const STRATEGY = `//@name Cross strategy
//@placement overlay
const fast = ta.sma(close, 3)
const slow = ta.sma(close, 8)
strategy.position({ initialCapital: 10000, defaultQty: 1 })
strategy.entry('long', { direction: 'long', when: ta.crossover(fast, slow) })
strategy.close('long', ta.crossunder(fast, slow))
plot(fast, { name: 'Fast' })
plot(slow, { name: 'Slow' })`

test.describe('a strategy on the chart', () => {
  const state = (page: Page, id: string) => page.evaluate((id) => {
    const layer = (window.chart as unknown as { indicators: Layer }).indicators
    const report = layer.strategyReports().find((entry) => entry.uid === id)!
    const shapes = layer.results.get(id)?.shapes
    return { trades: report.strategy.stats.totalTrades, open: report.strategy.open.length, net: report.strategy.stats.netProfit, markers: shapes?.markers ?? [], lines: shapes?.lines.length ?? 0 }
  }, id)

  test('its trades are on the chart: an arrow for every entry and exit with its price, a line for a trade still open; the order size changes the result', async ({ page }) => {
    await chart(page)
    const id = await addScript(page, STRATEGY)
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.strategyReports().length)).toBe(1)
    const before = await state(page, id)
    expect(before.trades).toBeGreaterThan(2)
    expect(before.markers).toHaveLength(before.trades * 2 + before.open)
    expect(before.markers.every((marker) => marker.tip === true && (marker.shape === 'arrowUp' || marker.shape === 'arrowDown') && /\d/.test(marker.text ?? ''))).toBe(true)
    expect(before.lines).toBe(before.open)
    // Its name carries none of the strategy's settings.
    expect((await row(page, id))!.label).toBe('Script A')
    // The order size is one of its settings: three units make three times the profit.
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    const dialog = page.locator('.candl-isettings')
    await expect(dialog.locator('[data-input="strategy_qty"]')).toHaveValue('1')
    await expect(dialog.locator('[data-input="strategy_capital"]')).toHaveValue('10000')
    await dialog.locator('[data-input="strategy_qty"]').fill('3')
    await dialog.locator('[data-input="strategy_qty"]').press('Enter')
    await expect.poll(async () => (await state(page, id)).net).toBeCloseTo(before.net * 3, 1)
  })

  test('its own settings are the defaults the script gives', async ({ page }) => {
    await chart(page)
    const id = await addScript(page, STRATEGY.replace('initialCapital: 10000, defaultQty: 1', 'initialCapital: 2500, defaultQty: 2, commission: 0.5, slippage: 0.25'))
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.strategyReports().length)).toBe(1)
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    const dialog = page.locator('.candl-isettings')
    await expect(dialog.locator('[data-input="strategy_capital"]')).toHaveValue('2500')
    await expect(dialog.locator('[data-input="strategy_qty"]')).toHaveValue('2')
    await expect(dialog.locator('[data-input="strategy_commission"]')).toHaveValue('0.5')
    await expect(dialog.locator('[data-input="strategy_slippage"]')).toHaveValue('0.25')
  })

  test.fixme('its report: the numbers and the list of trades under the chart, opened from its legend row', async () => {
    // The package computes a strategy's report (strategyReports) but has no panel that shows it.
  })
})
