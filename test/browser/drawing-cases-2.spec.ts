import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// Drawings once placed: their right-click menus and the chart's, copy and paste, several
// selected at once, copies dragged off with ⌘ (Ctrl), dragging a shading, the styles a tool
// remembers, and the settings window's Coordinates and Visibility.

interface Stored { id: string; kind: string; locked: boolean; lineWidth: number; lineColor: string; a: { time: number; price: number }; b: { time: number; price: number }; levels?: unknown }

async function chartWith(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options: { drawings: { toolbar: true, magnet: 'off' }, ...options } })
    await window.chart.ready()
    await window.settled()
  }, options)
  await frames(page)
}

const stored = (page: Page): Promise<Stored[]> => page.evaluate(() => JSON.parse(window.chart.exportDrawings()))
const selectedIds = (page: Page): Promise<string[]> => page.evaluate(() => (window.chart as unknown as { drawings: { getSelectedIds(): string[] } }).drawings.getSelectedIds())
const style = (page: Page, id: string) => page.evaluate((id) => window.chart.getDrawingStyle(id), id)

/** Arms `tool` and clicks its two points (page px). */
async function drawTwo(page: Page, tool: string, from: [number, number], to: [number, number]): Promise<void> {
  const count = (await stored(page)).length
  await page.evaluate((tool) => window.chart.setDrawingTool(tool), tool)
  await page.mouse.click(...from)
  await page.mouse.click(...to)
  await expect.poll(async () => (await stored(page)).length).toBe(count + 1)
}

/** Two trend lines, one above the other, then nothing selected. */
async function twoLines(page: Page): Promise<void> {
  await chartWith(page)
  await drawTwo(page, 'trend-line', [400, 200], [600, 260])
  await drawTwo(page, 'trend-line', [400, 400], [600, 460])
  await page.mouse.click(900, 600)
  await expect.poll(() => selectedIds(page)).toEqual([])
}

/** A press, a move in steps and a release, with ⌘ (Ctrl) held when `mod`. */
async function drag(page: Page, from: [number, number], to: [number, number], mod = false): Promise<void> {
  if (mod) await page.keyboard.down('ControlOrMeta')
  await page.mouse.move(...from)
  await page.mouse.down()
  for (let step = 1; step <= 8; step += 1) await page.mouse.move(from[0] + ((to[0] - from[0]) * step) / 8, from[1] + ((to[1] - from[1]) * step) / 8)
  await page.mouse.up()
  if (mod) await page.keyboard.up('ControlOrMeta')
}

/** The middle of the `index`th drawing's first two points, in page px. */
const middle = (page: Page, index: number): Promise<[number, number]> => page.evaluate((index) => {
  const drawing = JSON.parse(window.chart.exportDrawings())[index]
  const frame = (window.chart as unknown as { surface: { getFrame(): { timeToX(t: number): number; priceToY(p: number): number } } }).surface.getFrame()
  const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
  return [box.left + frame.timeToX((drawing.a.time + drawing.b.time) / 2), box.top + frame.priceToY((drawing.a.price + drawing.b.price) / 2)] as [number, number]
}, index)

const modClick = async (page: Page, point: [number, number]): Promise<void> => {
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.click(...point)
  await page.keyboard.up('ControlOrMeta')
}

test.describe('the right-click menus round a drawing', () => {
  test('right-clicking a drawing that isn\'t selected picks it and opens its own menu, with no Remove drawings; its Settings… is the drawing\'s', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    await page.mouse.click(900, 600)
    await expect.poll(() => selectedIds(page)).toEqual([])
    const [line] = await stored(page)
    await page.mouse.click(550, 325, { button: 'right' })
    const menu = page.getByRole('menu', { name: 'Drawing' })
    await expect(menu).toBeVisible()
    expect(await selectedIds(page)).toEqual([line.id])
    await expect(menu.getByRole('menuitem', { name: /^Remove \d+ drawings?$/ })).toHaveCount(0)
    await menu.getByRole('menuitem', { name: 'Settings…', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Trend Line settings' })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toHaveCount(0)
  })

  test('right-clicking empty chart while a drawing is selected gives the chart\'s menu, and its Settings… is the chart\'s', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    expect((await selectedIds(page)).length).toBe(1)
    await page.mouse.click(900, 600, { button: 'right' })
    const menu = page.getByRole('menu', { name: 'Chart' })
    await expect(menu).toBeVisible()
    await menu.getByRole('menuitem', { name: 'Settings…', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Trend Line settings' })).toHaveCount(0)
  })

  test('on a blank chart with nothing selected the chart\'s menu offers Remove drawings; with none, no Remove at all', async ({ page }) => {
    await chartWith(page)
    await page.mouse.click(900, 600, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
    await expect(page.getByRole('menu', { name: 'Chart' }).getByRole('menuitem', { name: /^Remove/ })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    await page.keyboard.press('Escape')
    await page.mouse.click(900, 600)
    await expect.poll(() => selectedIds(page)).toEqual([])
    await page.mouse.click(900, 600, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' }).getByRole('menuitem', { name: /^Remove \d+ drawings?$/ })).toBeVisible()
  })
})

test.describe('copy and paste', () => {
  /** A trend line, copied from its own menu. */
  async function drawAndCopy(page: Page): Promise<void> {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    await page.mouse.click(550, 325, { button: 'right' })
    await page.getByRole('menu', { name: 'Drawing' }).getByRole('menuitem', { name: 'Copy', exact: true }).click()
  }

  test('a paste on another market lands in view', async ({ page }) => {
    await drawAndCopy(page)
    // Another market, its bars a day later.
    await page.evaluate(async () => {
      const later = window.makeBars(500, Date.UTC(2026, 0, 2))
      window.loaded = later
      window.chart.setDataLoader({ getBars: ({ callback }: { callback: (bars: unknown[], more: boolean) => void }) => callback(later, false) })
      window.chart.setSymbol({ ticker: 'OTHER', pricePrecision: 2 })
      await new Promise<void>((resolve) => { const off = window.chart.on('dataLoaded', () => { off(); resolve() }) })
      await window.drawn()
    })
    expect(await stored(page)).toEqual([])
    await page.mouse.click(500, 300, { button: 'right' })
    const paste = page.getByRole('menu', { name: 'Chart' }).getByRole('menuitem', { name: 'Paste' })
    await expect(paste).toBeEnabled()
    await paste.click()
    await expect.poll(async () => (await stored(page)).length).toBe(1)
    const inView = await page.evaluate(() => {
      const last = JSON.parse(window.chart.exportDrawings()).at(-1)
      const frame = (window.chart as unknown as { surface: { getFrame(): { timeToX(t: number): number; priceToY(p: number): number; plotWidth: number; plotTop: number; plotHeight: number } } }).surface.getFrame()
      const x = frame.timeToX(last.a.time)
      const y = frame.priceToY(last.a.price)
      return x >= 0 && x <= frame.plotWidth && y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight
    })
    expect(inView).toBe(true)
  })

  test.fixme('a copy made in one tab can be pasted in another', () => {
    // The package keeps what it saves (the drawing clipboard too) in memory for the page's life, so another tab can't read it.
  })

  test.fixme('Cmd/Ctrl+C copies the selected drawing and Cmd/Ctrl+V pastes it', () => {
    // The package copies and pastes from the menus only; its keys are Escape, Delete, Enter, undo and redo.
  })
})

test('the crosshair doesn\'t run on under the bar over a selection', async ({ page }) => {
  await chartWith(page)
  await drawTwo(page, 'trend-line', [400, 400], [700, 250])
  const bar = page.getByRole('toolbar', { name: 'Trend Line' })
  await expect(bar).toBeVisible()
  const hover = () => page.evaluate(() => (window.chart as unknown as { drawings: { hoverPos: unknown } }).drawings.hoverPos)
  await page.mouse.move(600, 500)
  await expect.poll(hover).not.toBeNull()
  const box = (await bar.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(hover).toBeNull()
})

test.describe('several drawings at once', () => {
  test('⌘-click adds a drawing to the selection and takes it out again; the Layers panel shows them all', async ({ page }) => {
    await twoLines(page)
    // The panel takes room from the chart: the lines' middles move with it.
    await page.evaluate(() => window.chart.setRightBar({ show: true, open: 'layers' }))
    await frames(page)
    const [a, b] = (await stored(page)).map((drawing) => drawing.id)
    const [first, second] = [await middle(page, 0), await middle(page, 1)]
    await page.mouse.click(...first)
    await expect.poll(() => selectedIds(page)).toEqual([a])
    await modClick(page, second)
    await expect.poll(() => selectedIds(page)).toEqual([a, b])
    await expect(page.locator('.candl-layers [data-kind="drawing"][aria-selected="true"]')).toHaveCount(2)
    await modClick(page, first)
    await expect.poll(() => selectedIds(page)).toEqual([b])
  })

  for (const tool of [null, 'arrow']) {
    test(`⌘-drag on empty chart boxes the drawings in (${tool ?? 'the pointer'})`, async ({ page }) => {
      await twoLines(page)
      if (tool) await page.evaluate((tool) => window.chart.setDrawingTool(tool), tool)
      await drag(page, [350, 150], [660, 500], true)
      await expect.poll(async () => (await selectedIds(page)).length).toBe(2)
      // A box round one of them picks that one alone.
      await page.keyboard.press('Escape')
      await drag(page, [350, 150], [660, 300], true)
      await expect.poll(async () => selectedIds(page)).toEqual([(await stored(page))[0].id])
    })
  }

  test('the bar, dragging, Delete and one undo work on all of them; Escape and a click on empty chart let go', async ({ page }) => {
    await twoLines(page)
    await page.mouse.click(500, 230)
    await modClick(page, [500, 430])
    await expect.poll(async () => (await selectedIds(page)).length).toBe(2)
    const bar = page.locator('.candl-selbar')
    await bar.locator('[data-action="width"]').click()
    await expect.poll(async () => (await stored(page)).map((drawing) => drawing.lineWidth)).toEqual([2, 2])
    await bar.locator('[data-action="lock"]').click()
    await expect.poll(async () => (await stored(page)).map((drawing) => drawing.locked)).toEqual([true, true])
    await bar.locator('[data-action="lock"]').click()
    await expect.poll(async () => (await stored(page)).map((drawing) => drawing.locked)).toEqual([false, false])

    // Dragging one (no ⌘) moves both, keeping their spacing.
    const before = await stored(page)
    await drag(page, [500, 230], [560, 280])
    const after = await stored(page)
    const shift = (index: number) => after[index].a.price - before[index].a.price
    expect(shift(0)).not.toBe(0)
    expect(shift(1)).toBeCloseTo(shift(0), 6)
    expect(after[1].a.time - before[1].a.time).toBe(after[0].a.time - before[0].a.time)

    // Delete takes both; one undo brings both back.
    await page.keyboard.press('Delete')
    await expect.poll(async () => (await stored(page)).length).toBe(0)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await stored(page)).length).toBe(2)

    // Escape lets go; so does a click on empty chart.
    await expect.poll(async () => (await selectedIds(page)).length).toBe(2)
    await page.keyboard.press('Escape')
    await expect.poll(() => selectedIds(page)).toEqual([])
    await page.mouse.click(560, 280)
    await modClick(page, [560, 480])
    await expect.poll(async () => (await selectedIds(page)).length).toBe(2)
    await page.mouse.click(900, 600)
    await expect.poll(() => selectedIds(page)).toEqual([])
  })
})

test.describe('copies dragged off with ⌘', () => {
  test('⌘-drag on a drawing drops a copy where it\'s let go; the original stays; the copy is picked and kept', async ({ page }) => {
    await twoLines(page)
    const [a] = await stored(page)
    await drag(page, [500, 230], [500, 330], true)
    const drawings = await stored(page)
    expect(drawings).toHaveLength(3)
    expect(drawings[0]).toEqual(a)
    const copy = drawings[2]
    expect(copy.id).not.toBe(a.id)
    expect(copy.kind).toBe(a.kind)
    // Moved down by the drag, at the same time: the copy follows the pointer.
    expect(copy.a.price).toBeLessThan(a.a.price)
    expect(copy.a.time).toBe(a.a.time)
    await expect.poll(() => selectedIds(page)).toEqual([copy.id])
    // Kept: it comes back from exportDrawings through importDrawings.
    const json = await page.evaluate(() => window.chart.exportDrawings())
    expect(await page.evaluate((json) => window.chart.importDrawings(json), json)).toBe(3)
  })

  test('with two selected, a ⌘-drag on one copies both, keeping their spacing; one undo takes the copies away', async ({ page }) => {
    await twoLines(page)
    await page.mouse.click(500, 230)
    await modClick(page, [500, 430])
    const originals = await stored(page)
    await drag(page, [500, 230], [620, 230], true)
    const drawings = await stored(page)
    expect(drawings).toHaveLength(4)
    expect(drawings.slice(0, 2)).toEqual(originals)
    const [c1, c2] = drawings.slice(2)
    const dt = c1.a.time - originals[0].a.time
    expect(dt).toBeGreaterThan(0)
    expect(c2.a.time - originals[1].a.time).toBe(dt)
    expect(c2.a.price - c1.a.price).toBeCloseTo(originals[1].a.price - originals[0].a.price, 6)
    await expect.poll(async () => (await selectedIds(page)).sort()).toEqual([c1.id, c2.id].sort())
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => stored(page)).toEqual(originals)
  })

  test('Escape mid-drag cancels: no copy; a ⌘-click without moving only selects', async ({ page }) => {
    await twoLines(page)
    const originals = await stored(page)
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.move(500, 230)
    await page.mouse.down()
    for (let step = 1; step <= 6; step += 1) await page.mouse.move(500, 230 + step * 15)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.up('ControlOrMeta')
    await expect.poll(async () => stored(page)).toEqual(originals)
    await modClick(page, [500, 430])
    await expect.poll(async () => (await stored(page)).length).toBe(2)
    await expect.poll(() => selectedIds(page)).toEqual([originals[1].id])
  })
})

test.describe('a drawing\'s shading', () => {
  /** The drawing's top and bottom on the page, from its two prices. */
  const span = (page: Page) => page.evaluate(() => {
    const drawing = JSON.parse(window.chart.exportDrawings())[0]
    const frame = (window.chart as unknown as { surface: { getFrame(): { priceToY(p: number): number } } }).surface.getFrame()
    const top = document.querySelector('#chart canvas')!.getBoundingClientRect().top
    const [a, b] = [frame.priceToY(drawing.a.price), frame.priceToY(drawing.b.price)]
    return { top: top + Math.min(a, b), bottom: top + Math.max(a, b) }
  })
  const viewTo = (page: Page) => page.evaluate(() => window.chart.getVisibleRange().to)
  const firstPoint = async (page: Page) => (await stored(page))[0]?.a

  async function dragAcross(page: Page, x: number, y: number, dx: number): Promise<void> {
    await page.mouse.move(x, y)
    // The chart has seen the pointer there (what is under it) before the press.
    await frames(page)
    await page.mouse.down()
    for (let step = 1; step <= 8; step++) await page.mouse.move(x + (dx * step) / 8, y)
    await page.mouse.up()
  }

  for (const [tool, inside, edge] of [
    // Inside the 0–23.6% band; then on the 50% line.
    ['fibonacci-retracement', 0.118, 0.5],
    // The rectangle's middle; then its top edge.
    ['rectangle', 0.5, 0],
  ] as const) {
    test(`${tool}: dragging its shading scrolls the chart, its line moves it; once selected its shading moves it too`, async ({ page }) => {
      await chartWith(page)
      await drawTwo(page, tool, [360, 455], [720, 245])
      // Let it go: a click on an empty part of the chart.
      await page.mouse.click(1000, 630)
      await expect.poll(() => selectedIds(page)).toEqual([])
      const { top, bottom } = await span(page)
      const at = (fraction: number) => top + (bottom - top) * fraction
      const before = await firstPoint(page)
      const viewBefore = await viewTo(page)
      await dragAcross(page, 540, at(inside), -160)
      await expect.poll(() => viewTo(page)).not.toBe(viewBefore)
      expect(await firstPoint(page)).toEqual(before)
      // On its line it's the drawing that moves (the chart scrolled it 160 px left).
      const moved = await firstPoint(page)
      await dragAcross(page, 540 - 160, at(edge), -60)
      await expect.poll(async () => (await firstPoint(page))?.time).not.toBe(moved.time)
      // Selected now: its shading moves it too.
      const selected = await firstPoint(page)
      await dragAcross(page, 540 - 220, at(inside), 60)
      await expect.poll(async () => (await firstPoint(page))?.time).not.toBe(selected.time)
    })
  }

  test('a click inside a rectangle selects it', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'rectangle', [360, 455], [720, 245])
    await page.mouse.click(1000, 630)
    await expect(page.getByRole('toolbar', { name: 'Rectangle' })).toBeHidden()
    const { top, bottom } = await span(page)
    await page.mouse.click(540, (top + bottom) / 2)
    await expect(page.getByRole('toolbar', { name: 'Rectangle' })).toBeVisible()
  })
})

test.describe('the style a tool remembers', () => {
  /** The selected drawing's settings window. */
  async function settingsOf(page: Page, title: string) {
    await page.getByRole('toolbar', { name: title }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: `${title} settings` })
    await expect(dialog).toBeVisible()
    return dialog
  }

  test('a trend line made 2 px and dotted in its settings, then Ok: the next one starts so; each tool has its own', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    const dialog = await settingsOf(page, 'Trend Line')
    await dialog.getByLabel('Line width').selectOption('2')
    await dialog.getByLabel('Line style').selectOption('dotted')
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(dialog).toBeHidden()
    await drawTwo(page, 'trend-line', [400, 500], [700, 350])
    const second = (await stored(page))[1]
    expect(((await style(page, second.id))!.line as { width: number; style: string })).toMatchObject({ width: 2, style: 'dotted' })
    // A ray keeps its own.
    await drawTwo(page, 'ray', [400, 200], [700, 150])
    const ray = (await stored(page))[2]
    expect(((await style(page, ray.id))!.line as { width: number; style: string })).toMatchObject({ width: 1, style: 'solid' })
  })

  test('Cancel in the settings window leaves the tool\'s style as it was', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    const [first] = await stored(page)
    const before = (await style(page, first.id))!.line
    const dialog = await settingsOf(page, 'Trend Line')
    await dialog.getByLabel('Line width').selectOption('4')
    await expect.poll(async () => ((await style(page, first.id))!.line as { width: number }).width).toBe(4)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    await drawTwo(page, 'trend-line', [400, 500], [700, 350])
    const second = (await stored(page))[1]
    expect((await style(page, second.id))!.line).toEqual(before)
  })

  test.fixme('a Fibonacci retracement with its own levels: the next one has the same levels; Cancel in its window changes nothing', () => {
    // The package's Fibonacci settings have no Levels tab (its style is the line and the fill), so a retracement's levels can't be changed.
  })
})

test.describe('the settings window\'s Coordinates and Visibility', () => {
  test('a price below 0 is refused and leaving the field puts it back; an emptied field gets its value back; Ok keeps a new time', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    const [before] = await stored(page)
    await page.getByRole('toolbar', { name: 'Trend Line' }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    await dialog.getByRole('tab', { name: 'Coordinates' }).click()
    const time = dialog.getByLabel('Point 2 time')
    await expect(time).toHaveAttribute('type', 'datetime-local')
    const field = await time.inputValue()
    // Ten minutes earlier, written as the field writes it (the chart's clock, UTC by default).
    const target = await page.evaluate((field) => {
      const at = Date.parse(`${field}:00Z`) - 10 * 60_000
      return { value: new Date(at).toISOString().slice(0, 16), time: at }
    }, field)
    await time.fill(target.value)
    await expect.poll(async () => (await stored(page))[0].b.time).toBe(target.time)

    const price = dialog.getByLabel('Point 2 price')
    await price.fill('-5')
    await expect(dialog.getByRole('alert')).toHaveText('The price has to be a number above 0.')
    await price.press('Tab')
    await expect.poll(async () => Number(await price.inputValue())).toBeCloseTo(before.b.price, 1)
    await expect(dialog.getByRole('alert')).toBeHidden()
    await price.fill('')
    await price.press('Tab')
    await expect.poll(async () => Number(await price.inputValue())).toBeCloseTo(before.b.price, 1)

    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(dialog).toBeHidden()
    const [after] = await stored(page)
    expect(after.b.time).toBe(target.time)
    expect(after.b.price).toBeCloseTo(before.b.price, 6)
    expect(after.a).toEqual(before.a)
  })

  test('Ok keeps colour, extend and text, as one undo step, and through exportDrawings and importDrawings', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    const [line] = await stored(page)
    const before = await style(page, line.id)
    await page.getByRole('toolbar', { name: 'Trend Line' }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    await dialog.getByLabel('Line width').selectOption('3')
    await dialog.getByRole('tab', { name: 'Text' }).click()
    await dialog.locator('textarea').fill('Support')
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(dialog).toBeHidden()
    const after = await style(page, line.id)
    expect(after!.text).toBe('Support')
    expect((after!.line as { width: number }).width).toBe(3)
    const json = await page.evaluate(() => window.chart.exportDrawings())
    await page.evaluate((json) => window.chart.importDrawings(json), json)
    expect(await style(page, line.id)).toEqual(after)
    await page.evaluate(() => window.chart.undoDrawing())
    expect(await style(page, line.id)).toEqual(before)
  })

  test('the Visibility tab hides the drawing on another interval, and it shows again on its own', async ({ page }) => {
    await chartWith(page)
    await drawTwo(page, 'trend-line', [400, 400], [700, 250])
    const [line] = await stored(page)
    await page.getByRole('toolbar', { name: 'Trend Line' }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    await dialog.getByRole('tab', { name: 'Visibility' }).click()
    await dialog.locator('input[data-band-on="hours"]').uncheck()
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(page.getByRole('toolbar', { name: 'Trend Line' })).toBeVisible()
    // On an hourly chart it's out of sight: not under the pointer, the bar gone, Delete leaves it alone.
    await page.evaluate(async () => {
      window.chart.setPeriod({ span: 1, type: 'hour' })
      await window.drawn(4)
    })
    await expect(page.getByRole('toolbar', { name: 'Trend Line' })).toBeHidden()
    await page.keyboard.press('Backspace')
    expect((await stored(page)).map((drawing) => drawing.id)).toEqual([line.id])
    await page.evaluate(async () => {
      window.chart.setPeriod({ span: 1, type: 'minute' })
      await window.drawn(4)
    })
    expect((await stored(page)).map((drawing) => drawing.id)).toEqual([line.id])
    await expect(page.getByRole('toolbar', { name: 'Trend Line' })).toBeVisible()
  })
})

for (const [tool, title, clicks] of [
  ['fibonacci-retracement', 'Fibonacci Retracement', [[400, 455], [700, 245]]],
  ['fibonacci-extension', 'Fibonacci Extension', [[350, 455], [500, 245], [650, 400]]],
  ['fibonacci-time-zones', 'Fibonacci Time Zones', [[400, 350], [500, 350]]],
] as const) {
  test(`${title}: Coordinates and Visibility tabs; Cancel puts both back`, async ({ page }) => {
    await chartWith(page)
    await page.evaluate((tool) => window.chart.setDrawingTool(tool), tool)
    for (const [x, y] of clicks) await page.mouse.click(x, y)
    await expect.poll(async () => (await stored(page)).length).toBe(1)
    const [before] = await stored(page)
    await page.getByRole('toolbar', { name: title }).locator('[data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: `${title} settings` })
    await expect(dialog).toBeVisible()
    const tabs = await dialog.getByRole('tab').allTextContents()
    expect(tabs.slice(-2)).toEqual(['Coordinates', 'Visibility'])
    await dialog.getByRole('tab', { name: 'Coordinates' }).click()
    const price = dialog.locator('[data-coord-price="0"]')
    await price.fill('90')
    await price.press('Tab')
    await expect.poll(async () => (await stored(page))[0].a.price).toBe(90)
    await dialog.getByRole('tab', { name: 'Visibility' }).click()
    const minutes = dialog.locator('[data-band-on="minutes"]')
    await expect(minutes).toBeChecked()
    await minutes.uncheck()
    await expect.poll(async () => ((await stored(page))[0] as unknown as { resolutionVisibility?: { minutes?: { on: boolean } } }).resolutionVisibility?.minutes?.on).toBe(false)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    const [after] = await stored(page)
    expect(after.a.price).toBe(before.a.price)
    expect((after as unknown as { resolutionVisibility?: { minutes?: { on: boolean } } }).resolutionVisibility?.minutes?.on ?? true).toBe(true)
  })
}
