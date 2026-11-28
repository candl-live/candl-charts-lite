import { expect, test } from '@playwright/test'
import { frames, pickTimeFrame, steady, timeFrames } from './support'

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

  test('the price axis buttons A and L show at its foot all the time, A lit while the scale is automatic', async ({ page }) => {
    const shown = await page.evaluate(() => {
      const surface = (window.chart as unknown as { surface: { scaleControlRects(): Array<{ id: string }>; scaleButtonsShown(): boolean; isPriceAuto(): boolean } }).surface
      return { ids: surface.scaleControlRects().map((rect) => rect.id), shown: surface.scaleButtonsShown(), auto: surface.isPriceAuto() }
    })
    expect(shown).toEqual({ ids: ['auto', 'log'], shown: true, auto: true })
  })

  test('its top bar shows the market and offers 1D, 1W and 1M, each answered by the loader; the indicator menu opens from it', async ({ page }) => {
    const bar = page.getByRole('toolbar', { name: 'Chart tools' })
    await expect(bar.locator('[data-item="symbol"] strong')).toHaveText('TestSymbol')
    await expect(bar.locator('[data-item="symbol"] img')).toHaveAttribute('src', /^data:image\/svg\+xml,/)
    expect(await timeFrames(page)).toEqual(['1 day', '1 week', '1 month'])
    // No row for a time frame of your own: the loader answers only these.
    await expect(page.locator('.candl-pop-custom')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const daily = await page.evaluate(() => window.chart.getDataList().length)
    for (const [label, type] of [['1 week', 'week'], ['1 month', 'month']] as const) {
      await pickTimeFrame(page, label)
      await expect.poll(() => page.evaluate(() => window.chart.getPeriod()?.type)).toBe(type)
      await expect.poll(() => page.evaluate(() => window.chart.getDataList().length)).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.chart.getDataList().length)).toBeLessThan(daily)
    }
    await bar.getByRole('button', { name: 'Indicators' }).click()
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeVisible()
    // The script editor is on: the Custom tab writes and keeps scripts.
    await page.getByRole('tab', { name: 'Custom' }).click()
    await expect(page.getByRole('textbox', { name: /Script code$/ })).toBeVisible()
    await expect(page.locator('.candl-se-row', { hasText: 'On this page' })).toContainText('MID')
    await expect(page.getByRole('link', { name: 'CandL' })).toBeVisible()
  })
})

test.describe('the demo with ?live', () => {
  test('offers 1m, 5m, 15m and 1h, each made from its minute bars', async ({ page }) => {
    await page.goto('/demo/index.html?live')
    await page.waitForFunction(() => (window as unknown as { demoReady?: boolean }).demoReady === true)
    await page.waitForFunction(() => window.chart.getDataList().length > 0)
    expect(await timeFrames(page)).toEqual(['1 minute', '5 minutes', '15 minutes', '1 hour'])
    await page.keyboard.press('Escape')
    for (const [label, ms] of [['5 minutes', 300_000], ['15 minutes', 900_000], ['1 hour', 3_600_000]] as const) {
      await pickTimeFrame(page, label)
      await expect.poll(() => page.evaluate((ms) => {
        const bars = window.chart.getDataList()
        return bars.length > 100 && bars.every((entry: { timestamp: number }) => entry.timestamp % ms === 0)
      }, ms)).toBe(true)
    }
  })
})
