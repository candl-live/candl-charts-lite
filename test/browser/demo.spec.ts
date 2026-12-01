import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { frames, pickTimeFrame, steady, timeFrames } from './support'

/** The time frame menu's custom row: a number, a unit, then Add. */
async function addCustomPeriod(page: Page, count: string, unit: string): Promise<void> {
  await timeFrames(page)
  await page.getByRole('spinbutton', { name: 'How many' }).fill(count)
  await page.getByRole('combobox', { name: 'Unit' }).selectOption(unit)
  await page.locator('.candl-pop-custom').getByRole('button', { name: 'Add' }).click()
}

// The demo page, as someone opening it sees it: a workspace of two charts side by side on a first visit, the first
// with the demo's indicators; window.chart is the active chart (the left one).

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
    // On the left chart (the active one).
    await page.mouse.click(200, 250)
    await page.mouse.click(450, 180)
    await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
    await page.mouse.click(400, 300)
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

  test('opens as a workspace: two charts, the layout button and the desktops menu in the top bar', async ({ page }) => {
    const bar = page.getByRole('toolbar', { name: 'Chart tools' }).filter({ visible: true })
    await expect(bar.locator('button[data-item="layout"]')).toHaveAttribute('aria-label', 'Chart layout: Two side by side')
    await expect(bar.locator('button[data-item="desktops"]')).toHaveText('Default')
    await expect(page.locator('.candl-ws-cell')).toHaveCount(2)
    await bar.locator('button[data-item="layout"]').click()
    await page.getByRole('menu', { name: 'Chart layout' }).getByRole('menuitemradio', { name: 'Two by two' }).click()
    await expect(page.locator('.candl-ws-cell')).toHaveCount(4)
  })

  test('the price axis buttons A and L show at its foot all the time, A lit while the scale is automatic', async ({ page }) => {
    const shown = await page.evaluate(() => {
      const surface = (window.chart as unknown as { surface: { scaleControlRects(): Array<{ id: string }>; scaleButtonsShown(): boolean; isPriceAuto(): boolean } }).surface
      return { ids: surface.scaleControlRects().map((rect) => rect.id), shown: surface.scaleButtonsShown(), auto: surface.isPriceAuto() }
    })
    expect(shown).toEqual({ ids: ['auto', 'log'], shown: true, auto: true })
  })

  test('its top bar shows the market and offers 1D, 1W and 1M, each answered by the loader; the indicator menu opens from it', async ({ page }) => {
    const bar = page.getByRole('toolbar', { name: 'Chart tools' }).filter({ visible: true })
    await expect(bar.locator('[data-item="symbol"] strong')).toHaveText('TestSymbol')
    await expect(bar.locator('[data-item="symbol"] img')).toHaveAttribute('src', /^data:image\/svg\+xml,/)
    expect(await timeFrames(page)).toEqual(['1 day', '1 week', '1 month'])
    // The row for a time frame of your own, in the units daily bars can make.
    await expect(page.locator('.candl-pop-custom')).toBeVisible()
    expect(await page.locator('.candl-pop-custom select option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(['day', 'week', 'month'])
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

  test('the custom row adds 2 days, 3 weeks and 2 months, each made from the daily bars; 7 days opens 1 week', async ({ page }) => {
    const daily = await page.evaluate(() => window.chart.getDataList().length)
    const DAY = 86_400_000
    for (const [count, unit, name] of [['2', 'day', '2 days'], ['3', 'week', '3 weeks'], ['2', 'month', '2 months']] as const) {
      await addCustomPeriod(page, count, unit)
      await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: Number(count), type: unit })
      await expect(page.locator('.candl-pop-periods')).toBeHidden()
      expect(await timeFrames(page)).toContain(name)
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => window.chart.getDataList().length)).toBeLessThan(daily)
      const times = await page.evaluate(() => window.chart.getDataList().map((entry: { timestamp: number }) => entry.timestamp))
      const steps = times.slice(1).map((time, at) => time - times[at])
      if (unit === 'day') {
        // 978 days in 2-day bars (the first and last may hold one), each 2 days after the last, at 16:00 UTC as the days.
        expect(times.length).toBeGreaterThanOrEqual(489)
        expect(times.length).toBeLessThanOrEqual(490)
        expect(new Set(steps)).toEqual(new Set([2 * DAY]))
        expect(times.every((time) => time % DAY === 16 * 3_600_000)).toBe(true)
      } else if (unit === 'week') {
        // Three Mondays apart, at midnight UTC.
        expect(times.length).toBeGreaterThan(40)
        expect(times.length).toBeLessThan(50)
        expect(new Set(steps)).toEqual(new Set([21 * DAY]))
        expect(times.every((time) => new Date(time).getUTCDay() === 1 && time % DAY === 0)).toBe(true)
      } else {
        // The 1st of every other month (January, March, …), at midnight UTC.
        expect(times.length).toBeGreaterThan(14)
        expect(times.length).toBeLessThan(19)
        expect(times.every((time, at) => new Date(time).getUTCDate() === 1 && new Date(time).getUTCMonth() % 2 === 0
          && (at === 0 || (new Date(time).getUTCFullYear() * 12 + new Date(time).getUTCMonth()) - (new Date(times[at - 1]).getUTCFullYear() * 12 + new Date(times[at - 1]).getUTCMonth()) === 2))).toBe(true)
      }
    }
    // As long as a period it lists: that one, not a new entry.
    await addCustomPeriod(page, '7', 'day')
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 1, type: 'week' })
    expect(await timeFrames(page)).toEqual(['1 day', '2 days', '1 week', '3 weeks', '1 month', '2 months'])
  })

  test('the custom row marks what is not a period, and works from the keys on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await timeFrames(page)
    const input = page.getByRole('spinbutton', { name: 'How many' })
    await expect(page.locator('.candl-pop-periods')).toHaveClass(/is-sheet/)
    for (const typed of ['0', '1000', '1.5', '']) {
      await input.fill(typed)
      await input.press('Enter')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(page.locator('.candl-pop-periods')).toBeVisible()
    }
    expect(await page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 1, type: 'day' })
    // The whole row is on the screen, and Enter in the unit adds the period too.
    const box = await page.locator('.candl-pop-custom').boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true)
    await input.fill('4')
    await page.getByRole('combobox', { name: 'Unit' }).selectOption('day')
    await page.getByRole('combobox', { name: 'Unit' }).press('Enter')
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 4, type: 'day' })
    await expect(page.locator('.candl-pop-periods')).toBeHidden()
  })

})

test.describe('the demo with ?live', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/demo/index.html?live')
    await page.waitForFunction(() => (window as unknown as { demoReady?: boolean }).demoReady === true)
    await page.waitForFunction(() => window.chart.getDataList().length > 0)
  })

  test('offers 1m, 5m, 15m, 1h and 4h, each made from its minute bars', async ({ page }) => {
    expect(await timeFrames(page)).toEqual(['1 minute', '5 minutes', '15 minutes', '1 hour', '4 hours'])
    await page.keyboard.press('Escape')
    for (const [label, ms] of [['5 minutes', 300_000], ['15 minutes', 900_000], ['1 hour', 3_600_000], ['4 hours', 14_400_000]] as const) {
      await pickTimeFrame(page, label)
      await expect.poll(() => page.evaluate((ms) => {
        const bars = window.chart.getDataList()
        return bars.length > 100 && bars.every((entry: { timestamp: number }) => entry.timestamp % ms === 0)
      }, ms)).toBe(true)
    }
  })

  test('the custom row adds 45 minutes: 45-minute bars that page back and tick', async ({ page }) => {
    await timeFrames(page)
    expect(await page.locator('.candl-pop-custom select option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(['minute', 'hour', 'day'])
    // What is typed stays while the market ticks under the open menu.
    const input = page.getByRole('spinbutton', { name: 'How many' })
    await input.pressSequentially('4')
    await page.waitForTimeout(2200)
    await input.pressSequentially('5')
    await expect(input).toHaveValue('45')
    await page.locator('.candl-pop-custom').getByRole('button', { name: 'Add' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 45, type: 'minute' })
    const STEP = 45 * 60_000
    const check = () => page.evaluate((step) => {
      const times = window.chart.getDataList().map((entry: { timestamp: number }) => entry.timestamp)
      return { count: times.length, aligned: times.every((time: number) => time % step === 0), steps: times.every((time: number, at: number) => at === 0 || time - times[at - 1] === step) }
    }, STEP)
    await expect.poll(check).toEqual({ count: 500, aligned: true, steps: true })
    // Scrolled back to the start: older 45-minute bars come in, still in step.
    await expect.poll(async () => {
      await page.evaluate(() => window.chart.scrollToTime(window.chart.getDataList()[20].timestamp))
      return (await check()).count
    }, { timeout: 15_000 }).toBeGreaterThan(500)
    expect(await check()).toMatchObject({ aligned: true, steps: true })
    // The live bar is the 45 minutes now, and moves.
    const last = () => page.evaluate(() => window.chart.getDataList().at(-1))
    const before = await last()
    expect(before.timestamp).toBe(Math.floor(Date.now() / STEP) * STEP)
    await expect.poll(async () => (await last()).close !== before.close || (await last()).volume !== before.volume, { timeout: 10_000 }).toBe(true)
  })

  test('the custom row adds 2 hours and 1 day, from the same minute bars', async ({ page }) => {
    for (const [count, unit, step] of [['2', 'hour', 7_200_000], ['1', 'day', 86_400_000]] as const) {
      await addCustomPeriod(page, count, unit)
      await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: Number(count), type: unit })
      await expect.poll(() => page.evaluate((step) => {
        const times = window.chart.getDataList().map((entry: { timestamp: number }) => entry.timestamp)
        return times.length > 50 && times.every((time: number, at: number) => time % step === 0 && (at === 0 || time - times[at - 1] === step))
      }, step)).toBe(true)
    }
  })
})
