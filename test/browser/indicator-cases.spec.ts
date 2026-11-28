import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// CandL's own cases for the indicators, as the package has them: the popup's lists, an indicator's settings (its
// inputs' limits and choices, its colours, long settings), the menus on an indicator, and its legend row.

type Row = { id: string; color: string; label: string; values: string; failed: boolean; paneTop?: number }
type Layer = { legendRows(): Row[]; paneRegions(): Array<{ top: number; bottom: number }>; indicatorAt(x: number, y: number): string | null; getSelected(): string | null }

/** A chart with its bars in (and the top bar), then what `extra` adds. */
async function chart(page: Page, options: Record<string, unknown> = {}, extra = ''): Promise<void> {
  await openHarness(page)
  await page.evaluate(async ({ options, extra }) => {
    window.makeChart('chart', { options: { topBar: true, ...options } })
    if (extra) new Function(extra)()
    await window.chart.ready()
    await window.settled()
  }, { options, extra })
}

/** The legend rows once every indicator on the chart has values. */
async function rowsReady(page: Page): Promise<Row[]> {
  await expect.poll(() => page.evaluate(() => {
    const rows = (window.chart as unknown as { indicators: Layer }).indicators.legendRows()
    return rows.length === window.chart.getIndicators().length && rows.every((row) => /\d/.test(row.values))
  })).toBe(true)
  return page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.legendRows())
}

const indicators = (page: Page): Promise<Array<{ id: string; name: string; params: Record<string, number>; pane: string; colors?: Record<string, string> }>> =>
  page.evaluate(() => window.chart.getIndicators())

/** The settings of the first indicator, opened once its script has run. */
async function settingsOf(page: Page, index = 0) {
  await rowsReady(page)
  const id = (await indicators(page))[index].id
  await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
  const dialog = page.locator('.candl-isettings')
  await expect(dialog).toBeVisible()
  return { id, dialog }
}

test.describe('the indicator popup', () => {
  test('the Custom tab lists only your own scripts: none at first, no built-in scripts', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.openIndicatorMenu())
    await page.getByRole('tab', { name: 'Custom' }).click()
    await expect(page.getByText('My scripts')).toBeVisible()
    await expect(page.getByText('Built-in scripts')).toHaveCount(0)
    await expect(page.locator('.candl-se-row')).toHaveCount(0)
  })

  test('Built-ins are one list, most used first, with no category groups; rows say no Chart or Pane', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.openIndicatorMenu())
    const dialog = page.getByRole('dialog', { name: 'Indicators' })
    const count = await page.evaluate(() => window.lib.getSupportedIndicators().length)
    await expect(dialog.locator('.candl-imodal-toggle')).toHaveText([`All indicators${count}`])
    const names = await dialog.locator('.candl-imodal-choice').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-add')))
    expect(names.slice(0, 6)).toEqual(['SMA', 'EMA', 'RSI', 'MACD', 'VOL', 'BOLL'])
    await expect(dialog.locator('.candl-imodal-choice').filter({ hasText: 'Simple Moving Average' }).first()).toBeVisible()
    await expect(dialog.locator('.candl-imodal-choice').getByText(/^(Chart|Pane)$/)).toHaveCount(0)
  })

  test('every badge fits: long names get a code, not a cut', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.chart.openIndicatorMenu())
    const badge = (name: string) => page.locator(`.candl-imodal-choice[data-add="${name}"] .candl-imodal-badge`).first()
    await expect(badge('SUPERTREND')).toHaveText('ST')
    await expect(badge('ICHIMOKU')).toHaveText('ICH')
    const tooWide = await page.locator('.candl-imodal-badge').evaluateAll((badges) => badges.filter((badge) => badge.scrollWidth > badge.clientWidth + 1).map((badge) => badge.textContent))
    expect(tooWide).toEqual([])
  })
})

test.describe('an indicator\'s settings', () => {
  test('a value out of range shows what was applied; an emptied one goes back to the value in use', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA', { params: { period: 9 } })")
    const { dialog } = await settingsOf(page)
    const length = dialog.locator('[data-input]').first()
    for (const [typed, applied] of [['0', '1'], ['2.5', '3'], ['-5', '1']]) {
      await length.fill(typed)
      await length.press('Enter')
      await expect(length).toHaveValue(applied)
      expect((await indicators(page))[0].params.period).toBe(Number(applied))
    }
    await length.fill('')
    await length.blur()
    await expect(length).toHaveValue('1')
  })

  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    test(`RSI's choices fit their boxes (${viewport.width} px)`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await chart(page, {}, "window.chart.createIndicator('RSI')")
      const { dialog } = await settingsOf(page)
      const choices = dialog.locator('[data-choice]')
      expect(await choices.count()).toBeGreaterThan(0)
      const cut: string[] = []
      for (let i = 0; i < await choices.count(); i += 1) {
        const choice = choices.nth(i)
        await choice.click()
        const options = await page.getByRole('menuitemradio').allTextContents()
        await page.keyboard.press('Escape')
        for (const option of options) {
          // Each option as the box shows it, measured in the box's own font against the room it has.
          const over = await choice.evaluate((button, text) => {
            const style = getComputedStyle(button)
            const arrow = button.querySelector('svg')?.getBoundingClientRect().width ?? 0
            const room = button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - arrow - parseFloat(style.columnGap || '0')
            const context = document.createElement('canvas').getContext('2d')!
            context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
            return context.measureText(text.trim()).width - room
          }, option)
          if (over > 0.5) cut.push(`${await choice.getAttribute('data-choice')}: ${option.trim()}`)
        }
      }
      expect(cut).toEqual([])
      const box = (await dialog.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5)
    })
  }

  test('Parabolic SAR\'s settings read Start, Increment, Max value', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('PSAR')")
    const { dialog } = await settingsOf(page)
    await expect(dialog.locator('.candl-isettings-field > span:first-child')).toHaveText(['Start', 'Increment', 'Max value'])
  })

  for (const name of ['AUTOFIB', 'AUTOFIBEXT', 'AUTOPITCHFORK', 'PIVOTPOINTS', 'MARIBBON']) {
    test(`${name}: every setting and Ok can be reached`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await chart(page, {}, `window.chart.createIndicator('${name}')`)
      await expect.poll(() => page.evaluate(() => window.chart.getIndicators().length)).toBe(1)
      const id = (await indicators(page))[0].id
      // Its script in (its inputs listed by their labels), then its settings.
      await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.legendRows().length)).toBe(1)
      await page.waitForTimeout(300)
      await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
      const dialog = page.locator('.candl-isettings')
      await expect(dialog).toBeVisible()
      const box = (await dialog.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(800.5)
      const body = dialog.locator('.candl-isettings-body')
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 800)
      await expect.poll(() => body.evaluate((node) => node.scrollTop + node.clientHeight >= node.scrollHeight - 1)).toBe(true)
      const last = body.locator('.candl-isettings-field').last()
      const at = (await last.boundingBox())!
      expect(at.y + at.height).toBeLessThanOrEqual(800)
      const ok = dialog.getByRole('button', { name: 'Ok' })
      const okBox = (await ok.boundingBox())!
      expect(okBox.y + okBox.height).toBeLessThanOrEqual(800)
      await ok.click()
      await expect(dialog).toBeHidden()
    })
  }

  test('an RSI given its inputs keeps them: its legend reads RSI 21, its settings the source it was given', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI', { params: { period: 21, source: 5 } })")
    const [row] = await rowsReady(page)
    expect(row.label).toBe('RSI 21')
    expect(row.color.toUpperCase()).toBe('#7E57C2')
    const { dialog } = await settingsOf(page)
    await expect(dialog.locator('[data-choice="source"]')).toHaveText('HLC3')
  })

  test('two SMAs: recolouring the second leaves the first its own colour', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA'); window.chart.createIndicator('SMA')")
    const before = await rowsReady(page)
    const { dialog } = await settingsOf(page, 1)
    await dialog.getByRole('tab', { name: 'Style' }).click()
    await dialog.locator('[data-line]').first().click()
    const hex = page.getByRole('textbox', { name: 'Hex colour' })
    await hex.fill('#00ff00')
    await hex.press('Enter')
    await page.getByRole('button', { name: 'Done' }).click()
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect.poll(async () => JSON.stringify((await indicators(page))[1].colors ?? {})).toContain('#00ff00')
    const [first] = await indicators(page)
    expect(JSON.stringify(first.colors ?? {})).not.toContain('#00ff00')
    await expect.poll(async () => (await page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.legendRows()))[0].color).toBe(before[0].color)
  })

  test('Escape on the colour palette closes the palette, not the settings', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI')")
    const { dialog } = await settingsOf(page)
    await dialog.getByRole('tab', { name: 'Style' }).click()
    await dialog.getByRole('button', { name: 'RSI colour' }).click()
    const palette = page.getByRole('dialog', { name: 'RSI colour' })
    await expect(palette).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
    await expect(dialog).toBeVisible()
    // A colour picked is inside the settings: they stay open.
    await dialog.getByRole('button', { name: 'RSI colour' }).click()
    await palette.getByRole('textbox', { name: 'Hex colour' }).fill('#00ff00')
    await palette.getByRole('textbox', { name: 'Hex colour' }).press('Enter')
    await expect(dialog).toBeVisible()
  })

  test('the inputs\' choices open on a click, move with the arrow keys, pick with Enter and close with Escape', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI')")
    const { dialog } = await settingsOf(page)
    const source = dialog.locator('[data-choice="source"]')
    await expect(source).toHaveText('Close')
    await source.click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitemradio', { name: 'Close' })).toHaveAttribute('aria-checked', 'true')
    const choices = menu.getByRole('menuitemradio')
    await page.keyboard.press('ArrowDown')
    await expect(choices.nth(0)).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(choices.nth(1)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    await expect(source).not.toHaveText('Close')
    expect((await indicators(page))[0].params.source).not.toBe(0)
    await source.click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(dialog).toBeVisible()
  })

  test('a script\'s own name and input labels are text, never markup', async ({ page }) => {
    await chart(page)
    const id = await page.evaluate(async () => {
      const source = "//@name <img src=x onerror=\"window.__pwned=1\">Mine\nconst n = input.int('n', '<b>Period</b>', 5, { min: 1 })\nplot(ta.sma(close, n))"
      const id = await window.chart.createScriptIndicator(source, { pane: 'main' })
      await window.chart.ready()
      return id as string
    })
    await rowsReady(page)
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    const dialog = page.locator('.candl-isettings')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.candl-isettings-field > span').first()).toHaveText('<b>Period</b>')
    await page.evaluate(() => window.chart.openIndicatorMenu())
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
    expect(await page.locator('#chart img[src="x"], #chart b, body > * img[src="x"]').count()).toBe(0)
  })
})

test.describe('the menus on an indicator', () => {
  /** A point on indicator `id`'s line, in page px, found the way a press finds it. */
  async function onLine(page: Page, id: string, region: 'main' | 'pane'): Promise<{ x: number; y: number }> {
    let point: { x: number; y: number } | null = null
    await expect.poll(async () => {
      point = await page.evaluate(({ id, region }) => {
        const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
        const chart = window.chart as unknown as { indicators: Layer; surface: { getFrame(): { plotWidth: number; plotTop: number; plotHeight: number } } }
        const frame = chart.surface.getFrame()
        const pane = chart.indicators.paneRegions()[0]
        const [top, bottom] = region === 'main' ? [frame.plotTop, frame.plotTop + frame.plotHeight] : [pane.top, pane.bottom]
        for (let x = Math.round(frame.plotWidth * 0.3); x < frame.plotWidth * 0.8; x += 7) {
          for (let y = top + 30; y < bottom - 4; y += 1) if (chart.indicators.indicatorAt(x, y) === id) return { x: box.left + x, y: box.top + y }
        }
        return null
      }, { id, region })
      return point !== null
    }).toBe(true)
    return point!
  }

  test('a press on a line picks the indicator; its right-click menu moves it to the price chart and back to a pane', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA'); window.chart.createIndicator('RSI')")
    await rowsReady(page)
    const rsi = (await indicators(page))[1].id
    const inPane = await onLine(page, rsi, 'pane')
    await page.mouse.click(inPane.x, inPane.y)
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.getSelected())).toBe(rsi)
    await page.mouse.click(inPane.x, inPane.y, { button: 'right' })
    await page.getByRole('menuitem', { name: /^Move to/ }).hover()
    await expect(page.getByRole('menuitemradio', { name: 'Pane below main chart' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('menuitemradio', { name: 'Main chart', exact: true }).click()
    await expect.poll(async () => (await indicators(page))[1].pane).toBe('main')
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions().length)).toBe(0)
    const onMain = await onLine(page, rsi, 'main')
    await page.mouse.click(onMain.x, onMain.y, { button: 'right' })
    await page.getByRole('menuitem', { name: /^Move to/ }).hover()
    await page.getByRole('menuitemradio', { name: 'Pane below main chart' }).click()
    await expect.poll(async () => (await indicators(page))[1].pane).toBe('separate')
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions().length)).toBe(1)
  })

  test('a submenu opens beside its item on the side with room, and a plain item closes it, the menu staying open', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI')")
    await rowsReady(page)
    const rsi = (await indicators(page))[0].id
    const submenu = page.locator('.candl-cmenu[data-menu-depth="1"]')
    // Near the chart's left edge: the submenu opens to the right.
    const left = await onLine(page, rsi, 'pane')
    await page.mouse.click(left.x, left.y, { button: 'right' })
    const parent = page.getByRole('menuitem', { name: /^Move to/ })
    await parent.hover()
    await expect(submenu).toBeVisible()
    let parentBox = (await parent.boundingBox())!
    let subBox = (await submenu.boundingBox())!
    expect(subBox.x).toBeGreaterThanOrEqual(parentBox.x + parentBox.width - 4)
    await page.getByRole('menuitem', { name: /^Settings/ }).hover()
    await expect(submenu).toHaveCount(0)
    await expect(page.locator('.candl-cmenu[data-menu-depth="0"]')).toBeVisible()
    await page.keyboard.press('Escape')
    // Near the right edge: to the left.
    const size = page.viewportSize()!
    const right = await page.evaluate(({ id, width }) => {
      const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
      const layer = (window.chart as unknown as { indicators: Layer }).indicators
      const pane = layer.paneRegions()[0]
      for (let x = Math.round(width - box.left - 120); x > width / 2; x -= 3) for (let y = pane.top + 30; y < pane.bottom - 4; y += 1) if (layer.indicatorAt(x, y) === id) return { x: box.left + x, y: box.top + y }
      return null
    }, { id: rsi, width: size.width })
    expect(right).not.toBeNull()
    await page.mouse.click(right!.x, right!.y, { button: 'right' })
    await page.getByRole('menuitem', { name: /^Move to/ }).hover()
    await expect(submenu).toBeVisible()
    parentBox = (await page.getByRole('menuitem', { name: /^Move to/ }).boundingBox())!
    subBox = (await submenu.boundingBox())!
    expect(subBox.x + subBox.width).toBeLessThanOrEqual(parentBox.x + 4)
  })

  test('the keyboard walks the menus: arrows in and out, Escape one level at a time', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI')")
    await rowsReady(page)
    const rsi = (await indicators(page))[0].id
    const at = await onLine(page, rsi, 'pane')
    await page.mouse.click(at.x, at.y, { button: 'right' })
    const root = page.locator('.candl-cmenu[data-menu-depth="0"]')
    await expect(root).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: /^Move to/ })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitemradio', { name: 'Main chart', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.candl-cmenu[data-menu-depth="1"]')).toHaveCount(0)
    await expect(page.getByRole('menuitem', { name: /^Move to/ })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.candl-cmenu[data-menu-depth="1"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.candl-cmenu[data-menu-depth="1"]')).toHaveCount(0)
    await expect(root).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.candl-cmenu')).toHaveCount(0)
  })
})

test.describe('the legend', () => {
  test('a pane indicator lists itself at the top of its own pane; an overlay stays over the price chart', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA'); window.chart.createIndicator('RSI'); window.chart.createIndicator('MACD')")
    const rows = await rowsReady(page)
    await expect.poll(() => page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions().length)).toBe(2)
    const regions = await page.evaluate(() => (window.chart as unknown as { indicators: Layer }).indicators.paneRegions())
    const [sma, rsi, macd] = rows
    expect(rsi.paneTop).toBe(regions[0].top)
    expect(macd.paneTop).toBe(regions[1].top)
    expect(sma.paneTop).toBeUndefined()
  })

  test('readings use the market\'s decimals: prices for overlays, plain values in panes', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA'); window.chart.createIndicator('RSI')")
    const [sma, rsi] = await rowsReady(page)
    expect(sma.values).toMatch(/^\d{1,3}(,\d{3})*\.\d{2}$/)
    expect(rsi.values).toMatch(/^\d{1,3}\.\d{2}(\s+\d{1,3}\.\d{2})*$/)
  })

  test('the bar\'s values are drawn the same size as the indicator rows under them', async ({ page }) => {
    await page.addInitScript(() => {
      const drawn: Array<[string, string]> = []
      ;(window as unknown as { __texts: Array<[string, string]> }).__texts = drawn
      const fillText = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
        drawn.push([String(text), this.font])
        return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth)
      }
    })
    await chart(page, { legend: true }, "window.chart.createIndicator('SMA', { params: { period: 9 } })")
    await rowsReady(page)
    await page.evaluate(() => window.drawn(4))
    const texts = await page.evaluate(() => (window as unknown as { __texts: Array<[string, string]> }).__texts)
    const size = (font: string) => font.match(/(\d+(?:\.\d+)?)px/)?.[1]
    const ohlc = new Set(texts.filter(([text]) => /^[OHLC]$|^[OHLC] ?[\d,]/.test(text)).map(([, font]) => size(font)))
    const row = new Set(texts.filter(([text]) => text.startsWith('SMA 9')).map(([, font]) => size(font)))
    expect(ohlc.size).toBe(1)
    expect([...row]).toEqual([...ohlc])
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

    test('Alligator and MA Ribbon keep their rows clear of the price scale and their buttons on screen; × works', async ({ page }) => {
      await chart(page, { topBar: false }, "window.chart.createIndicator('ALLIGATOR'); window.chart.createIndicator('MARIBBON')")
      await rowsReady(page)
      for (let tries = 0; tries < 100 && await page.locator('#chart [data-row]').count() < 2; tries += 1) await frames(page)
      const width = page.viewportSize()!.width
      const report = await page.evaluate((width) => {
        const box = document.querySelector('#chart canvas')!.getBoundingClientRect()
        const frame = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame()
        return [...document.querySelectorAll<HTMLElement>('#chart [data-row]')].map((group) => {
          const buttons = [...group.querySelectorAll('button')].map((button) => button.getBoundingClientRect())
          return {
            onScreen: buttons.length > 0 && buttons.every((button) => button.width > 0 && button.left >= 0 && button.right <= width + 0.5),
            pastPlot: Math.round(group.getBoundingClientRect().right - (box.left + frame.plotWidth)),
          }
        })
      }, width)
      expect(report).toHaveLength(2)
      expect(report.filter((row) => !row.onScreen || row.pastPlot > 0)).toEqual([])
      const ribbon = (await indicators(page))[1].id
      await page.locator(`#chart [data-row="${ribbon}"] [data-row-button="remove"]`).tap()
      await expect.poll(async () => (await indicators(page)).length).toBe(1)
    })
  })
})

test.describe('not in the package yet', () => {
  test.fixme('a built-in\'s script opens from a { } button on its row in the popup', async () => {
    // The popup's rows have a star only; a built-in's code opens from its legend row's { }.
  })
  test.fixme('a line\'s width, dash and visibility, its plot type and its price line, in the settings\' Style tab', async () => {
    // updateIndicator takes inputs, colours and the pane only; the Style tab has the colours.
  })
  test.fixme('an indicator\'s precision, its labels on the price scale and its values in the legend, as settings', async () => {
    // Not among the indicator's settings (docs/indicator-settings.md, What it can't do).
  })
  test.fixme('an indicator shown on some time frames only, from its settings or its menu', async () => {
    // Indicators have no interval visibility in the package's API.
  })
  test.fixme('Save as default: the next one of that indicator starts with the look and inputs saved', async () => {
    // The settings' Defaults menu has Reset settings only.
  })
  test.fixme('the price chart\'s legend folds under one arrow that says how many, and stays folded', async () => {
    // The legend has no fold button.
  })
})
