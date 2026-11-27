import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// The bars round the chart together: the top bar, the drawing sidebar, the bottom bar
// (ranges, Go to, the clock) and the right bar with its Layers panel.

const DAY = 86_400_000

/** A chart with every bar, on a loader that answers any period with bars of that length (and counts what it is asked). */
async function chartWithBars(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    const lengths: Record<string, number> = { minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_592_000_000 }
    const asked: string[] = []
    ;(window as unknown as { asked: string[] }).asked = asked
    const end = Date.UTC(2026, 10, 27, 15)
    window.makeChart('chart', {
      options: { topBar: true, bottomBar: true, rightBar: true, drawings: { toolbar: true }, ...options },
      loader: {
        getBars: ({ type, period, callback }: { type: string; period: { span: number; type: string }; callback: (bars: unknown[], more: boolean) => void }) => {
          asked.push(`${type} ${period.span}${period.type}`)
          if (type !== 'init') return callback([], false)
          const step = period.span * lengths[period.type]
          // Enough for each range; the chart zooms out only so far, so fewer of the long bars.
          const count = ({ minute: 3000, hour: 3000, day: 2000, week: 300, month: 100 } as Record<string, number>)[period.type]
          const bars = Array.from({ length: count }, (_, i) => {
            const open = 100 + Math.sin(i / 30) * 5
            return { timestamp: end - (count - 1 - i) * step, open, high: open + 1, low: open - 1, close: open + 0.5, volume: 10 }
          })
          callback(bars, false)
        },
      },
    })
    await window.chart.ready()
    await window.settled()
  }, options)
}

const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => {
  const rect = element.getBoundingClientRect()
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom, right: rect.right }
})

test.describe('the bars round the chart', () => {
  test('lay out as in the app: the top bar 4 px in, the sidebar panel 4 px from the chart, the bottom bar under it, the right rail beside it', async ({ page }) => {
    await chartWithBars(page)
    const container = await box(page, '#chart')
    const top = await box(page, '.candl-topbar')
    expect(top).toMatchObject({ y: container.y, height: 44 })
    const panel = await box(page, '.candl-toolbar-panel')
    expect(panel.x - container.x).toBe(4)
    expect(panel.y - container.y).toBe(48)
    expect(panel.width).toBe(40)
    const bottom = await box(page, '.candl-bottombar')
    expect(bottom.bottom).toBe(container.bottom)
    expect(bottom.height).toBe(36)
    const rail = await box(page, '.candl-rightrail')
    expect(container.right - rail.right).toBe(4)
    expect(rail.width).toBe(40)
    // The chart draws inside the bars, and under the floating sidebar: from the container's left edge.
    const chart = await box(page, '.candl-chart')
    expect(chart).toMatchObject({ x: container.x, y: container.y + 44 })
    expect(chart.bottom).toBe(container.bottom - 36)
    expect(chart.right).toBe(container.right - 48)
    // The bars' look: their ground, a separator 16 px tall, the 24 px icons.
    const colors = await page.evaluate(() => ({
      bar: getComputedStyle(document.querySelector('.candl-topbar') as Element, '::before').backgroundColor,
      panel: getComputedStyle(document.querySelector('.candl-toolbar-panel') as Element).backgroundColor,
      sep: (document.querySelector('.candl-topbar-sep') as HTMLElement).getBoundingClientRect().height,
      icon: (document.querySelector('.candl-topbar svg') as SVGElement).getBoundingClientRect().width,
    }))
    expect(colors).toEqual({ bar: 'rgb(255, 255, 255)', panel: 'rgb(255, 255, 255)', sep: 16, icon: 24 })
    await page.evaluate(() => window.chart.setTheme('dark'))
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.candl-toolbar-panel') as Element).backgroundColor)).toBe('rgb(31, 31, 31)')
  })

  test('the chart draws under the sidebar: the first bar can sit under it, the legend and logo start past it, the strip beside it still pans', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 })
    await chartWithBars(page)
    const container = await box(page, '#chart')
    const panel = await box(page, '.candl-toolbar-panel')
    // Chart x 0 is the container's left edge: a bar scrolled there is drawn under the panel.
    const canvas = await box(page, '.candl-chart canvas')
    expect(canvas.x).toBe(container.x)
    const atEdge = await page.evaluate(() => {
      const chart = window.chart
      const bars = chart.getDataList()
      const range = chart.getVisibleRange()!
      const step = bars[1].timestamp - bars[0].timestamp
      // The view's left edge at a bar's time: that bar is at x 0, under the panel.
      const from = bars[bars.length - 200].timestamp
      chart.setVisibleRange({ from, to: from + (range.to - range.from) })
      return { from, step }
    })
    await frames(page, 4)
    const left = await page.evaluate(() => window.chart.getVisibleRange()!.from)
    expect(Math.abs(left - atEdge.from)).toBeLessThanOrEqual(atEdge.step)
    // The legend starts past the panel (candl.live: 8 px past its right edge), and so does the logo.
    const inset = await page.evaluate(() => (window.chart as unknown as { chrome: { host: { crosshair: { inset: number } } } }).chrome.host.crosshair.inset)
    expect(inset).toBe(panel.right - container.x + 8)
    const logo = await box(page, '.candl-logo')
    expect(logo.x - container.x).toBe(58)
    // A press on the panel is the panel's: the chart doesn't move.
    const before = await page.evaluate(() => window.chart.getVisibleRange())
    await page.mouse.move(panel.x + 20, panel.y + 20)
    await page.mouse.down()
    await page.mouse.move(panel.x + 220, panel.y + 20, { steps: 5 })
    await page.mouse.up()
    expect(await page.evaluate(() => window.chart.getVisibleRange())).toEqual(before)
    // The strip the panel floats in is the chart's: a drag in the gutter beside the panel pans it,
    const gutter = panel.right + 2
    expect(gutter).toBeLessThan(container.x + 48)
    const pan = async (x: number, y: number): Promise<void> => {
      const from = await page.evaluate(() => window.chart.getVisibleRange()!.from)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 200, y, { steps: 5 })
      await page.mouse.up()
      await expect.poll(() => page.evaluate(() => window.chart.getVisibleRange()!.from)).toBeLessThan(from)
    }
    await pan(gutter, panel.y + 100)
    // and so does one below the panel (the panel is shorter than the chart here).
    expect(panel.bottom + 30).toBeLessThan(container.bottom - 80)
    await pan(container.x + 10, panel.bottom + 30)
    // A wheel in the gutter zooms the chart.
    const span = await page.evaluate(() => { const r = window.chart.getVisibleRange()!; return r.to - r.from })
    await page.mouse.move(gutter, panel.y + 100)
    await page.mouse.wheel(0, -400)
    await expect.poll(() => page.evaluate(() => { const r = window.chart.getVisibleRange()!; return r.to - r.from })).toBeLessThan(span)
  })

  test('the top bar: the market, then the time frame and chart type together, Indicators; a picture and full screen at the right; no data source', async ({ page }) => {
    await chartWithBars(page)
    const order = await page.locator('.candl-topbar').evaluate((element) => [...element.children].map((child) => (child as HTMLElement).dataset.item ?? child.className))
    expect(order).toEqual(['symbol', 'candl-topbar-sep', 'periods', 'chartType', 'candl-topbar-sep', 'indicators', 'candl-topbar-spacer', 'screenshot', 'fullscreen'])
    expect(await page.locator('[class*="broker"], [class*="provider"], [data-item*="source"], [data-item*="account"]').count()).toBe(0)
    // The picture's corner mark opens its menu: download, copy, open.
    await page.locator('[data-item="screenshot"]').click()
    await expect(page.getByRole('menu', { name: 'Chart snapshot' }).getByRole('menuitem')).toHaveText(['Download image', 'Copy image', 'Open in new tab'])
    const download = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: 'Download image' }).click()
    expect((await download).suggestedFilename()).toBe('TEST-1m.png')
  })

  test('full screen: the chart\'s container fills the screen, and the button takes it back', async ({ page }) => {
    await chartWithBars(page)
    const button = page.locator('[data-item="fullscreen"]')
    await expect(button).toHaveAttribute('aria-label', 'Full screen')
    await button.click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null)).toBe('chart')
    await expect(button).toHaveAttribute('aria-label', 'Exit full screen')
    await button.click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
    await expect(button).toHaveAttribute('aria-label', 'Full screen')
  })

  test('the sidebar: its blocks with lines between, a corner mark on what opens a list, the magnet\'s strength, and the theme switch at its foot', async ({ page }) => {
    await chartWithBars(page)
    const panel = page.locator('.candl-toolbar-panel')
    const layout = await panel.evaluate((element) => [...element.children].map((child) => (child as HTMLElement).dataset.group ?? (child as HTMLElement).dataset.action ?? 'sep'))
    expect(layout).toEqual(['pointer', 'sep', 'lines', 'fibonacci', 'patterns', 'sep', 'positions', 'measure', 'sep', 'shapes', 'annotations', 'sep', 'smart', 'sep', 'magnet', 'sep', 'lock-all', 'hide-all', 'remove-all', 'sep', 'theme'])
    // The tool in use is filled with the accent.
    expect(await panel.locator('[data-group="pointer"]').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(124, 58, 237)')
    // The magnet's corner opens Weak and Strong.
    await panel.locator('[data-action="magnet"] [data-more]').click()
    await page.getByRole('menuitemradio', { name: /Strong/ }).click()
    expect(await page.evaluate(() => window.chart.getDrawingTool())).toBeNull()
    await expect(panel.locator('[data-action="magnet"]')).toHaveAttribute('aria-pressed', 'true')
    // The theme switch: the chart, the bars and the switch itself follow.
    const theme = panel.locator('[data-action="theme"]')
    await expect(theme).toHaveAttribute('aria-checked', 'false')
    await theme.click()
    expect(await page.evaluate(() => window.chart.getTheme())).toBe('dark')
    await expect(theme).toHaveAttribute('aria-checked', 'true')
    expect(await page.evaluate(() => (document.querySelector('.candl-topbar') as HTMLElement).dataset.theme)).toBe('dark')
    await theme.click()
    expect(await page.evaluate(() => window.chart.getTheme())).toBe('light')
    // themeButton: false leaves it out.
    await chartWithBars(page, { drawings: { toolbar: true, themeButton: false } })
    await expect(page.locator('.candl-toolbar-panel [data-action="theme"]')).toHaveCount(0)
  })
})

test.describe('the bottom bar', () => {
  test('the ranges, Go to and a clock in UTC that ticks; off by default', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', {})
      await window.chart.ready()
    })
    await expect(page.locator('.candl-bottombar')).toHaveCount(0)
    expect(await page.evaluate(() => window.chart.getBottomBar())).toEqual({ show: false, ranges: {}, goTo: true, clock: true })
    await chartWithBars(page)
    const bar = page.getByRole('toolbar', { name: 'Ranges and time' })
    await expect(bar.locator('[data-range]')).toHaveText(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'])
    await expect(bar.locator('[data-range="5D"]')).toHaveAttribute('title', '5 days in 5 minutes bars')
    await expect(bar.getByRole('button', { name: 'Go to' })).toBeVisible()
    const clock = bar.getByRole('timer')
    await expect(clock).toHaveText(/^\d\d:\d\d:\d\d UTC$/)
    const first = await clock.textContent()
    await expect.poll(() => clock.textContent(), { timeout: 3000 }).not.toBe(first)
    // Ranges of your own, and the parts switched off.
    await page.evaluate(() => window.chart.setBottomBar({ ranges: { '1D': null, '5D': null, All: { span: 1, type: 'day' } }, clock: false, goTo: false }))
    await expect(bar.locator('[data-range]')).toHaveText(['1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'])
    await expect(bar.getByRole('timer')).toHaveCount(0)
    await expect(bar.getByRole('button', { name: 'Go to' })).toHaveCount(0)
    await page.evaluate(() => window.chart.setBottomBar(false))
    await expect(page.locator('.candl-bottombar')).toHaveCount(0)
  })

  test('a range switches to its period and shows its span ending at the latest bar; All shows every bar', async ({ page }) => {
    await chartWithBars(page)
    const range = page.locator('.candl-bottombar [data-range="5D"]')
    await range.click()
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 5, type: 'minute' })
    await expect(range).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => {
      const shown = await page.evaluate(() => window.chart.getVisibleRange())
      const bars = await page.evaluate(() => window.chart.getDataList())
      const last = bars[bars.length - 1].timestamp + 5 * 60_000
      return shown ? [Math.round((shown.to - last) / 60_000), Math.round((shown.to - shown.from) / DAY * 10) / 10] : null
    }).toEqual([0, 5])
    // The top bar's button says so too.
    await expect(page.locator('[data-item="periods"] strong')).toHaveText('5m')
    // All: every bar loaded, on its own period (1W).
    await page.locator('.candl-bottombar [data-range="All"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 1, type: 'week' })
    await expect.poll(async () => page.evaluate(() => {
      const bars = window.chart.getDataList()
      const shown = window.chart.getVisibleRange()
      return shown ? shown.from <= bars[0].timestamp && shown.to >= bars[bars.length - 1].timestamp : false
    })).toBe(true)
    // A scroll by hand: the range is no longer marked.
    await page.mouse.move(600, 300)
    await page.mouse.wheel(0, 200)
    await expect(page.locator('.candl-bottombar [data-range="All"]')).toHaveAttribute('aria-pressed', 'false')
  })

  test('Go to scrolls to the date, the zoom kept; an earlier date goes to the first bar; it asks the loader for nothing', async ({ page }) => {
    await chartWithBars(page, { bottomBar: { ranges: {} } })
    await page.locator('.candl-bottombar [data-range="1Y"]').click()
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 1, type: 'day' })
    await frames(page)
    const before = await page.evaluate(() => window.chart.getVisibleRange())
    const asked = await page.evaluate(() => (window as unknown as { asked: string[] }).asked.length)
    await page.getByRole('button', { name: 'Go to' }).click()
    const dialog = page.getByRole('dialog', { name: 'Go to' })
    await expect(dialog).toBeVisible()
    // A daily chart: a date, no time.
    await expect(dialog.getByLabel('Time')).toHaveCount(0)
    await dialog.getByLabel('Date').fill('2022-06-15')
    await dialog.getByRole('button', { name: 'Go to' }).click()
    await expect(dialog).toBeHidden()
    const after = await page.evaluate(() => window.chart.getVisibleRange())
    const width = (range: { from: number; to: number } | null) => range ? range.to - range.from : 0
    expect(Math.abs(width(after) - width(before))).toBeLessThan(2 * DAY)
    const middle = after ? (after.from + after.to) / 2 : 0
    expect(Math.abs(middle - Date.UTC(2022, 5, 15))).toBeLessThan(2 * DAY)
    // Before the first bar: the first bar starts the view.
    await page.getByRole('button', { name: 'Go to' }).click()
    await dialog.getByLabel('Date').fill('1990-01-01')
    await dialog.getByLabel('Date').press('Enter')
    const first = await page.evaluate(() => window.chart.getDataList()[0].timestamp)
    const start = await page.evaluate(() => window.chart.getVisibleRange())
    expect(Math.abs((start?.from ?? 0) - first)).toBeLessThan(2 * DAY)
    expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked.slice(0).filter((entry) => entry.startsWith('init')).length)).toBe(asked)
    // Escape closes it and gives focus back to its button.
    await page.getByRole('button', { name: 'Go to' }).click()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'Go to' })).toBeFocused()
  })

  test('scrolls sideways on a narrow chart; its words go through setLocale', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await chartWithBars(page)
    const scrolls = await page.locator('.candl-bottombar').evaluate((element) => element.scrollWidth > element.clientWidth && getComputedStyle(element).overflowX === 'auto')
    expect(scrolls).toBe(true)
    await page.evaluate(() => window.lib.setLocale({ locale: 'de-DE', words: { rangeDay: 'T', rangeAll: 'Alle', goTo: 'Gehe zu', bottomBar: 'Zeiträume' } }))
    const bar = page.getByRole('toolbar', { name: 'Zeiträume' })
    await expect(bar.locator('[data-range="5D"]')).toHaveText('5T')
    await expect(bar.locator('[data-range="All"]')).toHaveText('Alle')
    await expect(bar.getByRole('button', { name: 'Gehe zu' })).toBeVisible()
    await page.evaluate(() => window.lib.setLocale({}))
  })
})

test.describe('the right bar', () => {
  test('Layers lists the drawings and indicators, newest first; shows, hides, locks, removes and selects; follows the chart', async ({ page }) => {
    await chartWithBars(page)
    await expect(page.locator('.candl-layers')).toBeHidden()
    await page.getByRole('button', { name: 'Object tree' }).click()
    await expect(page.getByRole('button', { name: 'Object tree' })).toHaveAttribute('aria-pressed', 'true')
    const panel = page.getByRole('region', { name: 'Object tree' })
    await expect(panel).toContainText('Nothing on the chart yet')
    // The chart makes room for the panel.
    const chart = await box(page, '.candl-chart')
    const container = await box(page, '#chart')
    expect(container.right - chart.right).toBe(48 + 222)
    await page.evaluate(() => {
      window.chart.createIndicator('MA')
      window.chart.createIndicator('RSI')
    })
    await page.evaluate(() => window.chart.setDrawingTool('horizontal-line'))
    await page.mouse.click(500, 300)
    await page.evaluate(() => window.chart.setDrawingTool('vertical-line'))
    await page.mouse.click(600, 300)
    // Newest first: the drawings, then the indicators.
    const names = () => panel.locator('.candl-layers-name').allTextContents()
    await expect.poll(async () => (await names()).map((name) => name.split(' ')[0])).toEqual(['Vertical', 'Horizontal', 'RSI', 'MA'])
    await expect(panel.locator('.candl-layers-title')).toHaveText(['Drawings', 'Indicators'])
    // An indicator by its name and its first input.
    await expect(panel.locator('[data-kind="indicator"] .candl-layers-name')).toHaveText([/^RSI 14$/, /^MA \d+$/])
    // Hide, lock and remove a drawing from its row.
    const row = panel.locator('[data-kind="drawing"]').first()
    await row.hover()
    await row.getByRole('button', { name: 'Hide' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings()[1].visible)).toBe(false)
    await expect(panel.locator('[data-kind="drawing"]').first()).toHaveClass(/is-hidden/)
    await panel.locator('[data-kind="drawing"]').first().getByRole('button', { name: 'Lock' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings()[1].locked)).toBe(true)
    // A press on the row selects the drawing.
    await panel.locator('[data-kind="drawing"]').nth(1).locator('.candl-layers-name').click()
    await expect(panel.locator('[data-kind="drawing"]').nth(1)).toHaveAttribute('aria-selected', 'true')
    await panel.locator('[data-kind="drawing"]').first().getByRole('button', { name: 'Remove' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(1)
    // An indicator: hide and remove; removed from code, it goes from the list too.
    const rsi = panel.locator('[data-kind="indicator"]').first()
    await rsi.hover()
    await rsi.getByRole('button', { name: 'Hide' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators().find((indicator) => indicator.name === 'RSI')?.visible)).toBe(false)
    await page.evaluate(() => window.chart.removeIndicator(window.chart.getIndicators()[0].id))
    await expect(panel.locator('[data-kind="indicator"]')).toHaveCount(1)
    // Closed again: the chart takes its room back.
    await page.getByRole('button', { name: 'Object tree' }).click()
    await expect(panel).toBeHidden()
    expect(container.right - (await box(page, '.candl-chart')).right).toBe(48)
  })

  test('the bottom bar and the right bar are fetched only when asked for', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { logo: false } })
      await window.chart.ready()
    })
    expect(watch.chunks().filter((chunk) => chunk !== 'index')).toEqual([])
    await page.evaluate(async () => {
      window.chart.setBottomBar(true)
      window.chart.setRightBar({ open: 'layers' })
      await window.chart.ready()
    })
    expect(watch.chunks()).toEqual(expect.arrayContaining(['bottom-bar-feature', 'right-bar-feature']))
    await expect(page.locator('.candl-bottombar')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Object tree' })).toBeVisible()
  })
})
