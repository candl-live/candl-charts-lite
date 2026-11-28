import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// The drawing tools from the sidebar: arming a tool, each group's list, every tool picked from
// its list and placed, the multi-press tools taking exactly their points, open-ended ones,
// and lock, hide and remove all.

interface ToolInfo { name: string; title: string; group: string; placement: 'press' | 'draft' | 'stroke' }

/** A chart with the drawing sidebar; the magnet off, so points land where the pointer goes. */
async function chartWithSidebar(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options: { drawings: { toolbar: true, magnet: 'off' }, ...options } })
    await window.chart.ready()
    await window.settled()
  }, options)
  await frames(page)
}

const drawingCount = (page: Page): Promise<number> => page.evaluate(() => window.chart.getDrawings().length)
const tools = (page: Page): Promise<ToolInfo[]> => page.evaluate(() => window.lib.getSupportedDrawingTools())
const groupButton = (page: Page, group: string) => page.locator(`.candl-toolbar-panel [data-group="${group}"]`)
const toolMenu = (page: Page) => page.locator('.candl-tool-menu')

/** Opens a group's list by its corner mark. */
async function openGroup(page: Page, group: string): Promise<void> {
  await groupButton(page, group).locator('[data-more]').click()
  await expect(toolMenu(page)).toBeVisible()
}

/** Picks `tool` from its group's list. */
async function pick(page: Page, group: string, tool: string): Promise<void> {
  await openGroup(page, group)
  await toolMenu(page).locator(`[data-tool="${tool}"]`).click()
  await expect(toolMenu(page)).toBeHidden()
  expect(await page.evaluate(() => window.chart.getDrawingTool())).toBe(tool)
}

/** A zig-zag over the plot, in page px: a click on each in turn places a multi-press tool. */
const zigzag = (count: number): Array<[number, number]> => Array.from({ length: count }, (_, index) => [260 + index * 70, index % 2 === 0 ? 450 : 250])

/** Places the armed tool as a user would: one click, a drag, or clicks until it is placed (Enter ends an open one). How many clicks it took. */
async function placeArmed(page: Page, placement: ToolInfo['placement']): Promise<number> {
  if (placement === 'press') {
    await page.mouse.click(500, 350)
    return 1
  }
  if (placement === 'stroke') {
    await page.mouse.move(300, 350)
    await page.mouse.down()
    for (let x = 310; x <= 700; x += 10) await page.mouse.move(x, 350 - Math.sin((x - 300) / 60) * 80)
    await page.mouse.up()
    return 1
  }
  let clicks = 0
  for (const [x, y] of zigzag(9)) {
    await page.mouse.click(x, y)
    clicks += 1
    await frames(page, 1)
    if (await drawingCount(page) > 0) return clicks
  }
  await page.keyboard.press('Enter')
  return clicks
}

test.describe('the drawing sidebar', () => {
  test('a group\'s button arms its tool and is filled with the accent; another press on its corner opens its list', async ({ page }) => {
    await chartWithSidebar(page)
    const lines = groupButton(page, 'lines')
    await expect(lines).not.toHaveClass(/is-on/)
    await lines.click()
    await expect(lines).toHaveClass(/is-on/)
    expect(await page.evaluate(() => window.chart.getDrawingTool())).toBe('trend-line')
    expect(await lines.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(124, 58, 237)')
    // Pressed again while armed, it opens its list.
    await lines.click()
    await expect(toolMenu(page)).toBeVisible()
  })

  test('every group\'s list: the tools getSupportedDrawingTools gives it, by name, under its headings; the button shows the tool used last', async ({ page }) => {
    await chartWithSidebar(page)
    const all = await tools(page)
    const groups = await page.locator('.candl-toolbar-panel [data-group]').evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.group!))
    for (const group of groups.filter((id) => id !== 'pointer')) {
      const button = groupButton(page, group)
      if (await button.locator('[data-more]').count() === 0) continue
      await openGroup(page, group)
      const listed = await toolMenu(page).locator('[data-tool]').evaluateAll((items) => items.map((item) => [(item as HTMLElement).dataset.tool!, item.textContent!.trim()]))
      const expected = all.filter((tool) => tool.group === group).map((tool) => [tool.name, tool.title])
      expect(listed.slice().sort(), group).toEqual(expected.slice().sort())
      await page.keyboard.press('Escape')
      await expect(toolMenu(page)).toBeHidden()
    }
    await openGroup(page, 'lines')
    await expect(toolMenu(page).locator('h4')).toHaveText(['LINES', 'CHANNELS', 'PITCHFORKS'])
    await toolMenu(page).locator('[data-tool="schiff-pitchfork"]').click()
    await expect(groupButton(page, 'lines')).toHaveAttribute('aria-label', 'Schiff Pitchfork; open line tools')
    // The button now arms what it shows.
    await page.evaluate(() => window.chart.setDrawingTool(null))
    await groupButton(page, 'lines').click()
    expect(await page.evaluate(() => window.chart.getDrawingTool())).toBe('schiff-pitchfork')
  })

  test.fixme('a tool\'s key (Alt+T, Alt+H…) at its row\'s end, and the key arming it', () => {
    // The package binds no single-key tool shortcuts and its lists show none.
  })

  test.fixme('stars on the tools\' rows and a favourites bar of the starred tools', () => {
    // The package has no favourite drawing tools or favourites bar.
  })

  test('every tool is picked from its group\'s list and placed; the bar over it names it', async ({ page }) => {
    test.setTimeout(180_000)
    await chartWithSidebar(page)
    const placedWith: Record<string, number> = {}
    for (const tool of await tools(page)) {
      await pick(page, tool.group, tool.name)
      const clicks = await placeArmed(page, tool.placement)
      await expect.poll(() => drawingCount(page), { message: tool.name }).toBe(1)
      placedWith[tool.name] = clicks
      await expect(page.getByRole('toolbar', { name: tool.title, exact: true }), tool.name).toBeVisible()
      const [drawing] = await page.evaluate(() => window.chart.getDrawings())
      expect(drawing.type, tool.name).toBe(tool.name)
      await page.evaluate(() => {
        window.chart.clearDrawings()
        window.chart.setDrawingTool(null)
      })
      await expect.poll(() => drawingCount(page)).toBe(0)
    }
    // The Elliott waves and chart patterns take exactly their points.
    expect({
      'elliott-impulse': placedWith['elliott-impulse'], 'elliott-corrective': placedWith['elliott-corrective'], 'elliott-triangle': placedWith['elliott-triangle'],
      'elliott-double-combo': placedWith['elliott-double-combo'], 'elliott-triple-combo': placedWith['elliott-triple-combo'],
      'abcd-pattern': placedWith['abcd-pattern'], 'xabcd-pattern': placedWith['xabcd-pattern'], 'cypher-pattern': placedWith['cypher-pattern'],
      'head-and-shoulders': placedWith['head-and-shoulders'], 'three-drives': placedWith['three-drives'], 'triangle-pattern': placedWith['triangle-pattern'],
    }).toEqual({
      'elliott-impulse': 6, 'elliott-corrective': 4, 'elliott-triangle': 6, 'elliott-double-combo': 4, 'elliott-triple-combo': 6,
      'abcd-pattern': 4, 'xabcd-pattern': 5, 'cypher-pattern': 5, 'head-and-shoulders': 7, 'three-drives': 7, 'triangle-pattern': 4,
    })
  })

  test('a placement one press short of a pattern does not commit it', async ({ page }) => {
    await chartWithSidebar(page)
    await pick(page, 'patterns', 'xabcd-pattern')
    for (const [x, y] of zigzag(4)) await page.mouse.click(x, y)
    await frames(page)
    expect(await drawingCount(page)).toBe(0)
    await expect(page.getByRole('toolbar', { name: 'XABCD Pattern' })).toHaveCount(0)
    // The fifth press places it.
    const [x, y] = zigzag(5)[4]
    await page.mouse.click(x, y)
    await expect.poll(() => drawingCount(page)).toBe(1)
  })
})

test.describe('open-ended tools', () => {
  test('a polyline ends on Enter', async ({ page }) => {
    await chartWithSidebar(page)
    await pick(page, 'shapes', 'polyline')
    for (const [x, y] of [[360, 420], [480, 250], [600, 400]]) await page.mouse.click(x, y)
    await frames(page)
    expect(await drawingCount(page)).toBe(0)
    await page.keyboard.press('Enter')
    await expect.poll(() => drawingCount(page)).toBe(1)
    await expect(page.getByRole('toolbar', { name: 'Polyline' })).toBeVisible()
  })

  test('a polyline closes on its first vertex', async ({ page }) => {
    await chartWithSidebar(page)
    await pick(page, 'shapes', 'polyline')
    for (const [x, y] of [[360, 420], [480, 250], [600, 400], [360, 420]]) await page.mouse.click(x, y)
    await expect.poll(() => drawingCount(page)).toBe(1)
    await expect(page.getByRole('toolbar', { name: 'Polyline' })).toBeVisible()
  })

  test('Escape drops a polyline being placed; the tool stays armed', async ({ page }) => {
    await chartWithSidebar(page)
    await pick(page, 'shapes', 'polyline')
    await page.mouse.click(360, 420)
    await page.mouse.click(480, 250)
    await page.keyboard.press('Escape')
    // Nothing placed: Enter has nothing to finish.
    await page.keyboard.press('Enter')
    await frames(page)
    expect(await drawingCount(page)).toBe(0)
    expect(await page.evaluate(() => window.chart.getDrawingTool())).toBe('polyline')
    await expect(groupButton(page, 'shapes')).toHaveClass(/is-on/)
  })
})

/** Three trend lines (and, with `locked`, a fourth that is locked), through importDrawings. */
function lines(locked = false): string {
  const minute = 60_000
  const start = Date.UTC(2026, 0, 1)
  const line = (id: string, from: number, price: number, extra: Record<string, unknown> = {}) => ({
    id, kind: 'trend-line', name: `Trend Line ${id}`, lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false,
    a: { time: start + from * minute, price }, b: { time: start + (from + 60) * minute, price: price + 3 }, ...extra,
  })
  return JSON.stringify([line('a', 380, 100), line('b', 400, 98), line('c', 420, 102), ...(locked ? [line('locked', 440, 101, { locked: true })] : [])])
}

const sidebarAction = (page: Page, action: string) => page.locator(`.candl-toolbar-panel [data-action="${action}"]`)

test.describe('lock, hide and remove all', () => {
  test('Lock all: the button is lit, no drawing can be moved, the Layers panel shows them locked; again unlocks them', async ({ page }) => {
    await chartWithSidebar(page, { rightBar: true })
    await page.evaluate((json) => window.chart.importDrawings(json), lines())
    await expect.poll(() => drawingCount(page)).toBe(3)
    const lockAll = sidebarAction(page, 'lock-all')
    await expect(lockAll).toHaveAttribute('aria-pressed', 'false')
    await expect(lockAll).toHaveAttribute('aria-label', 'Lock all drawings')
    await lockAll.click()
    await expect(lockAll).toHaveAttribute('aria-pressed', 'true')
    await expect(lockAll).toHaveAttribute('aria-label', 'Unlock all drawings')
    expect(await page.evaluate(() => window.chart.getDrawings().map((drawing) => drawing.locked))).toEqual([true, true, true])
    await page.getByRole('button', { name: 'Object tree' }).click()
    await expect(page.locator('.candl-layers [data-kind="drawing"] [data-action="lock"].is-on')).toHaveCount(3)
    // A drag on the first line's middle moves nothing.
    const before = await page.evaluate(() => window.chart.exportDrawings())
    const middle = await page.evaluate(() => {
      const drawing = JSON.parse(window.chart.exportDrawings())[0]
      const frame = (window.chart as unknown as { surface: { getFrame(): { timeToX(t: number): number; priceToY(p: number): number } } }).surface.getFrame()
      const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
      return { x: box.left + frame.timeToX((drawing.a.time + drawing.b.time) / 2), y: box.top + frame.priceToY((drawing.a.price + drawing.b.price) / 2) }
    })
    await page.mouse.move(middle.x, middle.y)
    await page.mouse.down()
    await page.mouse.move(middle.x + 60, middle.y + 60, { steps: 5 })
    await page.mouse.up()
    expect(await page.evaluate(() => window.chart.exportDrawings())).toBe(before)
    await lockAll.click()
    await expect(lockAll).toHaveAttribute('aria-pressed', 'false')
    expect(await page.evaluate(() => window.chart.getDrawings().map((drawing) => drawing.locked))).toEqual([false, false, false])
  })

  test('Hide all: every drawing goes, then comes back; the Layers panel agrees', async ({ page }) => {
    await chartWithSidebar(page, { rightBar: true })
    await page.evaluate((json) => window.chart.importDrawings(json), lines())
    await expect.poll(() => drawingCount(page)).toBe(3)
    const hideAll = sidebarAction(page, 'hide-all')
    await hideAll.click()
    await expect(hideAll).toHaveAttribute('aria-pressed', 'true')
    await expect(hideAll).toHaveAttribute('aria-label', 'Show all drawings')
    expect(await page.evaluate(() => window.chart.getDrawings().map((drawing) => drawing.visible))).toEqual([false, false, false])
    await page.getByRole('button', { name: 'Object tree' }).click()
    await expect(page.locator('.candl-layers [data-kind="drawing"].is-hidden')).toHaveCount(3)
    await hideAll.click()
    await expect(hideAll).toHaveAttribute('aria-pressed', 'false')
    expect(await page.evaluate(() => window.chart.getDrawings().every((drawing) => drawing.visible))).toBe(true)
  })

  test.fixme('Cmd/Ctrl+Alt+H hides and shows every drawing, and the button\'s tooltip names the key', () => {
    // The package's keys are Escape, Delete, Enter, undo and redo only.
  })

  test('Remove all deletes the drawings, the locked ones stay; one undo restores them', async ({ page }) => {
    await chartWithSidebar(page)
    await page.evaluate((json) => window.chart.importDrawings(json), lines(true))
    await expect.poll(() => drawingCount(page)).toBe(4)
    await sidebarAction(page, 'remove-all').click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().map((drawing) => drawing.id))).toEqual(['locked'])
    await page.mouse.move(500, 300)
    await page.locator('#chart').focus()
    await page.keyboard.press('ControlOrMeta+KeyZ')
    await expect.poll(() => drawingCount(page)).toBe(4)
  })

  test.fixme('Remove all asks first: Cancel keeps them, Remove deletes them, and says how many locked ones stay', () => {
    // The package removes them at once (one step undo takes back), with no question first.
  })

  test('with no drawings the three buttons wait; with only locked ones Remove waits', async ({ page }) => {
    await chartWithSidebar(page)
    for (const action of ['lock-all', 'hide-all', 'remove-all']) await expect(sidebarAction(page, action)).toBeDisabled()
    await page.evaluate(() => window.chart.importDrawings(JSON.stringify([{ id: 'only', kind: 'trend-line', lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: true,
      a: { time: Date.UTC(2026, 0, 1, 6), price: 100 }, b: { time: Date.UTC(2026, 0, 1, 7), price: 102 } }])))
    await expect.poll(() => drawingCount(page)).toBe(1)
    await expect(sidebarAction(page, 'lock-all')).toBeEnabled()
    await expect(sidebarAction(page, 'lock-all')).toHaveAttribute('aria-pressed', 'true')
    await expect(sidebarAction(page, 'remove-all')).toBeDisabled()
  })
})

test.describe('placing a position', () => {
  for (const tool of ['long-position', 'short-position']) {
    test(`${tool}: its prices in the settings are rounded to the market's precision and fit`, async ({ page }) => {
      await chartWithSidebar(page)
      await pick(page, 'positions', tool)
      await page.mouse.click(600, 350)
      await expect.poll(() => drawingCount(page)).toBe(1)
      const title = tool === 'long-position' ? 'Long Position' : 'Short Position'
      await page.getByRole('toolbar', { name: title }).locator('[data-action="settings"]').click()
      const dialog = page.getByRole('dialog', { name: `${title} settings` })
      await dialog.getByRole('tab', { name: 'Inputs' }).click()
      const prices = await dialog.locator('input[data-row$="-price"]').evaluateAll((inputs) => inputs.map((node) => {
        const input = node as HTMLInputElement
        const style = getComputedStyle(input)
        const context = document.createElement('canvas').getContext('2d')!
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        // Room for the text, less the spin buttons' 15 px.
        const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 15
        return { row: input.dataset.row, value: input.value, step: input.step, fits: context.measureText(input.value).width <= room }
      }))
      expect(prices.map((price) => price.row)).toEqual(['entry-price', 'profit-price', 'stop-price'])
      for (const price of prices) expect(price, price.row).toMatchObject({ value: expect.stringMatching(/^\d+\.\d{2}$/), step: '0.01', fits: true })
      // A typed price is kept as typed.
      const stop = dialog.locator('input[data-row="stop-price"]')
      await stop.fill('90.5')
      await stop.press('Tab')
      await expect(stop).toHaveValue(/^90\.50?$/)
    })
  }
})
