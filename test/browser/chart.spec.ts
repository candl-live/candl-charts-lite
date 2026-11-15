import { expect, test } from '@playwright/test'
import { openHarness, probe } from './support'

test.describe('a chart', () => {
  test('mounts a canvas in its element and loads 10,000 bars', async ({ page }) => {
    const watch = await openHarness(page)
    const count = await page.evaluate(async () => {
      window.makeChart('chart', { count: 10_000 })
      await new Promise((resolve) => setTimeout(resolve, 300))
      return window.chart.getDataList().length
    })
    expect(await page.locator('#chart canvas').count()).toBeGreaterThan(0)
    expect(count).toBe(10_000)
    expect(watch.errors).toEqual([])
  })

  test('follows its element when it changes size', async ({ page }) => {
    await openHarness(page)
    const [before, after] = await page.evaluate(async () => {
      window.makeChart('chart')
      await new Promise((resolve) => setTimeout(resolve, 200))
      const width = () => document.querySelector('#chart canvas')!.getBoundingClientRect().width
      const before = width()
      document.getElementById('chart')!.style.right = '400px'
      window.chart.resize()
      await new Promise((resolve) => setTimeout(resolve, 150))
      return [before, width()]
    })
    expect(Math.round(before - after)).toBe(400)
  })

  test('takes live bars: one at the newest time replaces it, a later one is added; many in a row draw once', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart')
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const asked = await page.evaluate(() => {
      const before = (window as unknown as { __probe: { snapshot(): { rafRequested: number } } }).__probe.snapshot().rafRequested
      const list = window.chart.getDataList()
      const last = list[list.length - 1]
      for (let i = 0; i < 50; i++) window.push({ ...last, close: last.close + i * 0.01 })
      return (window as unknown as { __probe: { snapshot(): { rafRequested: number } } }).__probe.snapshot().rafRequested - before
    })
    expect(asked).toBeLessThanOrEqual(3)
    const bars = await page.evaluate(() => {
      const list = window.chart.getDataList()
      const last = list[list.length - 1]
      window.push({ ...last, close: 123.45, high: Math.max(last.high, 123.45) })
      window.push({ ...last, timestamp: last.timestamp + 60_000, open: 123.45, high: 124, low: 123, close: 123.9 })
      const now = window.chart.getDataList()
      return { count: now.length, replaced: now[now.length - 2].close, added: now[now.length - 1].close }
    })
    expect(bars).toEqual({ count: 501, replaced: 123.45, added: 123.9 })
  })

  test('shows the crosshair with a price label on the axis and a time label', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart')
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const axis = { x: 1130, y: 0, width: 70, height: 640 }
    const time = { x: 300, y: 640, width: 500, height: 60 }
    await page.mouse.move(5, 5)
    await page.waitForTimeout(150)
    const [axisBefore, timeBefore] = [await page.screenshot({ clip: axis }), await page.screenshot({ clip: time })]
    await page.mouse.move(600, 300)
    await page.waitForTimeout(150)
    expect((await page.screenshot({ clip: axis })).equals(axisBefore)).toBe(false)
    expect((await page.screenshot({ clip: time })).equals(timeBefore)).toBe(false)
  })

  test('drops bars that are not bars, from the loader and live, without throwing', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const good = window.makeBars(200)
      const bars = [...good.slice(0, 50), { ...good[50], open: NaN }, { timestamp: 1, open: 1 }, null, { ...good[51], timestamp: 'x' }, { ...good[52], close: Infinity }, ...good.slice(53)]
      window.makeChart('chart', { bars })
      await new Promise((resolve) => setTimeout(resolve, 300))
      const loaded = window.chart.getDataList().length
      for (const junk of [{ timestamp: NaN, open: 1, high: 1, low: 1, close: 1 }, null, { open: 'x' }, undefined]) window.push(junk)
      const after = window.chart.getDataList()
      return { loaded, after: after.length, finite: after.every((bar: Record<string, number>) => [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite)) }
    })
    // 200 bars: 3 replaced by broken copies (dropped) and 2 junk rows added.
    expect(result).toEqual({ loaded: 197, after: 197, finite: true })
    expect(watch.errors).toEqual([])
  })

  test('asks for nothing but the page and the library', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      window.chart.createIndicator('RSI')
      await window.chart.ready()
    })
    const elsewhere = watch.requests.filter((url) => !url.startsWith('http://127.0.0.1:5520/') && !url.startsWith('data:') && !url.startsWith('blob:'))
    // The indicator worker runs from a blob: address the library makes itself.
    const paths = [...new Set(watch.requests.filter((url) => url.startsWith('http')).map((url) => new URL(url).pathname))].filter((path) => !path.startsWith('/dist/') && !path.startsWith('/test/browser/pages/'))
    expect(elsewhere).toEqual([])
    expect(paths).toEqual([])
    expect((await probe(page)).workers).toBeGreaterThan(0)
  })
})
