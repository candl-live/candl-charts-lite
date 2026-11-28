import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// CandL's own cases for the chart settings window, the chart types built from price moves, the
// price axis's width, the drawing sidebar on a short window and a time frame of your own.

async function chartWith(page: Page, options: Record<string, unknown> = {}, bars?: unknown[]): Promise<void> {
  await openHarness(page)
  await page.evaluate(async ({ options, bars }) => {
    window.makeChart('chart', { options, ...(bars ? { bars } : {}) })
    await window.chart.ready()
    await window.settled()
  }, { options, bars })
}

const settings = (page: Page) => page.getByRole('dialog', { name: 'Chart settings' })
const row = (page: Page, id: string) => page.locator(`[data-settings-row="${id}"]`)
const frame = (page: Page) => page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotHeight: number } | null } }).surface.getFrame() ?? { plotHeight: Number.NaN })

async function openSettings(page: Page): Promise<void> {
  await page.evaluate(() => window.chart.openChartSettings())
  await expect(settings(page)).toBeVisible()
}

test.describe('the chart settings window', () => {
  test('opens on the Symbol tab: the chart type\'s own settings, then the data\'s', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    await expect(page.getByRole('tab', { name: 'Symbol' })).toHaveAttribute('aria-selected', 'true')
    expect(await settings(page).locator('.candl-settings-heading').allTextContents()).toEqual(['Candles', 'Data modification'])
  })

  test('the tab last used opens again', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    await page.getByRole('tab', { name: 'Canvas' }).click()
    await page.getByRole('button', { name: 'Ok' }).click()
    await openSettings(page)
    await expect(page.getByRole('tab', { name: 'Canvas' })).toHaveAttribute('aria-selected', 'true')
  })

  test('× puts back the settings the window opened with', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    await page.getByRole('tab', { name: 'Canvas' }).click()
    await row(page, 'grid-vertical').getByRole('checkbox').uncheck()
    expect(await page.evaluate(() => window.chart.getStyles().grid.vertical.show)).toBe(false)
    await settings(page).locator('[data-dialog-close]').click()
    await expect(settings(page)).toHaveCount(0)
    expect(await page.evaluate(() => window.chart.getStyles().grid.vertical.show)).toBe(true)
  })

  test('Tab stays inside the window', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
  })

  test('a colour opens the palette: pick a swatch, type a hex, or go back to the theme\'s own', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    const up = () => page.evaluate(() => window.chart.getStyles().candle.bar.upColor as string | null)
    await row(page, 'body').locator('[data-colour="body-up"]').click()
    const palette = page.getByRole('dialog', { name: 'Body, up' })
    const swatch = palette.locator('[data-colour-choice]').nth(5)
    await swatch.click()
    // The swatch is named by its colour as #RRGGBB, and that colour is what the chart now has.
    const picked = await swatch.getAttribute('aria-label')
    await expect.poll(async () => (await up())?.toUpperCase()).toBe(picked)
    await palette.locator('[data-colour-hex]').fill('#abcdef')
    await palette.locator('[data-colour-hex]').press('Enter')
    await expect.poll(async () => (await up())?.toLowerCase()).toBe('#abcdef')
    await palette.locator('[data-colour-default]').click()
    await expect.poll(up).toBeNull()
  })

  test('a time zone from its list moves the chart to it, and getState keeps it', async ({ page }) => {
    await chartWith(page)
    await openSettings(page)
    await row(page, 'timezone').getByRole('button').click()
    await page.getByRole('menuitemradio', { name: /New York/ }).click()
    expect(await page.evaluate(() => window.chart.getStyles().timezone)).toBe('America/New_York')
    await page.getByRole('button', { name: 'Ok' }).click()
    const state = await page.evaluate(() => window.chart.getState())
    await page.evaluate(async (state) => {
      window.lib.dispose(window.chart)
      window.makeChart('chart')
      await window.settled()
      window.chart.setState(state)
    }, state)
    expect(await page.evaluate(() => window.chart.getStyles().timezone)).toBe('America/New_York')
  })

  test.fixme('Apply defaults puts every setting back', async () => {
    // The package's chart settings window has Cancel and Ok only: no Apply defaults (nor templates).
  })
})

test.describe('chart types built from price moves', () => {
  test('indicators are off on them and come back after, with the same inputs', async ({ page }) => {
    await chartWith(page)
    const full = (await frame(page)).plotHeight
    await page.evaluate(async () => {
      window.chart.createIndicator('RSI', { params: { length: 21 } })
      await window.chart.ready()
      await window.drawn(4)
    })
    await expect.poll(async () => (await frame(page)).plotHeight).toBeLessThan(full)
    const before = await page.evaluate(() => window.chart.getIndicators())
    await page.evaluate(() => window.chart.setStyles({ candle: { type: 'renko' } }))
    await expect.poll(async () => (await frame(page)).plotHeight).toBe(full)
    await page.evaluate(() => window.chart.setStyles({ candle: { type: 'candles' } }))
    await expect.poll(async () => (await frame(page)).plotHeight).toBeLessThan(full)
    expect(await page.evaluate(() => window.chart.getIndicators())).toEqual(before)
  })
})

test.describe('the price axis', () => {
  test('widens for long prices, so no digit is cut', async ({ page }) => {
    await chartWith(page)
    const width = () => page.evaluate(() => (window.chart as unknown as { surface: { priceAxisWidth(): number } }).surface.priceAxisWidth())
    const short = await width()
    const long = await page.evaluate(() => window.makeBars(500).map((bar: Record<string, number>) => ({ ...bar, open: bar.open * 100_000, high: bar.high * 100_000, low: bar.low * 100_000, close: bar.close * 100_000 })))
    await page.evaluate(async (bars) => {
      window.lib.dispose(window.chart)
      window.makeChart('chart', { bars })
      await window.settled()
    }, long)
    await frames(page)
    expect(await width()).toBeGreaterThan(short)
    // Every label the axis would write fits inside it.
    const fits = await page.evaluate(() => {
      const chart = window.chart as unknown as { surface: { priceAxisWidth(): number } }
      const canvas = document.createElement('canvas').getContext('2d')!
      canvas.font = '12px sans-serif'
      const top = Math.max(...window.chart.getDataList().map((bar: { high: number }) => bar.high))
      return canvas.measureText(top.toFixed(2)).width < chart.surface.priceAxisWidth()
    })
    expect(fits).toBe(true)
  })
})

test.describe('the drawing sidebar', () => {
  test('on a short window it scrolls, so its last buttons can be reached', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 320 })
    await chartWith(page, { drawings: { toolbar: true } })
    const panel = page.locator('.candl-toolbar-panel').first()
    await expect(panel).toBeVisible()
    const sizes = await panel.evaluate((element) => ({ scroll: element.scrollHeight, client: element.clientHeight }))
    expect(sizes.scroll).toBeGreaterThan(sizes.client)
    const last = panel.locator('button').last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
  })
})

test.describe('a time frame of your own', () => {
  test('a preset\'s length opens the preset: 60 minutes is 1 hour, and nothing new is listed', async ({ page }) => {
    await chartWith(page, { topBar: true })
    await page.locator('.candl-topbar [data-item="periods"]').click()
    const menu = page.locator('.candl-pop-periods')
    const before = await menu.getByRole('menuitemradio').count()
    await menu.getByRole('spinbutton', { name: 'How many' }).fill('60')
    await menu.getByRole('button', { name: 'Add' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 1, type: 'hour' })
    await page.locator('.candl-topbar [data-item="periods"]').click()
    await expect(menu.getByRole('menuitemradio')).toHaveCount(before)
    await expect(menu.getByRole('menuitemradio', { name: '1 hour', exact: true })).toHaveAttribute('aria-checked', 'true')
  })
})

test.describe('the Volume pane', () => {
  test('every volume bar stands on the same baseline', async ({ page }) => {
    await chartWith(page)
    await page.evaluate(async () => {
      window.chart.createIndicator('VOL')
      await window.chart.ready()
      await window.drawn(4)
    })
    /** The bottom coloured row of each column in the Volume pane, across the chart's canvases. */
    const feet = () => page.evaluate(() => {
      const f = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number; plotTop: number; plotHeight: number; contentHeight: number } } }).surface.getFrame()
      const rows = new Map<number, number>()
      for (const element of document.querySelectorAll<HTMLCanvasElement>('#chart canvas')) {
        const context = element.getContext('2d')
        if (!context || element.clientWidth === 0) continue
        const ratio = element.width / element.clientWidth
        const { data, width } = context.getImageData(0, 0, element.width, element.height)
        const coloured = (x: number, y: number): boolean => {
          const at = (y * width + x) * 4
          return data[at + 3] > 200 && Math.max(data[at], data[at + 1], data[at + 2]) - Math.min(data[at], data[at + 1], data[at + 2]) > 40
        }
        const floor = Math.round(f.contentHeight * ratio) - 1
        const ceiling = Math.round((f.plotTop + f.plotHeight + 24) * ratio)
        for (let x = 0; x < Math.round(f.plotWidth * ratio) - 2; x += 1) {
          for (let y = floor; y > ceiling; y -= 1) {
            if (coloured(x, y)) {
              rows.set(x, Math.max(rows.get(x) ?? 0, y))
              break
            }
          }
        }
      }
      return [...rows.values()]
    })
    await expect.poll(async () => (await feet()).length).toBeGreaterThan(50)
    expect([...new Set(await feet())]).toHaveLength(1)
  })
})

// CandL's chart cases whose feature the package doesn't have yet: one each, so they stay in view.
test.describe('not in the package yet', () => {
  test.fixme('box sizes for Renko, Range, Kagi, Point & Figure and Line break can be set, kept and cancelled', async () => {
    // The box charts size themselves; neither setStyles nor the chart settings window has their size, method or reversal.
  })
  test.fixme('the keyboard moves the view: arrows a bar, Alt+arrows a third of the screen, Cmd/Ctrl+arrows zoom; Alt+R resets', async () => {
    // The chart's keys are the drawing ones only (Escape, Delete, Enter, undo and redo).
  })
  test.fixme('the keyboard picks tools and takes pictures: Alt+T trend line, Alt+H horizontal line, Cmd/Ctrl+Alt+S download', async () => {
    // The package has no keyboard shortcuts for tools or the picture menu.
  })
  test.fixme('session breaks are a setting of their own, apart from the grid lines', async () => {
    // Session breaks are drawn, but no style or chart setting turns them on or off.
  })
  test.fixme('time frames can be starred into the top bar, and one of your own removed', async () => {
    // The time frame menu has no stars, no buttons of starred ones in the top bar, and no bin for a time frame of your own.
  })
  test.fixme('fixed price decimals from the chart settings: the price tag, the axis and the legend follow', async () => {
    // The decimals come from setSymbol's pricePrecision only; the chart settings window has no Precision row.
  })
  test.fixme('getState keeps the price scale\'s mode (log, inverted) and the magnet', async () => {
    // ChartState holds the styles, indicators, drawings and time window; the scale's mode and the magnet aren't in it.
  })
  test.fixme('the colour swatches are named by colour, not by their values', async () => {
    // The palette's swatches are named by their hex value.
  })
  test.fixme('Go to a date before the bars loaded: older bars load until it is there, the date marked on the time axis', async () => {
    // Go to scrolls within the bars the chart holds and asks the loader for nothing; it marks nothing on the axis.
  })
})
