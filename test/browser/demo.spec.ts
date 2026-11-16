import { expect, test } from '@playwright/test'
import { frames, steady } from './support'

// The demo page, as someone opening it sees it.

test.describe('the demo', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/demo/index.html')
    await page.waitForFunction(() => (window as unknown as { demoReady?: boolean }).demoReady === true)
    // Its indicators and drawing tools loaded, its bars on the chart and drawn.
    await page.evaluate(() => window.chart.ready())
    await page.waitForFunction(() => window.chart.getDataList().length > 0)
    await frames(page)
  })

  test('shows its indicators and draws, undoes, exports and imports drawings', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    expect(await page.evaluate(() => window.chart.getIndicators().map((indicator: { name: string }) => indicator.name))).toEqual(['VOL', 'MA', 'RSI', 'MID_10'])
    await page.evaluate(() => window.chart.setDrawingTool('trend-line'))
    await page.mouse.click(400, 250)
    await page.mouse.click(700, 180)
    await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
    await page.mouse.click(600, 300)
    const types = () => page.evaluate(() => window.chart.getDrawings().map((drawing: { type: string }) => drawing.type))
    await expect.poll(types).toEqual(['trend-line', 'horizontal-line'])
    await page.evaluate(() => window.chart.undoDrawing())
    expect(await types()).toEqual(['trend-line'])
    await page.evaluate(() => window.chart.redoDrawing())
    expect(await types()).toEqual(['trend-line', 'horizontal-line'])
    const json = await page.evaluate(() => window.chart.exportDrawings())
    await page.evaluate(() => window.chart.clearDrawings())
    expect(await types()).toEqual([])
    expect(await page.evaluate((json) => window.chart.importDrawings(json), json)).toBe(2)
    expect(await types()).toEqual(['trend-line', 'horizontal-line'])
    expect(errors).toEqual([])
  })

  test('the price axis buttons show only while the pointer is on the axis', async ({ page }) => {
    const box = { x: 1110, y: 380, width: 90, height: 100 }
    await page.mouse.move(600, 300)
    const away = await steady(page, box)
    await page.mouse.move(1170, 300)
    await expect.poll(async () => (await page.screenshot({ clip: box })).equals(away)).toBe(false)
    await page.mouse.move(600, 300)
    await expect.poll(async () => (await page.screenshot({ clip: box })).equals(away)).toBe(true)
  })
})
