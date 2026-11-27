import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// The right-click menus: the chart's, the price axis's, a drawing's, an indicator's (on its line and
// its legend row), an indicator pane's; none on the time axis; the contextMenu option.

const items = (page: Page): Promise<string[]> => page.evaluate(() =>
  [...document.querySelectorAll('.candl-cmenu[data-menu-depth="0"] > :is([role^="menuitem"], [role="separator"])')]
    .map((element) => element.getAttribute('role') === 'separator' ? '---' : element.querySelector('.candl-cmenu-label')!.textContent!))

/** Where things are on the chart, in page px: a point on the plot, the price axis, the time axis, an indicator pane. */
async function places(page: Page): Promise<{ plot: [number, number]; price: [number, number]; time: [number, number] }> {
  return page.evaluate(() => {
    const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
    const frame = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number; plotTop: number; plotHeight: number; contentHeight: number } } }).surface.getFrame()
    return {
      plot: [box.left + frame.plotWidth / 2, box.top + frame.plotTop + frame.plotHeight / 2],
      price: [box.left + frame.plotWidth + 20, box.top + frame.plotTop + frame.plotHeight / 2],
      time: [box.left + frame.plotWidth / 2, box.top + frame.contentHeight + 10],
    }
  })
}

async function chartWith(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options: { drawings: {}, ...options } })
    await window.chart.ready()
    await window.settled()
  }, options)
}

test.describe('right-click menus', () => {
  test('the chart: reset, copy price, paste, cursor lock, object tree, remove, settings; Escape closes it', async ({ page }) => {
    await chartWith(page)
    const { plot } = await places(page)
    await page.mouse.click(plot[0], plot[1], { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
    const shown = await items(page)
    expect(shown[0]).toBe('Reset chart view')
    expect(shown[2]).toMatch(/^Copy price [\d,.]+$/)
    expect(shown.slice(3)).toEqual(['Paste', '---', 'Lock vertical cursor line by time', '---', 'Object tree', '---', 'Settings…'])
    // The keyboard: focus is on the menu; Down goes to the first item; Escape closes it.
    await page.keyboard.press('ArrowDown')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('Reset chart view')
    await page.keyboard.press('Escape')
    await expect(page.locator('.candl-cmenu')).toHaveCount(0)
    // Settings… opens the chart settings.
    await page.mouse.click(plot[0], plot[1], { button: 'right' })
    await page.getByRole('menuitem', { name: 'Settings…' }).click()
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toBeVisible()
  })

  test('the price axis: auto, invert, the modes, labels and lines; a mode applies', async ({ page }) => {
    await chartWith(page)
    const { price } = await places(page)
    await page.mouse.click(price[0], price[1], { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Price scale' })).toBeVisible()
    expect(await items(page)).toEqual(['Auto (fits data to screen)', 'Lock price to bar ratio', 'Scale price chart only', 'Invert scale', '---', 'Regular', 'Percent', 'Indexed to 100', 'Logarithmic',
      '---', 'Labels', 'Lines', '---', 'More settings…'])
    await page.getByRole('menuitemradio', { name: 'Logarithmic' }).click()
    expect(await page.evaluate(() => (window.chart as unknown as { surface: { priceMode: string } }).surface.priceMode)).toBe('log')
    // Lines › Price line turns the style off.
    await page.mouse.click(price[0], price[1], { button: 'right' })
    await page.getByRole('menuitem', { name: 'Lines' }).hover()
    await page.getByRole('menuitemcheckbox', { name: 'Price line', exact: true }).click()
    expect(await page.evaluate(() => window.chart.getStyles().candle.priceMark.last.line.show)).toBe(false)
  })

  test('the time axis has none, as on candl.live, and the browser\'s own doesn\'t open', async ({ page }) => {
    await chartWith(page)
    const { time } = await places(page)
    const prevented = page.evaluate(() => new Promise<boolean>((resolve) => document.addEventListener('contextmenu', (event) => resolve(event.defaultPrevented), { once: true })))
    await page.mouse.click(time[0], time[1], { button: 'right' })
    expect(await prevented).toBe(true)
    await frames(page, 4)
    await expect(page.locator('.candl-cmenu')).toHaveCount(0)
  })

  test('a drawing: picked, then its menu; Lock and Delete go through the drawing API', async ({ page }) => {
    await chartWith(page)
    const { plot } = await places(page)
    await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
    await page.mouse.click(plot[0], plot[1])
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(1)
    await frames(page)
    await page.mouse.click(plot[0] - 100, plot[1], { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Drawing' })).toBeVisible()
    expect(await items(page)).toEqual(['Visual order', 'Visibility on intervals', '---', 'Clone', 'Copy', '---', 'Lock', 'Hide', 'Delete', '---', 'Settings…'])
    await page.getByRole('menuitem', { name: 'Lock' }).click()
    expect(await page.evaluate(() => window.chart.getDrawings()[0].locked)).toBe(true)
    await page.mouse.click(plot[0] - 100, plot[1], { button: 'right' })
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    expect(await page.evaluate(() => window.chart.getDrawings().length)).toBe(0)
  })

  test('an indicator, on its legend row and on its line: Move to, Hide, Settings…, Remove; an indicator pane gets the chart\'s menu', async ({ page }) => {
    await chartWith(page)
    await page.evaluate(async () => {
      window.chart.createIndicator('MA')
      window.chart.createIndicator('RSI')
      await window.chart.ready()
      while ((window.chart as unknown as { controls: { rowBoxes: unknown[] } }).controls.rowBoxes.length < 2) await new Promise((done) => requestAnimationFrame(done))
    })
    const rows = await page.evaluate(() => {
      const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
      return (window.chart as unknown as { controls: { rowBoxes: Array<{ id: string; y: number; right: number }> } }).controls.rowBoxes.map((row) => ({ id: row.id, x: box.left + row.right - 10, y: box.top + row.y }))
    })
    const ma = rows[0]
    await page.mouse.click(ma.x, ma.y, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Indicator' })).toBeVisible()
    expect(await items(page)).toEqual(['Move to', '---', 'Hide', 'Settings…', '---', 'Remove'])
    await page.getByRole('menuitem', { name: 'Hide' }).click()
    expect(await page.evaluate((id) => window.chart.getIndicators().find((entry: { id: string }) => entry.id === id)!.visible, ma.id)).toBe(false)
    // On its line: the RSI pane's plot, found by walking up its pane.
    const rsi = rows[1]
    const onLine = await page.evaluate(({ id, y }) => {
      const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
      const layer = (window.chart as unknown as { indicators: { indicatorAt(x: number, y: number): string | null } }).indicators
      for (let x = 200; x < 700; x += 4) for (let dy = 10; dy < 200; dy += 1) if (layer.indicatorAt(x, y - box.top + dy) === id) return { x: box.left + x, y: y + dy }
      return null
    }, rsi)
    expect(onLine).not.toBeNull()
    await page.mouse.click(onLine!.x, onLine!.y, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Indicator' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    expect(await page.evaluate(() => window.chart.getIndicators().map((entry: { name: string }) => entry.name))).toEqual(['MA'])
    // An indicator pane away from its line and its legend row: the chart's menu.
    await page.evaluate(() => window.chart.createIndicator('RSI'))
    await page.evaluate(() => window.settled())
    await page.waitForTimeout(300)
    const pane = await page.evaluate(() => {
      const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
      const chart = window.chart as unknown as { indicators: { indicatorAt(x: number, y: number): string | null; paneRegions(): Array<{ top: number; bottom: number }> } }
      const region = chart.indicators.paneRegions().at(-1)!
      for (let y = region.top + 30; y < region.bottom - 4; y += 2) if (chart.indicators.indicatorAt(300, y) === null) return { x: box.left + 300, y: box.top + y }
      return null
    })
    expect(pane).not.toBeNull()
    await page.mouse.click(pane!.x, pane!.y, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
    expect(await items(page)).toContain('Remove 2 indicators')
  })

  test('contextMenu: false turns them off (the browser\'s own still doesn\'t open on the chart); exclude leaves items out', async ({ page }) => {
    await chartWith(page, { contextMenu: false })
    let { plot } = await places(page)
    await page.mouse.click(plot[0], plot[1], { button: 'right' })
    await frames(page, 4)
    await expect(page.locator('.candl-cmenu')).toHaveCount(0)
    await chartWith(page, { contextMenu: { exclude: ['copyPrice', 'objectTree', 'settings'], priceAxis: false } })
    ;({ plot } = await places(page))
    await page.mouse.click(plot[0], plot[1], { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
    expect(await items(page)).toEqual(['Reset chart view', '---', 'Paste', '---', 'Lock vertical cursor line by time'])
  })

  test('nothing is fetched for the menus before the first right-click', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart')
      await window.chart.ready()
    })
    expect(watch.chunks()).not.toContain('menus-feature')
    const box = await page.locator('#chart canvas').first().boundingBox()
    await page.mouse.click(box!.x + 300, box!.y + 200, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
    expect(watch.chunks()).toContain('menus-feature')
  })
})
