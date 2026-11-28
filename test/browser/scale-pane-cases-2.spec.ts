import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// The price scale: the A and L buttons at its foot, its right-click menu's modes, Auto, the ratio
// lock and Invert, its labels, a fit that lands at once while scrolling, and what it writes on a
// short price chart, on an indicator pane, and while scrolled back from the latest bar.

interface ScaleState { auto: boolean; mode: string; inverted: boolean; lockRatio: number | null; ratio: number | null; mainOnly: boolean }
interface Rect { id: string; x: number; y: number; width: number; height: number }

/** Every text the charts draw, in CSS px of their canvas, with the canvas it went on. */
const RECORD_TEXTS = `(() => {
  const texts = []
  window.__texts = texts
  const fillText = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
    const box = this.canvas.getBoundingClientRect()
    const ratio = this.canvas.width / Math.max(1, box.width)
    const point = this.getTransform().transformPoint(new DOMPoint(x, y))
    texts.push({ text: String(text), x: point.x / ratio, y: point.y / ratio, canvas: this.canvas })
    if (texts.length > 20000) texts.splice(0, 10000)
    return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth)
  }
})()`

async function chart(page: Page, options: { bars?: unknown[]; options?: Record<string, unknown>; symbol?: Record<string, unknown> } = {}): Promise<void> {
  await page.addInitScript({ content: RECORD_TEXTS })
  await openHarness(page)
  await page.evaluate(async ({ bars, options, symbol }) => {
    const made = window.makeChart('chart', { ...(bars ? { bars } : {}), options: options ?? {} })
    if (symbol) made.setSymbol(symbol)
    await window.settled()
    await made.ready()
    await window.drawn(3)
  }, options)
}

const state = (page: Page): Promise<ScaleState> => page.evaluate(() => (window.chart as unknown as { surface: { getPriceScaleState(): ScaleState } }).surface.getPriceScaleState())
const zoom = (page: Page): Promise<number> => page.evaluate(() => (window.chart as unknown as { surface: { priceZoom: number } }).surface.priceZoom)
const rects = (page: Page): Promise<Rect[]> => page.evaluate(() => (window.chart as unknown as { surface: { scaleControlRects(): Rect[] } }).surface.scaleControlRects())
const canvasBox = async (page: Page) => (await page.locator('#chart canvas:not(.candl-overlay)').boundingBox())!

/** The texts the main canvas writes in one whole paint of it, at x past the plot (the price axis), inside the price chart. */
const axisLabels = (page: Page): Promise<string[]> => page.evaluate(async () => {
  const w = window as unknown as { __texts: Array<{ text: string; x: number; y: number; canvas: HTMLCanvasElement }>; chart: { surface: { invalidate(): void; getFrame(): { plotWidth: number; plotTop: number; plotHeight: number } } } }
  const canvas = document.querySelector('#chart canvas:not(.candl-overlay)')
  w.__texts.length = 0
  w.chart.surface.invalidate()
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const frame = w.chart.surface.getFrame()
  // The scale's own labels: not the live price's tag, which writes its price beside the change.
  const tag = (window.chart as unknown as { candles: { axisTagBand(): { top: number; bottom: number } | null } }).candles.axisTagBand()
  const onTag = (y: number): boolean => tag !== null && y >= tag.top && y <= tag.bottom
  return w.__texts.filter((entry) => entry.canvas === canvas && entry.x > frame.plotWidth && entry.y > frame.plotTop && entry.y < frame.plotTop + frame.plotHeight && !onTag(entry.y)).map((entry) => entry.text)
    // The A and L buttons write their letters there too.
    .filter((text) => text !== 'A' && text !== 'L')
})

async function axisMenu(page: Page) {
  const box = await canvasBox(page)
  const frame = await page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame())
  await page.mouse.click(box.x + frame.plotWidth + 25, box.y + box.height * 0.4, { button: 'right' })
  const menu = page.getByRole('menu', { name: 'Price scale' })
  await expect(menu).toBeVisible()
  return menu
}

const clickRect = async (page: Page, rect: Rect): Promise<void> => {
  const box = await canvasBox(page)
  await page.mouse.move(box.x + rect.x + rect.width / 2, box.y + rect.y + rect.height / 2)
  await page.mouse.click(box.x + rect.x + rect.width / 2, box.y + rect.y + rect.height / 2)
}

/** Bars of a random walk with an occasional long wick, seeded so each run is the same. */
function wickyBars(count: number): unknown[] {
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  let price = 97000
  const start = Date.UTC(2026, 0, 1)
  return Array.from({ length: count }, (_, i) => {
    const open = price
    price += (rnd() - 0.5) * 120
    const wick = rnd() < 0.05 ? 600 + rnd() * 900 : 40 * rnd()
    const up = rnd() < 0.5
    return { timestamp: start + i * 60_000, open, close: price, high: Math.max(open, price) + (up ? wick : 20), low: Math.min(open, price) - (up ? 20 : wick), volume: 10 }
  })
}

test.describe('the A and L buttons', () => {
  test('sit side by side at the foot of the price axis', async ({ page }) => {
    await chart(page)
    const shown = await rects(page)
    expect(shown.map((rect) => rect.id)).toEqual(['auto', 'log'])
    expect(shown[0].y).toBe(shown[1].y)
    expect(shown[1].x).toBeGreaterThan(shown[0].x + shown[0].width)
  })

  test('A fits the bars again after the price scale was stretched; L turns the log scale on and off', async ({ page }) => {
    await chart(page)
    const box = await canvasBox(page)
    const [auto, log] = await rects(page)
    const axisX = box.x + auto.x + auto.width / 2
    await page.mouse.move(axisX, box.y + 120)
    await page.mouse.down()
    await page.mouse.move(axisX, box.y + 220, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => Math.abs((await zoom(page)) - 1)).toBeGreaterThan(0.01)
    await clickRect(page, auto)
    await expect.poll(() => zoom(page)).toBe(1)
    await clickRect(page, log)
    await expect.poll(async () => (await state(page)).mode).toBe('log')
    await clickRect(page, log)
    await expect.poll(async () => (await state(page)).mode).toBe('regular')
  })

  test('A and the axis menu\'s Auto are one switch: each shows what the other set', async ({ page }) => {
    await chart(page)
    const [auto] = await rects(page)
    const menuAuto = async () => (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ })
    expect((await state(page)).auto).toBe(true)
    await (await menuAuto()).click()
    await expect.poll(async () => (await state(page)).auto).toBe(false)
    await clickRect(page, auto)
    await expect.poll(async () => (await state(page)).auto).toBe(true)
    await expect(await menuAuto()).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await clickRect(page, auto)
    await expect.poll(async () => (await state(page)).auto).toBe(false)
    await expect(await menuAuto()).toHaveAttribute('aria-checked', 'false')
  })
})

test('the price axis fits each scroll step at once over long wicks', async ({ page }) => {
  await chart(page, { bars: wickyBars(2000) })
  const range = () => page.evaluate(() => new Promise<{ min: number; max: number }>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve((window.chart as unknown as { surface: { getVisiblePriceRange(): { min: number; max: number } } }).surface.getVisiblePriceRange())))
  }))
  const box = await canvasBox(page)
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
  let moved = 0
  for (let step = 0; step < 24; step += 1) {
    const before = await range()
    await page.mouse.wheel(-240, 0)
    const next = await range()
    await page.waitForTimeout(250)
    const settled = await range()
    const span = settled.max - settled.min
    expect(Math.abs(next.min - settled.min) / span, `step ${step}: the bottom moved after the scroll`).toBeLessThan(1e-6)
    expect(Math.abs(next.max - settled.max) / span, `step ${step}: the top moved after the scroll`).toBeLessThan(1e-6)
    if (Math.abs(before.min - settled.min) + Math.abs(before.max - settled.max) > 0) moved += 1
  }
  expect(moved).toBeGreaterThan(4)
})

test.describe('the price axis menu', () => {
  test('each scale in turn: prices, a percent change, an index from 100, a log scale; the L button and the menu agree', async ({ page }) => {
    await chart(page)
    const plain = await axisLabels(page)
    expect(plain.length).toBeGreaterThan(2)
    expect(plain.every((label) => /^[\d,]+\.\d+$/.test(label))).toBe(true)
    await (await axisMenu(page)).getByRole('menuitemradio', { name: /^Percent/ }).click()
    await expect.poll(async () => (await state(page)).mode).toBe('percent')
    expect((await axisLabels(page)).every((label) => /%$/.test(label))).toBe(true)
    // One scale at a time; Auto is its own switch and stays on.
    const menu = await axisMenu(page)
    await expect(menu.locator('[role="menuitemradio"][aria-checked="true"]')).toHaveCount(1)
    await expect(menu.getByRole('menuitemradio', { name: /^Percent/ })).toHaveAttribute('aria-checked', 'true')
    await expect(menu.getByRole('menuitemcheckbox', { name: /^Auto/ })).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await (await axisMenu(page)).getByRole('menuitemradio', { name: /^Indexed to 100/ }).click()
    await expect.poll(async () => (await state(page)).mode).toBe('indexed')
    const indexed = await axisLabels(page)
    expect(indexed.every((label) => /^\d+\.\d\d$/.test(label))).toBe(true)
    expect(indexed.map(Number).some((value) => value > 90 && value < 110)).toBe(true)
    await (await axisMenu(page)).getByRole('menuitemradio', { name: /^Logarithmic/ }).click()
    await expect.poll(async () => (await state(page)).mode).toBe('log')
    // The L button turns it off again, and the menu says so.
    await clickRect(page, (await rects(page)).find((rect) => rect.id === 'log')!)
    await expect.poll(async () => (await state(page)).mode).toBe('regular')
    await expect((await axisMenu(page)).getByRole('menuitemradio', { name: /^Regular/ })).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
  })

  test('Invert scale: higher prices lower down; a line and the crosshair read the right prices, inverted or not', async ({ page }) => {
    await chart(page, { options: { drawings: {} } })
    await page.evaluate(async () => {
      await window.chart.ready()
      ;(window.chart as unknown as { drawings: { setMagnet(on: boolean): void } }).drawings.setMagnet(false)
    })
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Invert scale/ }).click()
    await expect.poll(async () => (await state(page)).inverted).toBe(true)
    const read = () => page.evaluate(() => {
      const frame = (window.chart as unknown as { surface: { getFrame(): { plotTop: number; plotHeight: number; yToPrice(y: number): number } } }).surface.getFrame()
      return { top: frame.yToPrice(frame.plotTop + 10), bottom: frame.yToPrice(frame.plotTop + frame.plotHeight - 10) }
    })
    await expect.poll(async () => { const flipped = await read(); return flipped.top < flipped.bottom }).toBe(true)
    const priceAt = (y: number) => page.evaluate((y) => (window.chart as unknown as { surface: { getFrame(): { yToPrice(y: number): number } } }).surface.getFrame().yToPrice(y), y)
    const box = await canvasBox(page)
    // The crosshair's price tag reads the price under the pointer.
    const hoverY = Math.round(box.height * 0.6)
    await page.mouse.move(box.x + box.width * 0.5, box.y + hoverY)
    await frames(page)
    const tag = await page.evaluate(async (hoverY) => {
      const w = window as unknown as { __texts: Array<{ text: string; x: number; y: number }>; chart: { surface: { invalidate(): void; invalidateOverlay(): void; getFrame(): { plotWidth: number } } } }
      w.__texts.length = 0
      w.chart.surface.invalidate()
      w.chart.surface.invalidateOverlay()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const frame = w.chart.surface.getFrame()
      return w.__texts.filter((entry) => entry.x >= frame.plotWidth && Math.abs(entry.y - hoverY) < 6 && /^[\d,]+\.\d+$/.test(entry.text)).map((entry) => entry.text)
    }, hoverY)
    const hovered = await priceAt(hoverY)
    expect(tag.some((text) => Math.abs(Number(text.replace(/,/g, '')) - hovered) / hovered < 0.001)).toBe(true)
    // A horizontal line drawn here sits on the price here.
    const lineY = Math.round(box.height * 0.25)
    await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
    await page.mouse.click(box.x + box.width * 0.3, box.y + lineY)
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(1)
    const linePrice = () => page.evaluate(() => {
      const id = window.chart.getDrawings()[0].id as string
      return (window.chart.getDrawingStyle(id) as { points: Array<{ price: number }> }).points[0].price
    })
    const line = await linePrice()
    const there = await priceAt(lineY)
    expect(Math.abs(line - there) / there).toBeLessThan(0.002)
    // Upright again: the line keeps its price, and moves with it.
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Invert scale/ }).click()
    await expect.poll(async () => (await state(page)).inverted).toBe(false)
    await expect.poll(async () => { const upright = await read(); return upright.top > upright.bottom }).toBe(true)
    expect(await linePrice()).toBe(line)
    const yOf = (price: number) => page.evaluate((price) => (window.chart as unknown as { surface: { getFrame(): { priceToY(price: number): number } } }).surface.getFrame().priceToY(price), price)
    expect(Math.abs((await yOf(line)) - lineY)).toBeGreaterThan(1)
  })

  test.fixme('Alt+L, Alt+P and Alt+I turn Log, Percent and Invert on and off', async () => {
    // Not in the package: the chart's keys are Escape, Delete, Enter, undo and redo; the scale's modes are the menu's and the L button's.
  })

  test('Auto unticked holds the range; Lock price to bar ratio shows the ratio and links the axes; ticking Auto fits again', async ({ page }) => {
    await chart(page)
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ }).click()
    await expect.poll(async () => (await state(page)).auto).toBe(false)
    // Held: live bars far outside the range don't move it.
    const held = await page.evaluate(() => (window.chart as unknown as { surface: { getVisiblePriceRange(): { min: number; max: number } } }).surface.getVisiblePriceRange())
    await page.evaluate(() => {
      const last = window.chart.getDataList().at(-1)
      window.push({ ...last, high: last.high * 3, close: last.high * 2.5 })
    })
    await frames(page, 3)
    expect(await page.evaluate(() => (window.chart as unknown as { surface: { getVisiblePriceRange(): { min: number; max: number } } }).surface.getVisiblePriceRange())).toEqual(held)
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ }).click()
    await expect.poll(async () => (await state(page)).auto).toBe(true)
    const menu = await axisMenu(page)
    const lock = menu.getByRole('menuitemcheckbox', { name: /^Lock price to bar ratio/ })
    await expect(lock).toContainText(/\d/)
    await lock.click()
    await expect.poll(async () => (await state(page)).lockRatio).toBeGreaterThan(0)
    expect((await state(page)).auto).toBe(false)
    const bars = () => page.evaluate(() => { const { start, end } = (window.chart as unknown as { surface: { ts: { view: { start: number; end: number } } } }).surface.ts.view; return end - start })
    const before = await bars()
    const box = await canvasBox(page)
    const frame = await page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame())
    await page.mouse.move(box.x + frame.plotWidth + 25, box.y + box.height * 0.4)
    await page.mouse.down()
    await page.mouse.move(box.x + frame.plotWidth + 25, box.y + box.height * 0.55, { steps: 6 })
    await page.mouse.up()
    await expect.poll(bars).not.toBeCloseTo(before, 1)
    await expect.poll(async () => { const now = await state(page); return Math.abs(now.ratio! - now.lockRatio!) / now.lockRatio! }).toBeLessThan(0.01)
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ }).click()
    await expect.poll(async () => { const now = await state(page); return [now.auto, now.lockRatio] }).toEqual([true, null])
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Scale price chart only/ }).click()
    await expect.poll(async () => (await state(page)).mainOnly).toBe(true)
  })

  test('the scale and Auto are apart: another scale leaves Auto unticked, and ticking Auto leaves the scale', async ({ page }) => {
    await chart(page)
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ }).click()
    await expect.poll(async () => (await state(page)).auto).toBe(false)
    for (const [name, mode] of [['Percent', 'percent'], ['Indexed to 100', 'indexed'], ['Logarithmic', 'log'], ['Regular', 'regular']] as const) {
      await (await axisMenu(page)).getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click()
      await expect.poll(async () => (await state(page)).mode).toBe(mode)
      expect((await state(page)).auto, name).toBe(false)
      const menu = await axisMenu(page)
      await expect(menu.locator('[role="menuitemradio"][aria-checked="true"]')).toHaveCount(1)
      await expect(menu.getByRole('menuitemradio', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-checked', 'true')
      await expect(menu.getByRole('menuitemcheckbox', { name: /^Auto/ })).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Escape')
    }
    await (await axisMenu(page)).getByRole('menuitemradio', { name: /^Percent/ }).click()
    await expect.poll(async () => (await state(page)).mode).toBe('percent')
    await (await axisMenu(page)).getByRole('menuitemcheckbox', { name: /^Auto/ }).click()
    await expect.poll(async () => (await state(page)).auto).toBe(true)
    expect((await state(page)).mode).toBe('percent')
  })

  test('the Labels: the indicators\' tags leave the axis and come back; the high and low show; More settings… opens the scales', async ({ page }) => {
    await chart(page)
    await page.evaluate(async () => {
      window.chart.createIndicator('SMA')
      await window.chart.ready()
      await window.drawn(4)
    })
    const bands = () => page.evaluate(() => {
      const chart = window.chart as unknown as { indicators: { axisTagBands(): unknown[] }; candles: { axisTagBands(): unknown[] } }
      return { indicators: chart.indicators.axisTagBands().length, candles: chart.candles.axisTagBands().length }
    })
    await expect.poll(async () => (await bands()).indicators).toBeGreaterThan(0)
    const labels = async (name: string): Promise<void> => {
      await (await axisMenu(page)).getByRole('menuitem', { name: /^Labels/ }).hover()
      await page.locator('.candl-cmenu[data-menu-depth="1"]').getByRole('menuitemcheckbox', { name: new RegExp(`^${name}`) }).click()
      await frames(page, 3)
    }
    await labels('Indicator')
    await expect.poll(async () => (await bands()).indicators).toBe(0)
    await labels('Indicator')
    await expect.poll(async () => (await bands()).indicators).toBeGreaterThan(0)
    const candles = (await bands()).candles
    await labels('High and low')
    await expect.poll(async () => (await bands()).candles).toBe(candles + 2)
    await (await axisMenu(page)).getByRole('menuitem', { name: 'More settings…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Chart settings' })
    await expect(dialog.getByRole('tab', { selected: true })).toHaveText(/Scales/)
  })

  test('two charts keep their own scales', async ({ page }) => {
    await page.addInitScript({ content: RECORD_TEXTS })
    await openHarness(page, '?two')
    await page.evaluate(async () => {
      const w = window as unknown as { first: unknown; second: unknown }
      w.first = window.makeChart('a')
      await window.settled()
      w.second = window.makeChart('b')
      await window.settled()
    })
    const menuOn = async (selector: string) => {
      const box = (await page.locator(`${selector} canvas:not(.candl-overlay)`).boundingBox())!
      await page.mouse.click(box.x + box.width - 25, box.y + box.height * 0.4, { button: 'right' })
      const menu = page.getByRole('menu', { name: 'Price scale' })
      await expect(menu).toBeVisible()
      return menu
    }
    const states = () => page.evaluate(() => {
      const w = window as unknown as { first: { surface: { getPriceScaleState(): ScaleState } }; second: { surface: { getPriceScaleState(): ScaleState } } }
      return [w.first.surface.getPriceScaleState(), w.second.surface.getPriceScaleState()].map(({ mode, inverted }) => [mode, inverted])
    })
    await (await menuOn('#a')).getByRole('menuitemradio', { name: /^Logarithmic/ }).click()
    await (await menuOn('#b')).getByRole('menuitemradio', { name: /^Percent/ }).click()
    await (await menuOn('#b')).getByRole('menuitemcheckbox', { name: /^Invert scale/ }).click()
    await expect.poll(states).toEqual([['log', false], ['percent', true]])
  })

  test.fixme('getState keeps the price scale (mode, Invert, Auto), the panes\' heights and the collapsed panes, and setState puts them back', async () => {
    // Not in the package: getState holds the symbol, period, look, indicators, drawings and time window only.
  })
})

test.describe('what the scales write', () => {
  test('scrolled back so the last bar is off screen, the scales read the right-most bar on screen in outlined tags', async ({ page }) => {
    await page.addInitScript(() => {
      const outlines: Array<{ x: number; y: number }> = []
      Reflect.set(window, 'axisOutlines', outlines)
      const strokeRect = CanvasRenderingContext2D.prototype.strokeRect
      CanvasRenderingContext2D.prototype.strokeRect = function (x: number, y: number, w: number, h: number) {
        outlines.push({ x, y })
        strokeRect.call(this, x, y, w, h)
      }
    })
    await chart(page)
    await page.evaluate(async () => {
      window.chart.createIndicator('volume')
      await window.chart.ready()
      await window.drawn(4)
    })
    const plotRight = await page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame().plotWidth)
    const outlined = async (): Promise<number> => {
      await page.evaluate(() => (Reflect.get(window, 'axisOutlines') as unknown[]).splice(0))
      await page.evaluate(() => (window.chart as unknown as { surface: { invalidate(): void } }).surface.invalidate())
      await page.waitForTimeout(300)
      const outlines = await page.evaluate(() => Reflect.get(window, 'axisOutlines') as Array<{ x: number; y: number }>)
      return new Set(outlines.filter((outline) => outline.x > plotRight - 2).map((outline) => Math.round(outline.y))).size
    }
    expect(await outlined()).toBe(0)
    const box = await canvasBox(page)
    await page.mouse.move(box.x + box.width * 0.3, box.y + 200)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + 200, { steps: 8 })
    await page.mouse.up()
    // The price's outline and the volume's.
    await expect.poll(outlined).toBeGreaterThanOrEqual(2)
  })

  for (const height of [340, 300, 280, 260, 240]) {
    test(`a short price chart over MACD and RSI panes writes its prices (${height} px)`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height })
      const start = Date.UTC(2026, 0, 1)
      const step = 15 * 60_000
      const at = (i: number): number => 97_000 + 6_000 * Math.sin((i - 499) / 9)
      const bars = Array.from({ length: 500 }, (_, i) => {
        const open = at(i - 1)
        const close = at(i)
        return { timestamp: start + i * step, open, high: Math.max(open, close) + 20, low: Math.min(open, close) - 20, close, volume: 12 }
      })
      await chart(page, { bars })
      await page.evaluate(async () => {
        window.chart.createIndicator('MACD')
        window.chart.createIndicator('RSI')
        await window.chart.ready()
        await window.drawn(4)
      })
      const count = (scaleOnly: boolean) => page.evaluate(async (scaleOnly) => {
        const w = window as unknown as { __texts: Array<{ text: string; y: number; canvas: HTMLCanvasElement }>; chart: { surface: { invalidate(): void }; indicators: { getMainTop(): number; getMainBottom(): number }; candles: { axisTagBand(): { top: number; bottom: number } | null } } }
        const canvas = document.querySelector('#chart canvas:not(.candl-overlay)')
        w.__texts.length = 0
        w.chart.surface.invalidate()
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const top = w.chart.indicators.getMainTop()
        const bottom = w.chart.indicators.getMainBottom()
        const tag = scaleOnly ? w.chart.candles.axisTagBand() : null
        const onTag = (y: number): boolean => tag !== null && y >= tag.top && y <= tag.bottom
        return new Set(w.__texts.filter((entry) => entry.canvas === canvas && /^\d{1,3}(,\d{3})*\.00$/.test(entry.text) && entry.y > top && entry.y < bottom && !onTag(entry.y)).map((entry) => entry.text)).size
      }, scaleOnly)
      await expect.poll(() => count(false)).toBeGreaterThanOrEqual(2)
    })
  }

  test('a short price chart with its live price over its only round price still writes a price', async ({ page }) => {
    for (const height of [340, 300, 260]) {
      await page.setViewportSize({ width: 800, height })
      const start = Date.UTC(2026, 0, 1)
      const step = 15 * 60_000
      const at = (i: number): number => 100_000 + 700 * Math.sin((i - 499) / 9)
      const bars = Array.from({ length: 500 }, (_, i) => {
        const open = at(i - 1)
        const close = at(i)
        return { timestamp: start + i * step, open, high: Math.max(open, close) + 20, low: Math.min(open, close) - 20, close, volume: 12 }
      })
      await chart(page, { bars })
      await page.evaluate(async () => {
        window.chart.createIndicator('MACD')
        window.chart.createIndicator('RSI')
        await window.chart.ready()
        await window.drawn(4)
      })
      const count = () => page.evaluate(async () => {
        const w = window as unknown as { __texts: Array<{ text: string; y: number; canvas: HTMLCanvasElement }>; chart: { surface: { invalidate(): void }; indicators: { getMainTop(): number; getMainBottom(): number }; candles: { axisTagBand(): { top: number; bottom: number } | null } } }
        const canvas = document.querySelector('#chart canvas:not(.candl-overlay)')
        w.__texts.length = 0
        w.chart.surface.invalidate()
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const top = w.chart.indicators.getMainTop()
        const bottom = w.chart.indicators.getMainBottom()
        const tag = w.chart.candles.axisTagBand()
        const onTag = (y: number): boolean => tag !== null && y >= tag.top && y <= tag.bottom
        return new Set(w.__texts.filter((entry) => entry.canvas === canvas && /^\d{1,3}(,\d{3})*\.00$/.test(entry.text) && entry.y > top && entry.y < bottom && !onTag(entry.y)).map((entry) => entry.text)).size
      })
      await expect.poll(count, { message: `${height} px` }).toBeGreaterThanOrEqual(1)
    }
  })

  for (const name of ['AO', 'Coppock', 'EOM']) {
    test(`${name}: zero on its pane scale has no minus sign`, async ({ page }) => {
      await chart(page)
      await page.evaluate(async (name) => {
        window.chart.createIndicator(name)
        await window.chart.ready()
        await window.drawn(6)
      }, name)
      const labels = () => page.evaluate(() => [...new Set((window as unknown as { __texts: Array<{ text: string }> }).__texts.map((entry) => entry.text))])
      await expect.poll(async () => (await labels()).some((text) => /^0(\.0+)?$/.test(text)), { timeout: 10_000 }).toBe(true)
      expect((await labels()).filter((text) => /^[-−]0([.,]0*)?$/.test(text))).toEqual([])
    })
  }
})
