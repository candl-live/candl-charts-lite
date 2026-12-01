import { expect, test } from '@playwright/test'
import { openHarness, probe } from './support'

test.describe('dispose', () => {
  test('leaves nothing behind: elements, listeners, timers (the clock\'s too), frames, workers, observers', async ({ page }) => {
    const watch = await openHarness(page)
    await page.waitForTimeout(300)
    const before = await probe(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { count: 2000, options: { drawings: { toolbar: true }, topBar: true, bottomBar: true, rightBar: { open: 'layers' } } })
      window.chart.createIndicator('RSI')
      window.chart.createIndicator('MA')
      window.chart.openIndicatorMenu()
      await window.chart.ready()
    })
    await page.mouse.move(600, 300)
    await page.mouse.move(620, 310)
    await page.waitForTimeout(600)
    const during = await probe(page)
    expect(during.workers).toBeGreaterThan(0)
    await page.evaluate(async () => {
      window.lib.dispose('chart')
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })
    const after = await probe(page)
    expect(await page.evaluate(() => document.getElementById('chart')!.children.length)).toBe(0)
    // Listeners still on the page or its live elements (a worker's own go with it, checked below).
    const left = Object.entries(after.listeners).filter(([key, count]) => !key.startsWith(':') && count > (before.listeners[key] ?? 0))
    expect(left).toEqual([])
    expect(after.intervals).toBeLessThanOrEqual(before.intervals)
    expect(after.timeouts).toBeLessThanOrEqual(before.timeouts)
    expect(after.rafPending).toBeLessThanOrEqual(before.rafPending)
    expect(after.workers).toBe(0)
    expect(after.observers).toBeLessThanOrEqual(before.observers)
    expect(watch.errors).toEqual([])
  })

  test('a workspace\'s dispose leaves nothing behind: elements, listeners, timers, frames, workers, observers, the container as it was', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.waitForTimeout(300)
    const before = await probe(page)
    const style = await page.evaluate(() => document.getElementById('ws')!.getAttribute('style'))
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true, drawings: { toolbar: true }, bottomBar: true, rightBar: { open: 'layers' }, desktops: { storage: false } })
      ws.setLayout('4')
      ws.setSync({ crosshair: true, time: true })
      ws.charts()[1].createIndicator('RSI')
      await Promise.all(ws.charts().map((chart: any) => chart.ready()))
    })
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="layout"]')
    await page.keyboard.press('Escape')
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="desktops"]')
    await page.keyboard.press('Escape')
    await page.mouse.move(300, 300)
    await page.mouse.move(320, 310)
    await page.waitForTimeout(600)
    const during = await probe(page)
    expect(during.workers).toBeGreaterThan(0)
    await page.evaluate(async () => {
      window.ws.dispose()
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })
    const after = await probe(page)
    expect(await page.evaluate(() => document.getElementById('ws')!.children.length)).toBe(0)
    expect(await page.evaluate(() => document.getElementById('ws')!.className)).toBe('')
    expect(await page.evaluate(() => document.getElementById('ws')!.getAttribute('style') ?? '')).toBe(style ?? '')
    const left = Object.entries(after.listeners).filter(([key, count]) => !key.startsWith(':') && count > (before.listeners[key] ?? 0))
    expect(left).toEqual([])
    expect(after.intervals).toBeLessThanOrEqual(before.intervals)
    expect(after.timeouts).toBeLessThanOrEqual(before.timeouts)
    expect(after.rafPending).toBeLessThanOrEqual(before.rafPending)
    expect(after.workers).toBe(0)
    expect(after.observers).toBeLessThanOrEqual(before.observers)
    expect(await page.evaluate(() => window.ws.isDisposed())).toBe(true)
    expect(await page.evaluate(() => {
      try {
        window.ws.setLayout('2h')
        return 'ran'
      } catch (error) {
        return (error as Error).message
      }
    })).toBe('This workspace was disposed; call initWorkspace() for a new one.')
    expect(watch.errors).toEqual([])
  })

  test('afterwards, live bars are ignored, nothing draws or calls back, and the feed was unsubscribed', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: {} } })
      await chart.ready()
      window.lib.dispose('chart')
      const events = { ...window.events }
      const probe = () => (window as unknown as { __probe: { snapshot(): { rafRan: number } } }).__probe.snapshot()
      const framesBefore = probe().rafRan
      const last = window.loaded[window.loaded.length - 1]
      for (let i = 0; i < 20; i++) window.push({ ...last, close: last.close + i })
      const calls: Record<string, string> = {}
      for (const [name, call] of Object.entries({ setDrawingTool: () => chart.setDrawingTool('trend-line'), createIndicator: () => chart.createIndicator('VOL') })) {
        try {
          call()
          calls[name] = 'ran'
        } catch (error) {
          calls[name] = (error as Error).message
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
      return { frames: probe().rafRan - framesBefore, events, eventsAfter: { ...window.events }, calls }
    })
    expect(result.frames).toBeLessThanOrEqual(1)
    expect(result.eventsAfter).toEqual(result.events)
    expect(result.eventsAfter.unsubscribed).toBe(1)
    // Calls on a disposed chart say so.
    expect(result.calls).toEqual({ setDrawingTool: 'This chart was disposed; call init() for a new one.', createIndicator: 'This chart was disposed; call init() for a new one.' })
  })

  test('two charts share the indicator workers: they stop with the last one, and the next chart starts its own', async ({ page }) => {
    const watch = await openHarness(page, '?two')
    const counts = await page.evaluate(async () => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      const workers = () => (window as unknown as { __probe: { snapshot(): { workers: number } } }).__probe.snapshot().workers
      for (const id of ['a', 'b']) {
        const chart = window.makeChart(id)
        chart.createIndicator('RSI')
        chart.createIndicator('MA')
        await chart.ready()
      }
      await wait(1000)
      const both = workers()
      window.lib.dispose('a')
      await wait(300)
      const one = workers()
      window.lib.dispose('b')
      await wait(300)
      const none = workers()
      const next = window.makeChart('a')
      next.createIndicator('RSI')
      await next.ready()
      await wait(1000)
      const rows = (next as unknown as { indicators: { legendRows(): Array<{ values: string }> } }).indicators.legendRows()
      return { both, one, none, again: workers(), values: rows.map((row) => row.values).join(' ') }
    })
    expect(counts.both).toBeGreaterThan(0)
    expect(counts.one).toBe(counts.both)
    expect(counts.none).toBe(0)
    expect(counts.again).toBeGreaterThan(0)
    expect(counts.values).toMatch(/\d/)
    expect(watch.errors).toEqual([])
  })
})
