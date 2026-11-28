import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// Indicator panes: the buttons at a pane's top right, the lines between the panes and the price
// chart, a pane's own scale, and the crosshair of each chart on a page of two.

interface Layout { mainTop: number; mainHeight: number; panes: Array<{ id: string; top: number; height: number }> }
interface Place { left: number; top: number; width: number; height: number; plotWidth: number; contentHeight: number }

/** A chart with RSI and MACD in panes below the price chart, as their ids. */
async function chartWithPanes(page: Page, query = ''): Promise<{ rsi: string; macd: string }> {
  await openHarness(page, query)
  const ids = await page.evaluate(async () => {
    window.makeChart('chart')
    await window.settled()
    const rsi = window.chart.createIndicator('RSI') as string
    const macd = window.chart.createIndicator('MACD') as string
    await window.chart.ready()
    await window.drawn(4)
    return { rsi, macd }
  })
  await expect.poll(() => layoutOf(page).then((layout) => layout.panes.length)).toBe(2)
  return ids
}

const layoutOf = (page: Page): Promise<Layout> => page.evaluate(() => {
  const chart = window.chart as unknown as { surface: { getFrame(): { contentHeight: number } }; indicators: { layout(height: number): { mainTop: number; mainHeight: number; slots: Array<{ id: string; top: number; height: number }> } } }
  const { mainTop, mainHeight, slots } = chart.indicators.layout(chart.surface.getFrame().contentHeight)
  return { mainTop: Math.round(mainTop), mainHeight: Math.round(mainHeight), panes: slots.map(({ id, top, height }) => ({ id, top: Math.round(top), height: Math.round(height) })) }
})

const placeOf = (page: Page): Promise<Place> => page.evaluate(() => {
  const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
  const frame = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number; contentHeight: number } } }).surface.getFrame()
  return { left: box.left, top: box.top, width: box.width, height: box.height, plotWidth: frame.plotWidth, contentHeight: frame.contentHeight }
})

const buttons = (page: Page, id: string) => page.locator(`.candl-pane-buttons[data-pane="${id}"]`)

async function dragLine(page: Page, from: number, to: number): Promise<void> {
  const place = await placeOf(page)
  const x = place.left + place.plotWidth * 0.5
  await page.mouse.move(x, place.top + from)
  await page.mouse.down()
  await page.mouse.move(x, place.top + (from + to) / 2, { steps: 3 })
  await page.mouse.move(x, place.top + to, { steps: 3 })
  await page.mouse.up()
  await frames(page)
}

/** The values at the top and bottom of a pane, on its own scale. */
const paneRange = (page: Page, id: string) => page.evaluate((id) => {
  const regions = (window.chart as unknown as { indicators: { paneRegions(): Array<{ id: string; top: number; bottom: number; scale: { yToPrice(y: number): number } }> } }).indicators.paneRegions()
  const region = regions.find((entry) => entry.id === id)!
  return { top: Math.round(region.scale.yToPrice(region.top)), bottom: Math.round(region.scale.yToPrice(region.bottom)) }
}, id)

test.describe('a pane\'s buttons', () => {
  test('hovering a pane shows its buttons, and only its own; the bottom pane moves up only; none over the price chart', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const place = await placeOf(page)
    const layout = await layoutOf(page)
    const lower = layout.panes.find((pane) => pane.id === macd)!
    await expect(buttons(page, rsi)).not.toHaveClass(/is-shown/)
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + lower.top + lower.height / 2)
    await expect(buttons(page, macd)).toHaveClass(/is-shown/)
    await expect(buttons(page, rsi)).not.toHaveClass(/is-shown/)
    await expect(buttons(page, macd).getByRole('button', { name: 'Move pane up' })).toBeVisible()
    await expect(buttons(page, macd).getByRole('button', { name: 'Move pane down' })).toHaveCount(0)
    await expect(buttons(page, macd).getByRole('button', { name: 'Remove indicator' })).toBeVisible()
    await expect(buttons(page, macd).getByRole('button', { name: 'Collapse pane' })).toBeVisible()
    await expect(buttons(page, macd).getByRole('button', { name: 'Maximize pane' })).toBeVisible()
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + 100)
    await expect(page.locator('.candl-pane-buttons.is-shown')).toHaveCount(0)
  })

  test('move up swaps the pane with the one above; again, it goes above the price chart', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const place = await placeOf(page)
    const before = await layoutOf(page)
    const top = (layout: Layout, id: string): number => layout.panes.find((pane) => pane.id === id)!.top
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + top(before, macd) + 60)
    await buttons(page, macd).getByRole('button', { name: 'Move pane up' }).click()
    await expect.poll(async () => top(await layoutOf(page), macd)).toBe(top(before, rsi))
    expect(top(await layoutOf(page), rsi)).toBe(top(before, macd))
    // Up again: past the price chart, to the top.
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + top(before, rsi) + 60)
    await buttons(page, macd).getByRole('button', { name: 'Move pane up' }).click()
    await expect.poll(async () => top(await layoutOf(page), macd)).toBe(0)
    expect((await layoutOf(page)).mainTop).toBe(before.panes.find((pane) => pane.id === macd)!.height)
  })

  test('remove takes the pane\'s indicator off the chart', async ({ page }) => {
    const { macd } = await chartWithPanes(page)
    const place = await placeOf(page)
    const lower = (await layoutOf(page)).panes.find((pane) => pane.id === macd)!
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + lower.top + lower.height / 2)
    await buttons(page, macd).getByRole('button', { name: 'Remove indicator' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators().length)).toBe(1)
    await expect(buttons(page, macd)).toHaveCount(0)
  })

  test('collapse folds the pane to a strip; expand opens it at its height', async ({ page }) => {
    const { rsi } = await chartWithPanes(page)
    const place = await placeOf(page)
    const before = (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + before.top + before.height / 2)
    await buttons(page, rsi).getByRole('button', { name: 'Collapse pane' }).click()
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!.height).toBeLessThan(40)
    await expect(buttons(page, rsi).getByRole('button', { name: 'Expand pane' })).toBeVisible()
    await buttons(page, rsi).getByRole('button', { name: 'Expand pane' }).click()
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)).toEqual(before)
  })

  test('maximize gives the pane the whole chart; restore brings everything back', async ({ page }) => {
    const { rsi } = await chartWithPanes(page)
    const place = await placeOf(page)
    const before = await layoutOf(page)
    const pane = before.panes.find((entry) => entry.id === rsi)!
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + pane.top + pane.height / 2)
    await buttons(page, rsi).getByRole('button', { name: 'Maximize pane' }).click()
    await expect.poll(async () => (await layoutOf(page)).mainHeight).toBe(0)
    expect((await layoutOf(page)).panes).toEqual([{ id: rsi, top: 0, height: Math.round(place.contentHeight) }])
    await expect(buttons(page, rsi).getByRole('button', { name: 'Collapse pane' })).toHaveCount(0)
    await buttons(page, rsi).getByRole('button', { name: 'Restore pane' }).click()
    await expect.poll(() => layoutOf(page)).toEqual(before)
  })
})

test.describe('the lines between the panes', () => {
  test('the line under the price chart: only the first pane changes, the one below keeps its height', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const before = await layoutOf(page)
    const line = before.mainTop + before.mainHeight
    await dragLine(page, line, line - 50)
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!.height).toBe(170)
    const after = await layoutOf(page)
    expect(after.panes.find((pane) => pane.id === macd)!.height).toBe(before.panes.find((pane) => pane.id === macd)!.height)
    expect(after.mainHeight).toBe(before.mainHeight - 50)
  })

  test('the line between two panes: just those two share their height; the price chart stays', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const before = await layoutOf(page)
    const line = before.panes[1].top
    await dragLine(page, line, line + 40)
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!.height).toBe(160)
    const after = await layoutOf(page)
    expect(after.panes.find((pane) => pane.id === macd)!.height).toBe(80)
    expect(after.mainHeight).toBe(before.mainHeight)
    expect(after.mainTop).toBe(before.mainTop)
  })

  test('a pane above the price chart: its line resizes only it, and the pane below keeps its height', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const place = await placeOf(page)
    // RSI up, past the price chart.
    const first = (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + first.top + 60)
    await buttons(page, rsi).getByRole('button', { name: 'Move pane up' }).click()
    await expect.poll(async () => (await layoutOf(page)).mainTop).toBe(120)
    const before = await layoutOf(page)
    await dragLine(page, 120, 180)
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!.height).toBe(180)
    const after = await layoutOf(page)
    expect(after.mainTop).toBe(180)
    expect(after.mainHeight).toBe(before.mainHeight - 60)
    expect(after.panes.find((pane) => pane.id === macd)!.height).toBe(before.panes.find((pane) => pane.id === macd)!.height)
  })

  test('a pane can\'t be dragged smaller than its least height, nor squeeze the price chart below its own', async ({ page }) => {
    const { rsi, macd } = await chartWithPanes(page)
    const before = await layoutOf(page)
    const line = before.mainTop + before.mainHeight
    await dragLine(page, line, line + 200)
    await expect.poll(async () => (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!.height).toBe(40)
    await dragLine(page, line + 80, 5)
    // The price chart keeps its least height (220 px on a chart this tall); the pane below the first never moves.
    await expect.poll(async () => (await layoutOf(page)).mainHeight).toBe(220)
    expect((await layoutOf(page)).panes.find((pane) => pane.id === macd)!.height).toBe(before.panes.find((pane) => pane.id === macd)!.height)
  })
})

test.describe('a pane\'s own scale', () => {
  test('drags, moves and resets like the price chart\'s', async ({ page }) => {
    const { rsi } = await chartWithPanes(page)
    const place = await placeOf(page)
    const pane = (await layoutOf(page)).panes.find((entry) => entry.id === rsi)!
    const fitted = await paneRange(page, rsi)
    expect(fitted.top).toBeGreaterThanOrEqual(fitted.bottom)
    const axisX = place.left + place.plotWidth + 30
    const middle = place.top + pane.top + pane.height / 2
    // Dragging the axis down stretches the scale out: a wider range of values.
    await page.mouse.move(axisX, middle)
    await page.mouse.down()
    await page.mouse.move(axisX, middle + 40, { steps: 4 })
    await page.mouse.up()
    await expect.poll(async () => (await paneRange(page, rsi)).top).toBeGreaterThan(fitted.top)
    const stretched = await paneRange(page, rsi)
    expect(stretched.bottom).toBeLessThan(fitted.bottom)
    // Once adjusted, dragging inside the pane moves its values up and down too.
    await page.mouse.move(place.left + place.plotWidth * 0.4, middle)
    await page.mouse.down()
    await page.mouse.move(place.left + place.plotWidth * 0.4, middle + 30, { steps: 4 })
    await page.mouse.up()
    await expect.poll(async () => (await paneRange(page, rsi)).top).toBeGreaterThan(stretched.top)
    // The price chart's scale wasn't touched.
    expect(await page.evaluate(() => (window.chart as unknown as { surface: { isPriceAuto(): boolean } }).surface.isPriceAuto())).toBe(true)
    // A double-click on its axis fits it again.
    await page.mouse.dblclick(axisX, middle)
    await expect.poll(() => paneRange(page, rsi)).toEqual(fitted)
  })

  test('a pane above the price chart has the same axis', async ({ page }) => {
    const { rsi } = await chartWithPanes(page)
    const place = await placeOf(page)
    const first = (await layoutOf(page)).panes.find((pane) => pane.id === rsi)!
    await page.mouse.move(place.left + place.plotWidth * 0.4, place.top + first.top + 60)
    await buttons(page, rsi).getByRole('button', { name: 'Move pane up' }).click()
    await expect.poll(async () => (await layoutOf(page)).mainTop).toBe(120)
    await frames(page)
    const fitted = await paneRange(page, rsi)
    const axisX = place.left + place.plotWidth + 30
    await page.mouse.move(axisX, place.top + 60)
    await page.mouse.down()
    await page.mouse.move(axisX, place.top + 90, { steps: 4 })
    await page.mouse.up()
    await expect.poll(async () => (await paneRange(page, rsi)).top).toBeGreaterThan(fitted.top)
  })
})

test.describe('a double-click on the chart', () => {
  test.fixme('gives the price chart the panes\' height, or a pane the whole chart, and gives it back; not on an axis or with a tool armed', async () => {
    // Not in the package: maximizing is the pane buttons' only (a double-click on the plot only finishes an open-ended drawing).
  })
})

test.describe('the crosshair over the panes', () => {
  test('over a pane it reads no price, and over the price chart the price; another chart on the page hears nothing', async ({ page }) => {
    await openHarness(page, '?two')
    await page.evaluate(async () => {
      const first = window.makeChart('a')
      await window.settled()
      first.createIndicator('RSI')
      ;(window as unknown as { first: unknown }).first = first
      ;(window as unknown as { heard: Record<string, number> }).heard = { a: 0, b: 0 }
      first.on('crosshairMove', () => (window as unknown as { heard: Record<string, number> }).heard.a++)
      const second = window.makeChart('b')
      await window.settled()
      second.on('crosshairMove', (event: unknown) => {
        const w = window as unknown as { heard: Record<string, number>; last: unknown }
        w.heard.b++
        w.last = event
      })
      await first.ready()
      await window.drawn(4)
    })
    const box = (await page.locator('#b canvas:not(.candl-overlay)').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.3, box.y + 200)
    await expect.poll(() => page.evaluate(() => (window as unknown as { heard: Record<string, number> }).heard.b)).toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as unknown as { last: { price: number | null } }).last.price)).toEqual(expect.any(Number))
    expect(await page.evaluate(() => (window as unknown as { heard: Record<string, number> }).heard.a)).toBe(0)
    // Over chart a's RSI pane: a price of null, and a bar.
    const a = (await page.locator('#a canvas:not(.candl-overlay)').boundingBox())!
    const heard: Array<{ price: number | null; bar: unknown }> = []
    await page.exposeFunction('hear', (event: { price: number | null; bar: unknown }) => heard.push(event))
    await page.evaluate(() => {
      const chart = (window as unknown as { first: { on(name: string, handler: (event: unknown) => void): void } }).first
      chart.on('crosshairMove', (event) => (window as unknown as { hear(event: unknown): void }).hear(event))
    })
    await page.mouse.move(a.x + a.width * 0.3, a.y + a.height - 22 - 60)
    await expect.poll(() => heard.filter((event) => event !== null).length).toBeGreaterThan(0)
    const last = heard.filter((event) => event !== null).at(-1)!
    expect(last.price).toBeNull()
    expect(last.bar).toBeTruthy()
  })
})
