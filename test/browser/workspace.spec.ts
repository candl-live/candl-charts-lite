import { expect, test, type Page } from '@playwright/test'
import { chartCount, layoutBoxes, LAYOUT_IDS } from '../../src/workspace/layouts'
import { frames, openHarness, trendLineJson } from './support'

const window_frames = (page: Page): Promise<void> => frames(page, 3)

// A workspace: several charts in a layout, one top bar, sidebar, bottom and right bar acting on the active chart.

interface Box { x: number; y: number; width: number; height: number }

/** The charts on screen: each cell's box, in slot order. */
const shownCells = (page: Page): Promise<Box[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#ws .candl-ws-cell')]
  .filter((cell) => cell.style.display !== 'none')
  .map((cell) => {
    const box = cell.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  }))

const gridBox = (page: Page): Promise<Box> => page.evaluate(() => {
  const box = document.querySelector('#ws .candl-ws-grid')!.getBoundingClientRect()
  return { x: box.x, y: box.y, width: box.width, height: box.height }
})

/** The layer of bars that shows (the active chart's): its market's ticker in the top bar. */
const shownTicker = (page: Page): Promise<string> => page.evaluate(() =>
  document.querySelector<HTMLElement>('#ws .candl-ws-chrome:not([hidden]) [data-item="symbol"]')?.textContent ?? '')

test.describe('a workspace', () => {
  test('each layout makes as many charts as it holds, each where the layout puts it', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ desktops: { storage: false }, logo: false }))
    for (const id of LAYOUT_IDS) {
      await page.evaluate((id) => window.ws.setLayout(id), id)
      const cells = await shownCells(page)
      const grid = await gridBox(page)
      expect(await page.evaluate(() => window.ws.charts().length), id).toBe(chartCount(id))
      const expected = layoutBoxes(id, grid.width, grid.height, 5)
      expect(cells, id).toHaveLength(expected.length)
      cells.forEach((cell, index) => {
        const want = expected[index]!
        for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(cell[key] - (key === 'x' ? grid.x + want.x : key === 'y' ? grid.y + want.y : want[key])), `${id} chart ${index} ${key}`).toBeLessThan(1.01)
      })
    }
    // Every chart draws: each has its canvas, sized to its cell.
    await page.evaluate(() => window.ws.setLayout('4'))
    await page.waitForTimeout(300)
    const canvases = await page.evaluate(() => [...document.querySelectorAll('#ws .candl-ws-cell')].map((cell) => (cell.querySelector('canvas')?.getBoundingClientRect().width ?? 0) > 100))
    expect(canvases).toEqual([true, true, true, true])
    expect(watch.errors).toEqual([])
  })

  test('a smaller layout keeps the charts it drops for when it grows, and the active chart stays on screen', async ({ page }) => {
    await openHarness(page, '?ws')
    const result = await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false }, logo: false })
      ws.setLayout('4')
      ws.charts()[2].setSymbol({ ticker: 'CCC' })
      ws.charts()[3].setSymbol({ ticker: 'DDD' })
      ws.setActiveChart(3)
      ws.setLayout('2h')
      const small = ws.charts().map((chart: any) => chart.getSymbol().ticker)
      const active = ws.activeChart().getSymbol().ticker
      ws.setLayout('4')
      return { small, active, back: ws.charts().map((chart: any) => chart.getSymbol().ticker) }
    })
    expect(result.small).toEqual(['AAA', 'DDD'])
    expect(result.active).toBe('DDD')
    expect(result.back.slice(0, 3)).toContain('CCC')
  })

  test('a chart coming back to a bigger layout keeps its market\'s drawings as they are now', async ({ page }) => {
    await openHarness(page, '?ws')
    const result = await page.evaluate(async (json) => {
      const ws = await window.makeWorkspace({ drawings: {}, desktops: { storage: false }, logo: false })
      ws.setLayout('4')
      await Promise.all(ws.charts().map((chart: any) => chart.ready()))
      await window.drawn(3)
      ws.setLayout('1')
      ws.activeChart().importDrawings(json)
      const before = ws.activeChart().getDrawings().length
      ws.setLayout('4')
      await window.drawn(3)
      return { before, after: ws.charts().map((chart: any) => chart.getDrawings().length) }
    }, trendLineJson('kept-line'))
    expect(result.before).toBe(1)
    expect(result.after[0]).toBe(1)
    expect(result.after.slice(1).every((count: number) => count === 1)).toBe(true)
  })

  test('dividers resize the charts beside them: by dragging, by the arrow keys; a double-click puts them back', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ desktops: { storage: false }, logo: false }).then((ws) => ws.setLayout('2h')))
    const before = await shownCells(page)
    const divider = page.locator('#ws .candl-ws-divider')
    await expect(divider).toHaveCount(1)
    await expect(divider).toHaveAttribute('role', 'separator')
    await expect(divider).toHaveAttribute('aria-orientation', 'vertical')
    const line = (await divider.boundingBox())!
    await page.mouse.move(line.x + line.width / 2, line.y + 200)
    await page.mouse.down()
    await page.mouse.move(line.x + line.width / 2 + 60, line.y + 200, { steps: 4 })
    await page.mouse.move(line.x + line.width / 2 + 120, line.y + 200, { steps: 4 })
    await page.mouse.up()
    const dragged = await shownCells(page)
    expect(dragged[0]!.width - before[0]!.width).toBeCloseTo(120, 0)
    expect(before[1]!.width - dragged[1]!.width).toBeCloseTo(120, 0)
    expect(await page.evaluate(() => window.ws.getState().desktops[0].sizes.cols.length)).toBe(2)
    await divider.focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Shift+ArrowLeft')
    const keyed = await shownCells(page)
    expect(dragged[0]!.width - keyed[0]!.width).toBeCloseTo(60, 0)
    await expect(divider).toBeFocused()
    await divider.dblclick()
    const reset = await shownCells(page)
    expect(reset[0]!.width).toBeCloseTo(before[0]!.width, 0)
    // A large chart beside a stack: the line across runs only beside the stack.
    await page.evaluate(() => window.ws.setLayout('3s'))
    const lines = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#ws .candl-ws-divider')].map((element) => [element.getAttribute('aria-orientation'), element.getBoundingClientRect().width]))
    const grid = await gridBox(page)
    expect(lines).toHaveLength(2)
    const across = lines.find(([orientation]) => orientation === 'horizontal')!
    expect(across[1] as number).toBeLessThan(grid.width / 2 + 5)
  })

  test('a press on a chart makes it the active one: its frame, and the top bar, sidebar and bars act on it', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true, drawings: { toolbar: true }, bottomBar: true, rightBar: true, desktops: { storage: false } })
      ws.setLayout('2h')
      ws.charts()[1].setSymbol({ ticker: 'BBB', pricePrecision: 2 })
      await ws.activeChart().ready()
    })
    await expect.poll(() => shownTicker(page)).toBe('AAA')
    const events: number[] = await page.evaluate(() => {
      const seen: number[] = []
      window.ws.on('activeChartChange', ({ index }: { index: number }) => seen.push(index))
      ;(window as unknown as { seen: number[] }).seen = seen
      return seen
    })
    expect(events).toEqual([])
    const cells = await shownCells(page)
    await page.mouse.click(cells[1]!.x + cells[1]!.width / 2, cells[1]!.y + cells[1]!.height / 2)
    expect(await page.evaluate(() => window.ws.charts().indexOf(window.ws.activeChart()))).toBe(1)
    expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen)).toEqual([1])
    await expect.poll(() => shownTicker(page)).toBe('BBB')
    expect(await page.evaluate(() => [...document.querySelectorAll('#ws .candl-ws-cell')].map((cell) => cell.classList.contains('is-active')))).toEqual([false, true])
    // Only one top bar, one sidebar, one bottom bar and one right bar show.
    for (const selector of ['.candl-topbar', '.candl-toolbar', '.candl-bottombar', '.candl-rightbar']) {
      const all = await page.evaluate((selector) => document.querySelectorAll(`#ws ${selector}`).length, selector)
      const shown = await page.evaluate((selector) => [...document.querySelectorAll<HTMLElement>(`#ws ${selector}`)].filter((element) => element.getClientRects().length > 0).length, selector)
      expect([all, shown], selector).toEqual([2, 1])
    }
    // The time frame menu changes the active chart only.
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="periods"]')
    await page.click('#ws .candl-pop-periods:not([hidden]) [data-key="p-5minute"]')
    const periods = await page.evaluate(() => window.ws.charts().map((chart: any) => `${chart.getPeriod().span}${chart.getPeriod().type}`))
    expect(periods).toEqual(['1minute', '5minute'])
    // Tab moves between the charts, as on candl.live.
    await page.focus('#ws .candl-ws-cell.is-active')
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => window.ws.charts().indexOf(window.ws.activeChart()))).toBe(0)
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => window.ws.charts().indexOf(window.ws.activeChart()))).toBe(1)
    expect(watch.errors).toEqual([])
  })

  test('a drawing tool picked on one chart draws on the chart pressed next', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ drawings: { toolbar: true }, desktops: { storage: false } })
      ws.setLayout('2h')
      // Another market: a market's drawings show on every chart of it, as on candl.live.
      ws.charts()[1].setSymbol({ ticker: 'BBB', pricePrecision: 2 })
      await Promise.all(ws.charts().map((chart: any) => chart.ready()))
      await window.drawn(3)
      ws.activeChart().setDrawingTool('horizontal-line')
    })
    const cells = await shownCells(page)
    await page.mouse.click(cells[1]!.x + cells[1]!.width / 3, cells[1]!.y + cells[1]!.height / 2)
    await expect.poll(() => page.evaluate(() => window.ws.charts()[1].getDrawings().length)).toBe(1)
    expect(await page.evaluate(() => window.ws.charts()[0].getDrawings().length)).toBe(0)
  })

  test('symbol and interval sync: off, each chart its own; on, one chart\'s change goes to all', async ({ page }) => {
    await openHarness(page, '?ws')
    const result = await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false }, logo: false })
      ws.setLayout('3h')
      const tickers = () => ws.charts().map((chart: any) => chart.getSymbol().ticker).join(',')
      const periods = () => ws.charts().map((chart: any) => chart.getPeriod().span + chart.getPeriod().type).join(',')
      const out: Record<string, string> = {}
      ws.charts()[1].setSymbol({ ticker: 'BBB' })
      out.off = tickers()
      ws.setActiveChart(1)
      ws.setSync({ symbol: true })
      out.turnedOn = tickers()
      ws.charts()[2].setSymbol({ ticker: 'CCC' })
      out.followed = tickers()
      ws.charts()[0].setPeriod({ span: 1, type: 'hour' })
      out.periodOff = periods()
      ws.setSync({ interval: true })
      out.periodOn = periods()
      ws.charts()[2].setPeriod({ span: 5, type: 'minute' })
      out.periodFollowed = periods()
      ws.setSync({ symbol: false, interval: false })
      ws.charts()[0].setSymbol({ ticker: 'ZZZ' })
      out.offAgain = tickers()
      out.events = String(ws.getSync().symbol)
      return out
    })
    expect(result.off).toBe('AAA,BBB,AAA')
    expect(result.turnedOn).toBe('BBB,BBB,BBB')
    expect(result.followed).toBe('CCC,CCC,CCC')
    expect(result.periodOff).toBe('1hour,1minute,1minute')
    expect(result.periodOn).toBe('1minute,1minute,1minute')
    expect(result.periodFollowed).toBe('5minute,5minute,5minute')
    expect(result.offAgain).toBe('ZZZ,CCC,CCC')
  })

  test('the layout menu: its sync switches and layouts by keyboard, and its button shows the layout', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ topBar: true, desktops: { storage: false } }))
    const button = page.locator('#ws .candl-ws-chrome:not([hidden]) [data-item="layout"]')
    await expect(button).toHaveAttribute('aria-haspopup', 'menu')
    await expect(button).toHaveAttribute('aria-label', 'Chart layout: Single chart')
    expect(watch.chunks()).not.toContain('workspace-menus')
    await button.click()
    await expect(page.locator('#ws .candl-pop-layouts')).toBeVisible()
    expect(watch.chunks()).toContain('workspace-menus')
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#ws .candl-pop-layouts [role="menuitemradio"][aria-checked="true"]')).toHaveAttribute('data-layout', '1')
    expect(await page.locator('#ws .candl-pop-layouts [role="menuitemradio"]').count()).toBe(42)
    // Down from the current layout to Two side by side, Enter picks it and the menu closes.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('2h')
    await expect(page.locator('#ws .candl-pop-layouts')).toBeHidden()
    await expect(button).toBeFocused()
    await expect(button).toHaveAttribute('aria-label', 'Chart layout: Two side by side')
    // The sync switches stay open and say their state.
    await button.click()
    const symbol = page.locator('#ws .candl-pop-layouts [data-sync="symbol"]')
    await expect(symbol).toHaveAttribute('role', 'menuitemcheckbox')
    await symbol.click()
    await expect(symbol).toHaveAttribute('aria-checked', 'true')
    expect(await page.evaluate(() => window.ws.getSync().symbol)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('#ws .candl-pop-layouts')).toBeHidden()
    expect(watch.errors).toEqual([])
  })

  test('crosshair sync shows the hovered chart\'s time on the others, its price only on the same market', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false }, logo: false })
      ws.setLayout('3h')
      ws.charts()[2].setSymbol({ ticker: 'CCC' })
      await window.drawn(4)
    })
    const ghosts = (): Promise<Array<{ time: number; price: number | null } | null>> => page.evaluate(() => window.ws.slots.map((slot: any) => slot.chrome.host.crosshair.ghost))
    const cells = await shownCells(page)
    await page.mouse.move(cells[0]!.x + cells[0]!.width / 2, cells[0]!.y + cells[0]!.height / 2)
    await page.waitForTimeout(100)
    expect(await ghosts()).toEqual([null, null, null])
    await page.evaluate(() => window.ws.setSync({ crosshair: true }))
    await page.mouse.move(cells[0]!.x + cells[0]!.width / 2 + 10, cells[0]!.y + cells[0]!.height / 2)
    await expect.poll(async () => (await ghosts())[1]?.time ?? null).not.toBeNull()
    const [, same, other] = await ghosts()
    expect(typeof same!.price).toBe('number')
    expect(other!.price).toBeNull()
    expect(other!.time).toBe(same!.time)
    // The ghost is drawn: chart 1's and chart 2's canvases change when it comes and goes.
    const shot = (index: number): Promise<Buffer> => page.screenshot({ clip: { x: cells[index]!.x + 10, y: cells[index]!.y + 30, width: cells[index]!.width - 90, height: cells[index]!.height - 60 } })
    const withGhost = [await shot(1), await shot(2)]
    await page.evaluate(() => window.ws.setSync({ crosshair: false }))
    await window_frames(page)
    expect((await shot(1)).equals(withGhost[0]!)).toBe(false)
    expect((await shot(2)).equals(withGhost[1]!)).toBe(false)
    await page.evaluate(() => window.ws.setSync({ crosshair: true }))
    await page.mouse.move(cells[0]!.x + cells[0]!.width / 2 + 12, cells[0]!.y + cells[0]!.height / 2)
    await expect.poll(async () => (await ghosts())[1]?.time ?? null).not.toBeNull()
    // Leaving the chart (into the gap beside it) takes them away; turning the sync off too.
    await page.mouse.move(cells[0]!.x + cells[0]!.width + 2, cells[0]!.y + cells[0]!.height / 2)
    await expect.poll(async () => (await ghosts()).every((ghost) => ghost === null)).toBe(true)
    await page.mouse.move(cells[0]!.x + cells[0]!.width / 2, cells[0]!.y + cells[0]!.height / 2)
    await page.evaluate(() => window.ws.setSync({ crosshair: false }))
    expect(await ghosts()).toEqual([null, null, null])
  })

  test('time and date range sync move the other charts with the one being scrolled', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false }, logo: false })
      ws.setLayout('2h')
      await window.drawn(6)
      ws.setSync({ dateRange: true })
    })
    const cells = await shownCells(page)
    await page.mouse.move(cells[0]!.x + cells[0]!.width / 2, cells[0]!.y + cells[0]!.height / 2)
    await page.mouse.wheel(0, -400)
    await page.waitForTimeout(300)
    const [a, b] = await page.evaluate(() => window.ws.charts().map((chart: any) => chart.getVisibleRange()))
    expect(Math.abs(a.from - b.from)).toBeLessThan(60_001)
    expect(Math.abs(a.to - b.to)).toBeLessThan(60_001)
  })

  test('maximize: the active chart fills the grid, by call, by Alt+Enter and from the menu; restore puts the layout back', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true, desktops: { storage: false } })
      ws.setLayout('4')
      ws.setActiveChart(2)
    })
    const grid = await gridBox(page)
    const changes: unknown[] = []
    await page.exposeFunction('noteLayout', (event: unknown) => changes.push(event))
    await page.evaluate(() => window.ws.on('layoutChange', (event: unknown) => (window as unknown as { noteLayout(event: unknown): void }).noteLayout(event)))
    await page.evaluate(() => window.ws.setMaximized(true))
    let cells = await shownCells(page)
    expect(cells).toHaveLength(1)
    expect(cells[0]!.width).toBeCloseTo(grid.width, 0)
    expect(await page.evaluate(() => document.querySelector('#ws .candl-ws-cell.is-active') === [...document.querySelectorAll('#ws .candl-ws-cell')][2])).toBe(true)
    expect(await page.locator('#ws .candl-ws-divider').count()).toBe(0)
    await page.focus('#ws .candl-ws-cell.is-active')
    await page.keyboard.press('Alt+Enter')
    expect(await shownCells(page)).toHaveLength(4)
    await page.keyboard.press('Alt+Enter')
    expect(await shownCells(page)).toHaveLength(1)
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="layout"]')
    const item = page.locator('#ws .candl-pop-layouts [data-maximize]')
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await item.click()
    cells = await shownCells(page)
    expect(cells).toHaveLength(4)
    expect(await page.evaluate(() => window.ws.isMaximized())).toBe(false)
    await expect.poll(() => changes.length).toBe(4)
    expect(changes.at(-1)).toEqual({ layout: '4', maximized: false })
  })

  test('on a phone: at most three charts, stacked; the menu offers one, two or three', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    const watch = await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ topBar: true, desktops: { storage: false } }).then((ws) => ws.setLayout('4')))
    const cells = await shownCells(page)
    expect(cells).toHaveLength(3)
    expect(cells.every((cell) => Math.abs(cell.x - cells[0]!.x) < 1)).toBe(true)
    expect(cells[1]!.y).toBeGreaterThan(cells[0]!.y + cells[0]!.height)
    expect(await page.locator('#ws .candl-ws-divider').count()).toBe(0)
    await page.evaluate(() => window.ws.setActiveChart(3))
    expect(await page.evaluate(() => window.ws.charts().indexOf(window.ws.activeChart()))).toBe(0)
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="layout"]')
    const tiles = page.locator('#ws .candl-pop-layouts [data-layout]')
    await expect(tiles).toHaveCount(3)
    expect(await tiles.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-layout')))).toEqual(['1', '2v', '3v'])
    await expect(page.locator('#ws .candl-pop-layouts')).toHaveClass(/is-sheet/)
    await page.click('#ws .candl-pop-layouts [data-layout="2v"]')
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('2v')
    expect(await shownCells(page)).toHaveLength(2)
    expect(watch.errors).toEqual([])
  })

  test('fetches its own chunk only when used; the menus\' only when one opens; a plain chart neither', async ({ page }) => {
    const plain = await openHarness(page)
    await page.evaluate(() => window.makeChart('chart', { options: { topBar: true } }).ready())
    expect(plain.chunks()).not.toContain('workspace')
    const watch = await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ desktops: { storage: false } }))
    expect(watch.chunks()).toContain('workspace')
    expect(watch.chunks()).not.toContain('workspace-menus')
    expect(await page.evaluate(() => window.lib.initWorkspace('nothing-here'))).toBeNull()
  })
})
