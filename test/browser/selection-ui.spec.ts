import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness, type Watch } from './support'

// The bar over a selection and the drawing settings window: what they show, and that their
// changes go through the chart's own methods (getDrawingStyle reads them back).

/** A chart with the drawing tools and a trend line placed with two clicks (it is selected after). */
async function chartWithLine(page: Page, options: Record<string, unknown> = {}): Promise<{ watch: Watch; id: string }> {
  const watch = await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options: { drawings: { toolbar: true }, ...options } })
    await window.chart.ready()
    await window.settled()
    window.chart.setDrawingTool('trend-line')
  }, options)
  await frames(page)
  await page.mouse.click(400, 380)
  await frames(page)
  await page.mouse.click(700, 260)
  await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(1)
  const id = await page.evaluate(() => window.chart.getDrawings()[0].id as string)
  return { watch, id }
}

const style = (page: Page, id: string) => page.evaluate((id) => window.chart.getDrawingStyle(id), id)

test.describe('the bar over a selection', () => {
  test('shows over a selected drawing, candl.live\'s buttons in its order, and goes when it is let go', async ({ page }) => {
    const { watch, id } = await chartWithLine(page)
    const bar = page.getByRole('toolbar', { name: 'Trend Line' })
    await expect(bar).toBeVisible()
    const actions = await bar.locator('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-action')))
    expect(actions.slice(0, 2)).toEqual(['move', 'line'])
    expect(actions).toEqual(expect.arrayContaining(['width', 'style', 'settings', 'lock', 'delete', 'more']))
    expect(actions.slice(-4)).toEqual(['settings', 'lock', 'delete', 'more'])
    // Its look: 40 px high, 28 px buttons, on the bars' ground.
    const box = await bar.boundingBox()
    expect(box!.height).toBe(40)
    expect(await bar.locator('[data-action="width"]').evaluate((button) => button.getBoundingClientRect().height)).toBe(28)
    // More opens the drawing's own menu; its items act.
    await bar.locator('[data-action="more"]').click()
    await expect(page.getByRole('menu', { name: 'Drawing' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Lock' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings()[0].locked)).toBe(true)
    // A press in empty chart lets the drawing go, and the bar goes.
    await page.mouse.click(300, 600)
    await expect(bar).toBeHidden()
    expect(watch.chunks()).toContain('selection-bar-feature')
    expect(await style(page, id)).toBeTruthy()
  })

  test('its width, style and colour change the drawing, through setDrawingStyle; lock and delete do theirs', async ({ page }) => {
    const { id } = await chartWithLine(page)
    const bar = page.getByRole('toolbar', { name: 'Trend Line' })
    const lineOf = async () => (await style(page, id))!.line as { color: string; width: number; style: string }
    const before = await lineOf()
    await bar.locator('[data-action="width"]').click()
    await expect.poll(async () => (await lineOf()).width).toBe(before.width + 1)
    await expect(bar.locator('[data-action="width"]')).toHaveText(`${before.width + 1} px`)
    await bar.locator('[data-action="style"]').click()
    await expect.poll(async () => (await lineOf()).style).toBe('dashed')
    // The colour: the drawings' palette under the button; a pick applies at once.
    await bar.locator('[data-action="line"]').click()
    const palette = page.getByRole('dialog', { name: 'Line colour' })
    await expect(palette).toBeVisible()
    await palette.locator('[data-colour="hsl(0 100% 65%)"]').click()
    await expect.poll(async () => (await lineOf()).color).toBe('hsl(0 100% 65%)')
    await palette.getByRole('button', { name: 'Done' }).click()
    await expect(palette).toBeHidden()
    // Lock: pressed, and the drawing locked.
    await bar.locator('[data-action="lock"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings()[0].locked)).toBe(true)
    await expect(bar.locator('[data-action="lock"]')).toHaveAttribute('aria-pressed', 'true')
    // The keyboard: the arrows move along the bar.
    await bar.locator('[data-action="move"]').focus()
    await page.keyboard.press('ArrowRight')
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.action)).toBe('line')
    await bar.locator('[data-action="delete"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(0)
    await expect(bar).toBeHidden()
  })

  test('is dragged by its grip, stays inside the chart clear of the sidebar, and a press on it doesn\'t reach the chart', async ({ page }) => {
    await chartWithLine(page)
    const bar = page.getByRole('toolbar', { name: 'Trend Line' })
    const grip = bar.locator('[data-action="move"]')
    const from = await grip.boundingBox()
    const range = await page.evaluate(() => window.chart.getVisibleRange())
    await page.mouse.move(from!.x + 10, from!.y + 10)
    await page.mouse.down()
    await page.mouse.move(from!.x - 600, from!.y + 200, { steps: 6 })
    await page.mouse.up()
    const after = await bar.boundingBox()
    const chartBox = await page.locator('.candl-chart').boundingBox()
    expect(after!.x).toBe(chartBox!.x + 56)
    expect(after!.y).toBeGreaterThan(from!.y + 150)
    expect(await page.evaluate(() => window.chart.getVisibleRange())).toEqual(range)
  })

  test('shows over a selected indicator: settings, hide and remove', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      window.chart.createIndicator('MA', { params: { period: 3 } })
      await window.chart.ready()
      await window.settled()
    })
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#chart [data-row-button]').length), { timeout: 10_000 }).toBeGreaterThan(0)
    // Find its line down one column: the pointer turns into a hand over it.
    const hit = await page.evaluate(async () => {
      const canvas = document.querySelector('#chart .candl-chart canvas') as HTMLCanvasElement
      const box = canvas.getBoundingClientRect()
      const x = box.left + box.width * 0.6
      for (let y = box.top + 40; y < box.bottom - 60; y += 1) {
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse' }))
        await new Promise((done) => requestAnimationFrame(done))
        if (getComputedStyle(canvas).cursor === 'pointer') return { x, y }
      }
      return null
    })
    expect(hit).not.toBeNull()
    await page.mouse.click(hit!.x, hit!.y)
    const bar = page.getByRole('toolbar', { name: 'Selection' })
    await expect(bar).toBeVisible()
    expect(await bar.locator('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-action')))).toEqual(['move', 'settings', 'visibility', 'remove', 'more'])
    // More opens the indicator's own menu; Settings… in it opens its settings.
    await bar.locator('[data-action="more"]').click()
    await expect(page.getByRole('menu', { name: 'Indicator' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Settings…' }).click()
    await expect(page.getByRole('dialog', { name: 'Simple Moving Average' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Simple Moving Average' })).toBeHidden()
    await bar.locator('[data-action="visibility"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators()[0].visible)).toBe(false)
    await bar.locator('[data-action="remove"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators().length)).toBe(0)
    await expect(bar).toBeHidden()
  })

  test('selectionBar: false keeps it off, and its chunk unfetched', async ({ page }) => {
    const { watch } = await chartWithLine(page, { selectionBar: false })
    await frames(page, 4)
    await expect(page.locator('.candl-selbar')).toHaveCount(0)
    expect(watch.chunks()).not.toContain('selection-bar-feature')
  })
})

test.describe('the drawing settings window', () => {
  test('opens from the bar\'s settings where the bar was, with its tabs; a change shows at once and Cancel puts it back', async ({ page }) => {
    const { id } = await chartWithLine(page)
    const bar = page.getByRole('toolbar', { name: 'Trend Line' })
    const barBox = await bar.boundingBox()
    await bar.locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    await expect(dialog).toBeVisible()
    await expect(bar).toBeHidden()
    const box = await dialog.boundingBox()
    expect(Math.abs(box!.x - barBox!.x)).toBeLessThanOrEqual(1)
    expect(box!.width).toBe(460)
    await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Text', 'Coordinates', 'Visibility'])
    await expect(dialog.getByRole('tab', { name: 'Style' })).toBeFocused()
    const before = await style(page, id)
    // The line's width, from its list.
    await dialog.getByLabel('Line width').selectOption('3')
    await expect.poll(async () => ((await style(page, id))!.line as { width: number }).width).toBe(3)
    // A switch of the tool's own.
    await dialog.getByRole('checkbox', { name: 'Middle point' }).check()
    await expect.poll(async () => (await style(page, id))!['middle-point']).toBe(true)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(await style(page, id)).toEqual(before)
    await expect(bar).toBeVisible()
  })

  test('Ok keeps the changes as one step undo takes back; Coordinates and Visibility change the drawing too', async ({ page }) => {
    const { id } = await chartWithLine(page)
    await page.getByRole('toolbar', { name: 'Trend Line' }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    const before = await style(page, id)
    await dialog.getByLabel('Line style').selectOption('dotted')
    await dialog.getByRole('tab', { name: 'Coordinates' }).click()
    const price = dialog.getByLabel('Point 1 price')
    await price.fill('123.45')
    await expect.poll(async () => ((await style(page, id))!.points as Array<{ price: number }>)[0].price).toBe(123.45)
    await price.fill('-5')
    await expect(dialog.getByRole('alert')).toHaveText('The price has to be a number above 0.')
    await dialog.getByRole('tab', { name: 'Visibility' }).click()
    await dialog.getByRole('checkbox', { name: 'Hours' }).uncheck()
    await expect.poll(async () => ((await style(page, id))!.visibility as { hours: { on: boolean } }).hours.on).toBe(false)
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(dialog).toBeHidden()
    expect(((await style(page, id))!.line as { style: string }).style).toBe('dotted')
    await page.evaluate(() => window.chart.undoDrawing())
    expect(await style(page, id)).toEqual(before)
  })

  test('setDrawingStyle refuses a setting the tool doesn\'t have, and points it can\'t take', async ({ page }) => {
    const { id } = await chartWithLine(page)
    const result = await page.evaluate((id) => ({
      unknown: window.chart.setDrawingStyle(id, { nothing: 1 }),
      points: window.chart.setDrawingStyle(id, { points: [{ price: 'high' }] }),
      ok: window.chart.setDrawingStyle(id, { line: { ...window.chart.getDrawingStyle(id).line, width: 2 } }),
    }), id)
    expect(result).toEqual({ unknown: false, points: false, ok: true })
  })
})
