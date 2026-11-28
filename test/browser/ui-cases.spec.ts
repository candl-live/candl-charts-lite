import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// CandL's own cases for the Layers panel, the top bar, the menus and windows, and loading,
// as the package has them: through the public API and the parts a page sees.

/** Where things are on the chart, in page px: a point at `fx`, `fy` of the plot. */
const plotPoint = (page: Page, fx: number, fy: number): Promise<[number, number]> => page.evaluate(([fx, fy]) => {
  const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
  const frame = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number; plotTop: number; plotHeight: number } } }).surface.getFrame()
  return [box.left + frame.plotWidth * fx, box.top + frame.plotTop + frame.plotHeight * fy] as [number, number]
}, [fx, fy])

async function chartWith(page: Page, options: Record<string, unknown> = {}, more: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async ({ options, more }) => {
    window.makeChart('chart', { options: { drawings: {}, ...options }, ...more })
    await window.chart.ready()
    await window.settled()
  }, { options, more })
}

/** A horizontal line placed with a click at `fy` of the plot's height. */
async function horizontalLine(page: Page, fy: number): Promise<string> {
  const before = await page.evaluate(() => window.chart.getDrawings().length as number)
  await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
  const [x, y] = await plotPoint(page, 0.5, fy)
  await page.mouse.click(x, y)
  await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(before + 1)
  await frames(page)
  return page.evaluate(() => window.chart.getDrawings().at(-1).id as string)
}

const layers = (page: Page) => page.getByRole('region', { name: 'Object tree' })
const drawingRow = (page: Page, id: string) => layers(page).locator(`[data-kind="drawing"][data-id="${id}"]`)
const drawingOf = (page: Page, id: string) => page.evaluate((id) => window.chart.getDrawings().find((drawing: { id: string }) => drawing.id === id), id)

test.describe('the Layers panel', () => {
  test('a press on the chart and a press on the row select the same drawing', async ({ page }) => {
    await chartWith(page, { rightBar: { open: 'layers' } })
    const id = await horizontalLine(page, 0.4)
    const row = drawingRow(page, id)
    // Placing it selects it, on the chart and in the list.
    await expect(row).toHaveAttribute('aria-selected', 'true')
    const [x, y] = await plotPoint(page, 0.3, 0.85)
    await page.mouse.click(x, y)
    await expect(row).toHaveAttribute('aria-selected', 'false')
    await row.locator('.candl-layers-name').click()
    await expect(row).toHaveAttribute('aria-selected', 'true')
    expect(await page.evaluate(() => (window.chart as unknown as { drawings: { getSelectedIds(): string[] } }).drawings.getSelectedIds())).toEqual([id])
  })

  test('hiding and locking from a row are kept with the drawing, and undone and redone like any other edit', async ({ page }) => {
    await chartWith(page, { rightBar: { open: 'layers' } })
    const id = await horizontalLine(page, 0.4)
    const [x, y] = await plotPoint(page, 0.3, 0.85)
    await page.mouse.click(x, y)
    const row = drawingRow(page, id)
    await row.hover()
    await row.getByRole('button', { name: 'Hide' }).click()
    await drawingRow(page, id).getByRole('button', { name: 'Lock' }).click()
    await expect.poll(() => drawingOf(page, id)).toMatchObject({ visible: false, locked: true })
    // Kept with the drawing: what exportDrawings gives says so.
    const saved = await page.evaluate((id) => (JSON.parse(window.chart.exportDrawings()) as Array<{ id: string; hidden?: boolean; locked?: boolean }>).find((drawing) => drawing.id === id), id)
    expect(saved).toMatchObject({ hidden: true, locked: true })
    // The chart's keys: the lock is taken back first, then the hiding, and put back again.
    await page.mouse.click(x, y)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawingOf(page, id)).toMatchObject({ visible: false, locked: false })
    await expect(drawingRow(page, id)).toHaveClass(/is-hidden/)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawingOf(page, id)).toMatchObject({ visible: true })
    await expect(drawingRow(page, id)).not.toHaveClass(/is-hidden/)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => drawingOf(page, id)).toMatchObject({ visible: false })
  })

  test('a drawing hidden while selected is let go: Delete leaves it alone', async ({ page }) => {
    await chartWith(page, { rightBar: { open: 'layers' } })
    const id = await horizontalLine(page, 0.4)
    const [x, y] = await plotPoint(page, 0.3, 0.85)
    await page.mouse.click(x, y)
    const row = drawingRow(page, id)
    await row.locator('.candl-layers-name').click()
    await expect(row).toHaveAttribute('aria-selected', 'true')
    await row.hover()
    await row.getByRole('button', { name: 'Hide' }).click()
    await expect(drawingRow(page, id)).toHaveAttribute('aria-selected', 'false')
    // The chart's keys, with the chart in focus.
    await page.evaluate(() => (document.querySelector('#chart') as HTMLElement).focus())
    await page.locator('#chart').dispatchEvent('keydown', { key: 'Backspace' })
    await page.locator('#chart').dispatchEvent('keydown', { key: 'Delete' })
    expect(await page.evaluate(() => window.chart.getDrawings().map((drawing: { id: string }) => drawing.id))).toEqual([id])
  })

  test('in a multi-selection, the drawing right-clicked is the one its menu acts on, and the others stay picked', async ({ page }) => {
    await chartWith(page)
    const first = await horizontalLine(page, 0.3)
    await page.keyboard.press('Escape')
    const second = await horizontalLine(page, 0.6)
    await page.keyboard.press('Escape')
    const [x1, y1] = await plotPoint(page, 0.3, 0.3)
    const [x2, y2] = await plotPoint(page, 0.3, 0.6)
    // ⌘ (Ctrl) and a click adds a drawing to the selection (Shift with the crosshair measures).
    await page.mouse.click(x1, y1)
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.click(x2, y2)
    await page.keyboard.up('ControlOrMeta')
    const selection = () => page.evaluate(() => (window.chart as unknown as { drawings: { getSelectedIds(): string[] } }).drawings.getSelectedIds())
    await expect.poll(async () => (await selection()).length).toBe(2)
    await page.mouse.click(x2 + 80, y2, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Drawing' })).toBeVisible()
    const picked = await selection()
    expect(picked).toHaveLength(2)
    expect(picked[0]).toBe(second)
    expect(picked).toContain(first)
  })

  test('Clone in a drawing\'s menu makes a copy with the next number, and the list shows it', async ({ page }) => {
    await chartWith(page, { rightBar: { open: 'layers' } })
    await horizontalLine(page, 0.4)
    const [x, y] = await plotPoint(page, 0.3, 0.4)
    await page.mouse.click(x, y, { button: 'right' })
    await page.getByRole('menuitem', { name: 'Clone' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().map((drawing: { name: string }) => drawing.name))).toEqual(['Horizontal Line 1', 'Horizontal Line 2'])
    await expect(layers(page).locator('[data-kind="drawing"] .candl-layers-name')).toHaveText(['Horizontal Line 2', 'Horizontal Line 1'])
  })

  test('an indicator\'s row keeps up with its label when its inputs change', async ({ page }) => {
    await chartWith(page, { rightBar: { open: 'layers' } })
    const id = await page.evaluate(() => window.chart.createIndicator('MA') as string)
    const name = layers(page).locator(`[data-kind="indicator"][data-id="${id}"] .candl-layers-name`)
    await expect(name).toHaveText(/^MA \d+$/)
    await page.evaluate((id) => {
      const indicator = window.chart.getIndicators().find((entry: { id: string }) => entry.id === id)
      const first = Object.keys(indicator.params)[0]
      window.chart.updateIndicator(id, { params: { [first]: 30 } })
    }, id)
    await expect(name).toHaveText('MA 30')
  })

  test.fixme('a row is renamed in place; Escape cancels the rename', () => {
    // The package's Layers panel names a drawing by its tool and number; it has no rename.
  })
  test.fixme('drawings are grouped, renamed as a group, moved into and out of groups, and ungrouped', () => {
    // The package's Layers panel has no groups.
  })
  test.fixme('dragging a row, or its right-click menu, changes the drawing order; panes and indicators reorder from the list', () => {
    // The package's Layers panel has no drag or menu of its own; the order is the drawing menu's Visual order.
  })
  test.fixme('a filter box keeps the rows whose names hold the text, with a count; × and Escape clear it', () => {
    // The package's Layers panel has no filter.
  })
  test.fixme('each row shows a hint: a line\'s price, a trend line\'s first date, a note\'s first words, a position\'s levels', () => {
    // The package's Layers panel shows names only.
  })
  test.fixme('a data window reads the bar and the indicators under the crosshair', () => {
    // The package has no data window; the legend reads the bar.
  })
  test.fixme('undo brings back a removed indicator, with its pane\'s drawings, in one order with the drawings\' steps', () => {
    // The package's undo covers the drawings only (undoDrawing); indicator removals aren't steps.
  })
  test.fixme('removing an indicator with drawings on its pane asks first', () => {
    // The package removes an indicator, and its pane's drawings, at once.
  })
})

test.describe('the top bar\'s menus and the keyboard', () => {
  test('the chart type menu opened with Enter has the focus in it, the arrows go round it, and Escape gives the focus back', async ({ page }) => {
    await chartWith(page, { topBar: true })
    const button = page.getByRole('button', { name: /^Chart type/ })
    await button.focus()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu', { name: 'Chart type' })
    await expect(menu).toBeVisible()
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]'))).toBe(true)
    const items = menu.getByRole('menuitemradio')
    const count = await items.count()
    expect(count).toBeGreaterThan(2)
    await page.keyboard.press('Home')
    await expect(items.first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(items.nth(1)).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect(items.last()).toBeFocused()
    await page.keyboard.press('End')
    await expect(items.last()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(button).toBeFocused()
  })

  test('a menu opened with the mouse takes the keyboard too: the focus is on its current item, and the arrows move it', async ({ page }) => {
    await chartWith(page, { topBar: true })
    await page.getByRole('button', { name: /^Time frame/ }).click()
    const menu = page.getByRole('menu', { name: 'Time frame' })
    await expect(menu).toBeVisible()
    // Opened by a click, the focus is already in it (on the period in use), so no Tab is needed to reach it.
    await expect(menu.getByRole('menuitemradio', { name: '1 minute' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="menu"]'))).toBe(true)
    await expect(menu.getByRole('menuitemradio', { name: '1 minute' })).not.toBeFocused()
  })

  for (const width of [600, 800, 1200]) {
    test(`at ${width} px the top bar's buttons don't overlap and each opens its own menu`, async ({ page }) => {
      await page.setViewportSize({ width, height: 600 })
      await chartWith(page, { topBar: true })
      await page.evaluate(() => window.chart.setSymbol({ ticker: '1000SHIBUSDT', name: 'A long market name' }))
      const overlaps = await page.evaluate(() => {
        const shown = [...document.querySelectorAll<HTMLElement>('.candl-topbar [data-item]')].filter((element) => element.getClientRects().length > 0)
        const boxes = shown.map((element) => ({ name: element.dataset.item ?? '', box: element.getBoundingClientRect() }))
        const out: string[] = []
        for (const [i, a] of boxes.entries()) {
          if (a.box.right > innerWidth + 0.5) out.push(`${a.name} off the window`)
          for (const b of boxes.slice(i + 1)) if (a.box.right > b.box.left + 0.5 && b.box.right > a.box.left + 0.5) out.push(`${a.name} × ${b.name}`)
        }
        return out
      })
      expect(overlaps).toEqual([])
      for (const [item, opened] of [['periods', 'menu'], ['chartType', 'menu'], ['indicators', 'dialog']] as const) {
        const trigger = page.locator(`.candl-topbar [data-item="${item}"]`)
        await trigger.click()
        await expect(page.locator(`[role="${opened}"]:visible`)).toHaveCount(1)
        await page.keyboard.press('Escape')
        await expect(page.locator(`[role="${opened}"]:visible`)).toHaveCount(0)
      }
    })
  }

  test('Indicators reads as big as the market, and only the market is bold', async ({ page }) => {
    await chartWith(page, { topBar: true })
    const market = page.locator('.candl-topbar [data-item="symbol"] strong')
    const indicators = page.locator('.candl-topbar [data-item="indicators"]')
    const style = (locator: typeof market) => locator.evaluate((element) => ({ size: getComputedStyle(element).fontSize, weight: Number(getComputedStyle(element).fontWeight) }))
    const [m, i] = [await style(market), await style(indicators)]
    expect(i.size).toBe(m.size)
    expect(m.weight).toBeGreaterThanOrEqual(600)
    expect(i.weight).toBeLessThan(600)
  })
})

test.describe('one set of parts for menus and windows', () => {
  test('in the chart\'s menu every row\'s words start at the same place, and every row is 32 tall', async ({ page }) => {
    await chartWith(page)
    const [x, y] = await plotPoint(page, 0.45, 0.3)
    await page.mouse.click(x, y, { button: 'right' })
    const rows = page.locator('.candl-cmenu[data-menu-depth="0"] > .candl-cmenu-item')
    await expect(rows.first()).toBeVisible()
    expect(await rows.count()).toBeGreaterThan(5)
    const starts = await rows.locator('.candl-cmenu-label').evaluateAll((labels) => labels.map((label) => {
      const range = document.createRange()
      range.selectNodeContents(label)
      return Math.round(range.getBoundingClientRect().left)
    }))
    expect(new Set(starts).size).toBe(1)
    const heights = await rows.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height))
    expect(new Set(heights)).toEqual(new Set([32]))
  })

  test('the time frame list has no title bar of its own', async ({ page }) => {
    await chartWith(page, { topBar: true })
    await page.getByRole('button', { name: /^Time frame/ }).click()
    const menu = page.getByRole('menu', { name: 'Time frame' })
    await expect(menu).toBeVisible()
    await expect(menu.locator('h1, h2, h3, [aria-label="Close"], [data-dialog-close]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  })

  /** Chart settings open, and its Timezone list. */
  async function timeZones(page: Page) {
    await chartWith(page)
    await page.evaluate(() => window.chart.openChartSettings())
    // On the Symbol tab, the one it opens on.
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toBeVisible()
    await page.locator('[data-choice="timezone"]').click()
    const menu = page.getByRole('menu', { name: 'Timezone' })
    await expect(menu).toBeVisible()
    return menu
  }

  test('the time zone list has a search box: typing finds a city, Enter takes it', async ({ page }) => {
    const menu = await timeZones(page)
    const rows = menu.locator('.candl-cmenu-item:visible')
    expect(await rows.count()).toBeGreaterThan(20)
    // It opens on the zone in use; typing goes to the box from there.
    await page.keyboard.type('tokyo')
    await expect(menu.getByRole('searchbox')).toHaveValue('tokyo')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Tokyo')
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    await expect(page.locator('[data-choice="timezone"]')).toContainText('Tokyo')
  })

  test('in the time zone list nothing found says so, and clearing the box brings the list back', async ({ page }) => {
    const menu = await timeZones(page)
    const box = menu.getByRole('searchbox')
    await expect(box).toBeVisible()
    await box.fill('zzqq')
    await expect(menu.locator('.candl-cmenu-item:visible')).toHaveCount(0)
    await expect(menu.locator('.candl-cmenu-empty')).toBeVisible()
    await box.fill('')
    expect(await menu.locator('.candl-cmenu-item:visible').count()).toBeGreaterThan(20)
    await expect(menu.locator('.candl-cmenu-empty')).toBeHidden()
  })

  test('a tick box is an empty outline when off and the accent when on; the window\'s title, its main button and Cancel', async ({ page }) => {
    await chartWith(page)
    await page.evaluate(() => window.chart.openChartSettings())
    const settings = page.getByRole('dialog', { name: 'Chart settings' })
    await expect(settings).toBeVisible()
    const accent = await settings.evaluate((element) => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--cb-accent)'
      element.appendChild(probe)
      const colour = getComputedStyle(probe).color
      probe.remove()
      return colour
    })
    const style = (selector: string, property: string) => settings.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)
    // The Canvas tab has switches on and off.
    await settings.getByRole('tab', { name: 'Canvas' }).click()
    expect(await style('input[type="checkbox"]:not(:checked)', 'background-color')).toBe('rgba(0, 0, 0, 0)')
    expect(await style('input[type="checkbox"]:checked', 'background-color')).toBe(accent)
    // One title: 16, medium.
    expect(await style('.candl-window-head strong', 'font-size')).toBe('16px')
    expect(await style('.candl-window-head strong', 'font-weight')).toBe('500')
    const ok = settings.getByRole('button', { name: 'Ok', exact: true })
    const cancel = settings.getByRole('button', { name: 'Cancel', exact: true })
    expect(await ok.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(accent)
    expect((await ok.boundingBox())!.height).toBe(32)
    expect((await cancel.boundingBox())!.height).toBe(32)
    expect(await cancel.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(accent)
  })

  test('Go to: the windows\' title, the same main button', async ({ page }) => {
    await chartWith(page, { bottomBar: { goTo: true } })
    await page.locator('.candl-bottombar [data-goto]').click()
    const dialog = page.getByRole('dialog', { name: 'Go to' })
    await expect(dialog).toBeVisible()
    const accent = await dialog.evaluate((element) => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--cb-accent)'
      element.appendChild(probe)
      const colour = getComputedStyle(probe).color
      probe.remove()
      return colour
    })
    expect(await dialog.locator('h3').evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px')
    const main = dialog.locator(':scope > button')
    expect(await main.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(accent)
    expect((await main.boundingBox())!.height).toBe(32)
  })

  test.fixme('resting the pointer on a button shows the chart\'s own tooltip beside it, which a press puts away', () => {
    // The package's buttons use the browser's own tooltip (their title).
  })
})

test.describe('long histories', () => {
  for (const [type, step] of [['minute', 60_000], ['day', 86_400_000]] as const) {
    test(`a ${type} chart goes back past 20,000 bars by scrolling to its left edge`, async ({ page }) => {
      await openHarness(page)
      const total = await page.evaluate(async ({ type, step }) => {
        const TOTAL = 26_000
        const PAGE = 5_000
        const end = Date.UTC(2026, 10, 27)
        const all = Array.from({ length: TOTAL }, (_, i) => {
          const open = 100 + Math.sin(i / 40) * 5
          return { timestamp: end - (TOTAL - 1 - i) * step, open, high: open + 1, low: open - 1, close: open + 0.5, volume: 10 }
        })
        const chart = window.makeChart('chart', {
          loader: {
            getBars: ({ type: kind, timestamp, callback }: { type: string; timestamp?: number; callback: (bars: unknown[], more: boolean) => void }) => {
              if (kind === 'init') return callback(all.slice(-PAGE), true)
              if (kind !== 'backward') return callback([], false)
              const before = all.filter((bar) => bar.timestamp < (timestamp as number))
              callback(before.slice(-PAGE), before.length > PAGE)
            },
          },
        })
        chart.setPeriod({ span: 1, type })
        await window.settled()
        for (let tries = 0; tries < 40 && chart.getDataList().length < TOTAL; tries++) {
          chart.scrollToTime(chart.getDataList()[0].timestamp)
          await new Promise((resolve) => setTimeout(resolve, 150))
        }
        return chart.getDataList().length
      }, { type, step })
      expect(total).toBe(26_000)
    })
  }

  test.fixme('a chart left open for days lets go of its oldest bars, never any near the view, and loads them again when taken back', () => {
    // The package keeps every bar it was given; it has no ceiling to let bars go at.
  })
})

test.describe('the most indicators a chart carries', () => {
  // The package sets no limit on a chart's indicators: enforcing one doesn't fit the core's size budget.
  test.fixme('a chart with 24 takes a 25th; with 25 it says so instead of taking a 26th', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      window.makeChart('chart')
      await window.chart.ready()
      await window.settled()
      const ids: Array<string | null> = []
      for (let i = 0; i < 25; i++) ids.push(window.chart.createIndicator('MA', { params: { length: 5 + i } }))
      const twentySixth = window.chart.createIndicator('MA', { params: { length: 40 } })
      return { taken: ids.filter(Boolean).length, twentySixth, count: window.chart.getIndicators().length }
    })
    expect(result.taken).toBe(25)
    expect(result.twentySixth).toBeNull()
    expect(result.count).toBe(25)
    expect(watch.warnings.join('\n')).toContain('A chart can have up to 25 indicators. Remove one to add another.')
  })
})
