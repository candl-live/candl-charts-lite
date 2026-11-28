import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness, trendLineJson } from './support'

// CandL's own cases for the chart, for what the package has: the bar details card, the view
// buttons, the chart's right-click menu acting, the chart type picked again, the picture menu,
// redo, the wheel with Shift and Cmd/Ctrl.

interface Places { box: { left: number; top: number; width: number; height: number }; plotWidth: number; plotTop: number; plotHeight: number; contentHeight: number }

/** The canvas's box and the chart's frame, in page px. */
const places = (page: Page): Promise<Places> => page.evaluate(() => {
  const rect = document.querySelector('#chart canvas')!.getBoundingClientRect()
  const frame = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number; plotTop: number; plotHeight: number; contentHeight: number } } }).surface.getFrame()
  return { box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, plotWidth: frame.plotWidth, plotTop: frame.plotTop, plotHeight: frame.plotHeight, contentHeight: frame.contentHeight }
})

async function chartWith(page: Page, options: Record<string, unknown> = {}): Promise<Places> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options })
    await window.chart.ready()
    await window.settled()
  }, options)
  return places(page)
}

async function hold(page: Page, x: number, y: number, ms = 700): Promise<void> {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(ms)
  await page.mouse.up()
}

const range = (page: Page) => page.evaluate(() => window.chart.getVisibleRange() as { from: number; to: number })

test.describe('the bar details card', () => {
  test('holding on a bar shows its details, inside the chart clear of the price axis; moving away closes them', async ({ page }) => {
    const at = await chartWith(page)
    const card = page.locator('.candl-bar-details')
    const x = at.box.left + at.plotWidth * 0.5
    const y = at.box.top + at.plotTop + at.plotHeight * 0.4
    await hold(page, x, y)
    await expect(card).toBeVisible()
    for (const name of ['Open', 'High', 'Low', 'Close', 'Change', 'Range', 'Volume']) await expect(card.locator('dt', { hasText: new RegExp(`^${name}`) })).toHaveCount(1)
    const placed = (await card.boundingBox())!
    expect(placed.x + placed.width).toBeLessThanOrEqual(at.box.left + at.plotWidth)
    await page.mouse.move(x + 40, y)
    await expect(card).toBeHidden()
  })

  test('a quick click, or a press that drags, shows nothing', async ({ page }) => {
    const at = await chartWith(page)
    const card = page.locator('.candl-bar-details')
    const x = at.box.left + at.plotWidth * 0.5
    const y = at.box.top + at.plotTop + at.plotHeight * 0.4
    await hold(page, x, y, 100)
    await page.waitForTimeout(600)
    await expect(card).toBeHidden()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 60, y, { steps: 4 })
    await page.waitForTimeout(700)
    await page.mouse.up()
    await expect(card).toBeHidden()
  })

  test('holding on a Volume pane\'s bar shows the volume', async ({ page }) => {
    await chartWith(page)
    await page.evaluate(async () => {
      window.chart.createIndicator('VOL')
      await window.chart.ready()
      await window.drawn(4)
    })
    await expect.poll(async () => (await places(page)).plotHeight).toBeLessThan(600)
    const at = await places(page)
    const paneMiddle = (at.plotTop + at.plotHeight + at.contentHeight) / 2
    await hold(page, at.box.left + at.plotWidth * 0.3, at.box.top + paneMiddle + 15)
    const card = page.locator('.candl-bar-details')
    await expect(card).toBeVisible()
    await expect(card.locator('.candl-bar-details-title')).toHaveText('Volume')
    await expect(card.locator('dt', { hasText: 'vs previous' })).toHaveCount(1)
    await expect(card.locator('dt', { hasText: /^Open$/ })).toHaveCount(0)
  })

  test('barDetails: false, or setBarDetails(false), turns it off', async ({ page }) => {
    const at = await chartWith(page, { barDetails: false })
    const x = at.box.left + at.plotWidth * 0.5
    const y = at.box.top + at.plotTop + at.plotHeight * 0.4
    await hold(page, x, y)
    await expect(page.locator('.candl-bar-details')).toBeHidden()
    await page.evaluate(() => window.chart.setBarDetails(true))
    await hold(page, x, y)
    await expect(page.locator('.candl-bar-details')).toBeVisible()
    await page.mouse.move(x + 40, y)
    await page.evaluate(() => window.chart.setBarDetails(false))
    await hold(page, x, y)
    await expect(page.locator('.candl-bar-details')).toBeHidden()
  })
})

test.describe('the view buttons', () => {
  test('show near the bottom middle of the chart, and only there', async ({ page }) => {
    const at = await chartWith(page)
    const nav = page.locator('.candl-nav')
    await page.mouse.move(at.box.left + at.plotWidth / 2, at.box.top + at.plotTop + at.plotHeight / 2)
    await expect(nav).not.toHaveClass(/is-shown/)
    await page.mouse.move(at.box.left + at.plotWidth / 2, at.box.top + at.contentHeight - 20)
    await expect(nav).toHaveClass(/is-shown/)
    await page.mouse.move(at.box.left + 40, at.box.top + at.contentHeight - 20)
    await expect(nav).not.toHaveClass(/is-shown/)
  })

  test('zoom, scroll and reset move the view', async ({ page }) => {
    const at = await chartWith(page)
    const start = await range(page)
    const press = async (button: string): Promise<void> => {
      await page.mouse.move(at.box.left + at.plotWidth / 2, at.box.top + at.contentHeight - 20)
      await page.locator(`.candl-nav [data-main="${button}"]`).click()
      await frames(page)
    }
    await press('zoomIn')
    const zoomed = await range(page)
    expect(zoomed.to - zoomed.from).toBeLessThan(start.to - start.from)
    await press('zoomOut')
    await press('zoomOut')
    const out = await range(page)
    expect(out.to - out.from).toBeGreaterThan(zoomed.to - zoomed.from)
    const before = await range(page)
    await press('scrollLeft')
    expect((await range(page)).to).toBeLessThan(before.to)
    await press('reset')
    await expect.poll(() => range(page)).toEqual(start)
  })
})

test.describe('the chart\'s right-click menu, acting', () => {
  const menuAt = async (page: Page, at: Places): Promise<void> => {
    await page.mouse.click(at.box.left + at.plotWidth / 2, at.box.top + at.plotTop + at.plotHeight / 2, { button: 'right' })
    await expect(page.getByRole('menu', { name: 'Chart' })).toBeVisible()
  }

  test('Copy price puts the price under the pointer on the clipboard, in the market\'s decimals', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const at = await chartWith(page, { drawings: {} })
    await menuAt(page, at)
    const item = page.getByRole('menuitem', { name: /^Copy price / })
    const price = (await item.textContent())!.replace(/^.*Copy price\s*/, '').trim()
    expect(price).toMatch(/^\d[\d,]*\.\d{2}$/)
    await item.click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(price)
  })

  test('Reset chart view puts back the view the chart opened on', async ({ page }) => {
    const at = await chartWith(page, { drawings: {} })
    const start = await range(page)
    await page.mouse.move(at.box.left + at.plotWidth / 2, at.box.top + at.plotTop + at.plotHeight / 2)
    await page.mouse.wheel(0, -400)
    await page.mouse.down()
    await page.mouse.move(at.box.left + at.plotWidth / 2 + 150, at.box.top + at.plotTop + at.plotHeight / 2, { steps: 5 })
    await page.mouse.up()
    await frames(page)
    expect(await range(page)).not.toEqual(start)
    await menuAt(page, at)
    await page.getByRole('menuitem', { name: 'Reset chart view' }).click()
    await expect.poll(() => range(page)).toEqual(start)
  })

  test('Lock vertical cursor line by time is ticked until it\'s unticked', async ({ page }) => {
    const at = await chartWith(page, { drawings: {} })
    const lock = page.getByRole('menuitemcheckbox', { name: 'Lock vertical cursor line by time' })
    await menuAt(page, at)
    await expect(lock).toHaveAttribute('aria-checked', 'false')
    await lock.click()
    await menuAt(page, at)
    await expect(lock).toHaveAttribute('aria-checked', 'true')
    await lock.click()
    await menuAt(page, at)
    await expect(lock).toHaveAttribute('aria-checked', 'false')
  })

  test('double-clicking Lock vertical cursor line by time locks it once and leaves the indicator panes alone', async ({ page }) => {
    await chartWith(page, { drawings: {} })
    await page.evaluate(async () => {
      window.chart.createIndicator('VOL')
      await window.chart.ready()
      await window.drawn(4)
    })
    const at = await places(page)
    await menuAt(page, at)
    await page.getByRole('menuitemcheckbox', { name: 'Lock vertical cursor line by time' }).dblclick()
    await expect(page.locator('.candl-cmenu')).toHaveCount(0)
    expect(await page.evaluate(() => window.chart.getIndicators().length)).toBe(1)
    await menuAt(page, at)
    await expect(page.getByRole('menuitemcheckbox', { name: 'Lock vertical cursor line by time' })).toHaveAttribute('aria-checked', 'true')
  })

  test('Object tree opens the Layers panel', async ({ page }) => {
    const at = await chartWith(page, { drawings: {} })
    await menuAt(page, at)
    await page.getByRole('menuitem', { name: 'Object tree' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getRightBar())).toMatchObject({ show: true, open: 'layers' })
    await expect(page.locator('.candl-layers-row, .candl-layers-empty').first()).toBeVisible()
  })

  test('Remove drawings acts at once; Undo puts them back', async ({ page }) => {
    const at = await chartWith(page, { drawings: {} })
    await page.evaluate(async (json) => {
      window.chart.importDrawings(json)
      await window.drawn(2)
    }, JSON.stringify([...JSON.parse(trendLineJson('a')), { ...JSON.parse(trendLineJson('b'))[0], id: 'b' }]))
    expect(await page.evaluate(() => window.chart.getDrawings().length)).toBe(2)
    await menuAt(page, at)
    await page.getByRole('menuitem', { name: 'Remove 2 drawings' }).click()
    expect(await page.evaluate(() => window.chart.getDrawings().length)).toBe(0)
    await page.locator('#chart').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(2)
  })

  test('Remove indicators acts at once', async ({ page }) => {
    const at = await chartWith(page, { drawings: {} })
    await page.evaluate(async () => {
      window.chart.createIndicator('RSI')
      window.chart.createIndicator('MA')
      await window.chart.ready()
    })
    await menuAt(page, at)
    await page.getByRole('menuitem', { name: 'Remove 2 indicators' }).click()
    expect(await page.evaluate(() => window.chart.getIndicators().length)).toBe(0)
  })

  test.fixme('Undo puts back the indicators Remove indicators took', async () => {
    // The package's undo covers the drawings only; indicator removals have no undo step.
  })
})

test.describe('chart type, keys and the wheel', () => {
  test('picking the chart type already on leaves the chart as it was', async ({ page }) => {
    await chartWith(page, { topBar: true })
    const before = await page.evaluate(() => ({ styles: JSON.stringify(window.chart.getStyles()), bars: window.chart.getDataList().length, range: window.chart.getVisibleRange() }))
    await page.locator('.candl-topbar [data-item="chartType"]').click()
    await page.locator('.candl-pop-types [data-type="candles"]').click()
    await frames(page)
    expect(await page.evaluate(() => ({ styles: JSON.stringify(window.chart.getStyles()), bars: window.chart.getDataList().length, range: window.chart.getVisibleRange() }))).toEqual(before)
  })

  test('Cmd/Ctrl+Y redoes, as Shift with Z does', async ({ page }) => {
    const at = await chartWith(page, { drawings: { toolbar: true } })
    await page.evaluate(() => window.chart.setDrawingTool('trend-line'))
    await frames(page)
    await page.mouse.click(at.box.left + 300, at.box.top + 300)
    await frames(page)
    await page.mouse.click(at.box.left + 500, at.box.top + 200)
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().length)).toBe(1)
    const count = () => page.evaluate(() => window.chart.getDrawings().length)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(count).toBe(0)
    await page.keyboard.press('ControlOrMeta+y')
    await expect.poll(count).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(count).toBe(0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(count).toBe(1)
  })

  test('Shift+wheel scrolls, keeping the zoom; Cmd/Ctrl+wheel zooms around the pointer', async ({ page }) => {
    const at = await chartWith(page)
    const x = at.box.left + at.plotWidth * 0.3
    const y = at.box.top + at.plotTop + at.plotHeight / 2
    await page.mouse.move(x, y)
    const start = await range(page)
    await page.keyboard.down('Shift')
    await page.mouse.wheel(0, 300)
    await page.keyboard.up('Shift')
    await frames(page, 3)
    const scrolled = await range(page)
    expect(scrolled.from).not.toBe(start.from)
    expect(Math.abs((scrolled.to - scrolled.from) - (start.to - start.from))).toBeLessThanOrEqual(60_000)
    // The time under the pointer stays where it is.
    const under = (r: { from: number; to: number }): number => r.from + (r.to - r.from) * 0.3
    const before = under(scrolled)
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.wheel(0, -300)
    await page.keyboard.up('ControlOrMeta')
    await frames(page, 3)
    const zoomed = await range(page)
    expect(zoomed.to - zoomed.from).toBeLessThan(scrolled.to - scrolled.from)
    expect(Math.abs(under(zoomed) - before)).toBeLessThanOrEqual(3 * 60_000)
  })
})

test.describe('the picture menu', () => {
  const openShot = async (page: Page): Promise<void> => {
    await chartWith(page, { topBar: true })
    await page.locator('.candl-topbar [data-item="screenshot"]').click()
    await expect(page.locator('.candl-pop-shot [role="menu"]')).toBeVisible()
  }

  test('lists Download, Copy and Open, in that order', async ({ page }) => {
    await openShot(page)
    expect(await page.locator('.candl-pop-shot [data-shot]').evaluateAll((items) => items.map((item) => item.getAttribute('data-shot')))).toEqual(['download', 'copy', 'open'])
  })

  test('Download saves a PNG named after the symbol', async ({ page }) => {
    await openShot(page)
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.candl-pop-shot [data-shot="download"]').click()])
    expect(download.suggestedFilename()).toMatch(/^TEST\b.*\.png$/)
  })

  test('Open shows the picture in a new tab', async ({ page, context }) => {
    await openShot(page)
    const [opened] = await Promise.all([context.waitForEvent('page'), page.locator('.candl-pop-shot [data-shot="open"]').click()])
    await expect.poll(() => opened.evaluate(() => document.querySelector('img')?.getAttribute('src')?.slice(0, 22) ?? '')).toBe('data:image/png;base64,')
  })

  test('Copy puts the picture on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await openShot(page)
    await page.locator('.candl-pop-shot [data-shot="copy"]').click()
    await expect.poll(() => page.evaluate(async () => {
      try {
        const items = await navigator.clipboard.read()
        return items.flatMap((item) => [...item.types])
      } catch {
        return []
      }
    })).toContain('image/png')
  })

  test.fixme('Copy says it worked, or that the browser refused', async () => {
    // The package's picture menu tells the page nothing after copying (a console warning on failure); it has no message of its own.
  })
})

test.describe('the keyboard in a drawing\'s settings', () => {
  test('they take the keyboard, keep it through edits, and give it back to the bar\'s button', async ({ page }) => {
    const at = await chartWith(page, { drawings: { toolbar: true } })
    await page.evaluate(() => window.chart.setDrawingTool('trend-line'))
    await frames(page)
    await page.mouse.click(at.box.left + 400, at.box.top + 380)
    await frames(page)
    await page.mouse.click(at.box.left + 700, at.box.top + 260)
    const bar = page.getByRole('toolbar', { name: 'Trend Line' })
    await expect(bar).toBeVisible()
    await bar.locator('[data-action="settings"]').focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Trend Line settings' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('tab', { selected: true })).toBeFocused()
    // A change redraws the dialog: the keyboard stays on the same control.
    const box = dialog.locator('input[type="checkbox"]').first()
    await box.focus()
    const before = await box.isChecked()
    await page.keyboard.press('Space')
    await expect(dialog.locator('input[type="checkbox"]').first()).toBeChecked({ checked: !before })
    await expect(dialog.locator('input[type="checkbox"]').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(bar.locator('[data-action="settings"]')).toBeFocused()
  })
})
