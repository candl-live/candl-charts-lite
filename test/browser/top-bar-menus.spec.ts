import { expect, test, type Page } from '@playwright/test'
import { openHarness, timeFrames } from './support'

// The top bar's market, its time frame menu and its chart type menu.

const LOGO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="#7c3aed"/></svg>')
const OTHER_LOGO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="#0e9f6e"/></svg>')

async function chartWithBar(page: Page, topBar: Record<string, unknown> | true = true): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (topBar) => {
    window.makeChart('chart', { options: { topBar } })
    await window.chart.ready()
  }, topBar)
}

const period = (page: Page): Promise<unknown> => page.evaluate(() => window.chart.getPeriod())

test.describe('the top bar, item by item', () => {
  test('by default: the market, the time frame, the chart type and the indicators, lines between them; no data source', async ({ page }) => {
    await chartWithBar(page)
    await page.evaluate((logo) => window.chart.setSymbol({ ticker: 'BTCUSDT', name: 'Bitcoin', logo }), LOGO)
    const bar = page.getByRole('toolbar', { name: 'Chart tools' })
    const items = await bar.locator('[data-item]').evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset.item))
    expect(items).toEqual(['symbol', 'periods', 'chartType', 'indicators', 'screenshot', 'fullscreen'])
    // A thin line after the market and before Indicators (the time frame and chart type go together), none on the right.
    const order = await bar.evaluate((element) => [...element.children].map((child) => (child as HTMLElement).dataset.item ?? child.className))
    expect(order).toEqual(['symbol', 'candl-topbar-sep', 'periods', 'chartType', 'candl-topbar-sep', 'indicators', 'candl-topbar-spacer', 'screenshot', 'fullscreen'])
    // No data source (broker) and no account: nothing of the kind is in the bar.
    expect(await bar.locator('[data-item*="broker"], [data-item*="provider"], [data-item*="source"], [data-item*="account"], [class*="broker"], [class*="provider"]').count()).toBe(0)
    expect(await bar.locator('img').count()).toBe(1)
  })

  test('the market: its logo and ticker, its name only as the tooltip; it follows setSymbol; a label without onSymbolClick', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async (logo) => {
      window.makeChart('chart', { options: { topBar: true } })
      window.chart.setSymbol({ ticker: 'BTCUSDT', name: 'Bitcoin', logo })
      await window.chart.ready()
    }, LOGO)
    const market = page.locator('.candl-topbar [data-item="symbol"]')
    await expect(market.locator('strong')).toHaveText('BTCUSDT')
    await expect(market).toHaveText('BTCUSDT')
    await expect(market).toHaveAttribute('title', 'Bitcoin')
    await expect(market.locator('img')).toHaveAttribute('src', LOGO)
    expect(await market.evaluate((element) => element.tagName)).toBe('SPAN')
    expect(await market.locator('strong').evaluate((element) => Number(getComputedStyle(element).fontWeight))).toBeGreaterThanOrEqual(600)
    // Another market: the bar says so.
    await page.evaluate((logo) => window.chart.setSymbol({ ticker: 'ETHUSDT', name: 'Ether', logo }), OTHER_LOGO)
    await expect(market.locator('strong')).toHaveText('ETHUSDT')
    await expect(market).toHaveAttribute('title', 'Ether')
    await expect(market.locator('img')).toHaveAttribute('src', OTHER_LOGO)
    // No logo, no name: the ticker alone. A logo that isn't an image address is left out.
    await page.evaluate(() => window.chart.setSymbol({ ticker: 'PLAIN', logo: 'javascript:alert(1)' }))
    await expect(market).toHaveText('PLAIN')
    await expect(market.locator('img')).toHaveCount(0)
    await expect(market).not.toHaveAttribute('title', /./)
  })

  test('with onSymbolClick the market is a button that calls it', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const calls: string[] = []
      ;(window as unknown as { calls: string[] }).calls = calls
      window.makeChart('chart', { options: { topBar: { onSymbolClick: ({ chart }: { chart: { getSymbol(): { ticker: string } } }) => calls.push(chart.getSymbol().ticker) } } })
      await window.chart.ready()
    })
    const market = page.getByRole('toolbar', { name: 'Chart tools' }).getByRole('button', { name: 'TEST', exact: true })
    await market.click()
    await market.focus()
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (window as unknown as { calls: string[] }).calls)).toEqual(['TEST', 'TEST'])
    // Taken away: a label again.
    await page.evaluate(() => window.chart.setTopBar({ onSymbolClick: null }))
    expect(await page.locator('.candl-topbar [data-item="symbol"]').evaluate((element) => element.tagName)).toBe('SPAN')
  })
})

test.describe('the time frame menu', () => {
  test('lists the periods by section, written out, the current one lit; the button has a corner mark', async ({ page }) => {
    await chartWithBar(page)
    const button = page.getByRole('button', { name: 'Time frame: 1 minute' })
    await expect(button).toHaveText('1m')
    expect(await button.evaluate((element) => getComputedStyle(element, '::after').borderBottomWidth)).toBe('4px')
    expect(await timeFrames(page)).toEqual(['1 minute', '3 minutes', '5 minutes', '15 minutes', '30 minutes', '1 hour', '4 hours', '1 day', '1 week', '1 month'])
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    const menu = page.getByRole('menu', { name: 'Time frame' })
    expect(await menu.locator('.candl-pop-toggle span').allInnerTexts()).toEqual(['MINUTES', 'HOURS', 'DAYS'])
    await expect(menu.getByRole('menuitemradio', { name: '1 minute' })).toHaveAttribute('aria-checked', 'true')
    // Under its button, inside the chart.
    const at = (await button.boundingBox())!
    const box = (await page.locator('.candl-pop-periods').boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(38)
    expect(Math.abs(box.x - at.x)).toBeLessThanOrEqual(1)
  })

  test('the keyboard: down opens it on the current one, arrows move, Enter picks, Escape closes and gives focus back', async ({ page }) => {
    await chartWithBar(page)
    const button = page.getByRole('button', { name: /^Time frame/ })
    await button.focus()
    await page.keyboard.press('ArrowDown')
    const menu = page.getByRole('menu', { name: 'Time frame' })
    await expect(menu.getByRole('menuitemradio', { name: '1 minute' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitemradio', { name: '5 minutes', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => period(page)).toEqual({ span: 5, type: 'minute' })
    await expect(menu).toBeHidden()
    await expect(button).toBeFocused()
    await expect(button).toHaveText('5m')
    // Open with Enter, fold the minutes away (up from the current one reaches their heading), Escape.
    await page.keyboard.press('Enter')
    await expect(menu.getByRole('menuitemradio', { name: '5 minutes', exact: true })).toBeFocused()
    await page.keyboard.press('Home')
    const minutes = menu.getByRole('menuitem', { name: 'minutes' })
    await expect(minutes).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(minutes).toHaveAttribute('aria-expanded', 'false')
    await expect(menu.getByRole('menuitemradio', { name: '1 minute' })).toBeHidden()
    // Down from the folded heading goes to the next heading, past the hidden minutes.
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'hours' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(button).toBeFocused()
    // The chart did not take the Escape.
    expect(await period(page)).toEqual({ span: 5, type: 'minute' })
  })

  test('a time frame of your own: Add sets it and lists it for this chart; one that is not a whole number from 1 to 999 is marked', async ({ page }) => {
    await chartWithBar(page)
    await timeFrames(page)
    const menu = page.locator('.candl-pop-periods')
    const count = menu.getByRole('spinbutton', { name: 'How many' })
    await expect(count).toHaveAttribute('placeholder', '45')
    expect(await menu.getByRole('combobox', { name: 'Unit' }).locator('option').allTextContents()).toEqual(['min', 'hour', 'day', 'week', 'month'])
    await count.fill('0')
    await menu.getByRole('button', { name: 'Add' }).click()
    await expect(count).toHaveAttribute('aria-invalid', 'true')
    await expect(menu).toBeVisible()
    await count.fill('45')
    await menu.getByRole('button', { name: 'Add' }).click()
    await expect.poll(() => period(page)).toEqual({ span: 45, type: 'minute' })
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button', { name: 'Time frame: 45 minutes' })).toHaveText('45m')
    expect(await timeFrames(page)).toEqual(['1 minute', '3 minutes', '5 minutes', '15 minutes', '30 minutes', '45 minutes', '1 hour', '4 hours', '1 day', '1 week', '1 month'])
    await expect(page.getByRole('menuitemradio', { name: '45 minutes' })).toHaveAttribute('aria-checked', 'true')
    expect(await page.evaluate(() => window.chart.getTopBar().periods.at(-1))).toEqual({ span: 45, type: 'minute' })
    // Enter in the number adds too; the unit's arrows are its own.
    await count.fill('2')
    await menu.getByRole('combobox', { name: 'Unit' }).selectOption('hour')
    await count.press('Enter')
    await expect.poll(() => period(page)).toEqual({ span: 2, type: 'hour' })
    expect(await page.evaluate(() => window.chart.getTopBar().periods.length)).toBe(12)
  })

  test('customPeriod: false leaves the row out; periods it is given decide what it lists, seconds and years in sections of their own', async ({ page }) => {
    await chartWithBar(page, { customPeriod: false, periods: [{ span: 1, type: 'year' }, { span: 30, type: 'second' }, { span: 1, type: 'minute' }] })
    expect(await timeFrames(page)).toEqual(['30 seconds', '1 minute', '1 year'])
    expect(await page.locator('.candl-pop-toggle span').allInnerTexts()).toEqual(['SECONDS', 'MINUTES', 'YEARS'])
    await expect(page.locator('.candl-pop-custom')).toHaveCount(0)
  })

  test('a period set from code that it does not list still shows on the button', async ({ page }) => {
    await chartWithBar(page)
    await page.evaluate(() => window.chart.setPeriod({ span: 2, type: 'hour' }))
    await expect(page.getByRole('button', { name: 'Time frame: 2 hours' })).toHaveText('2h')
  })

  test('its words go through setLocale', async ({ page }) => {
    await chartWithBar(page)
    const warnings: string[] = []
    page.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    await page.evaluate(() => window.lib.setLocale({ words: { periods: 'Zeitraum', periodMinute: 'Minute', periodMinutes: 'Minuten', periodAdd: 'Hinzufügen', chartTypeArea: 'Fläche' } }))
    expect(await timeFrames(page)).toContain('3 Minuten')
    await expect(page.getByRole('button', { name: 'Zeitraum: 1 Minute' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Hinzufügen' })).toBeVisible()
    expect(warnings).toEqual([])
    await page.evaluate(() => window.lib.setLocale({ words: { chartTypeBogus: 'x' } as never }))
    await expect.poll(() => warnings).toEqual(['[candl-charts] setLocale: no word is called "chartTypeBogus"'])
    await page.evaluate(() => window.lib.setLocale({}))
  })

  test('at phone width it is a sheet across the bottom', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    await chartWithBar(page)
    await timeFrames(page)
    const box = (await page.locator('.candl-pop-periods').boundingBox())!
    expect(box).toMatchObject({ x: 0, width: 390 })
    expect(Math.round(box.y + box.height)).toBe(700)
  })
})

test.describe('the chart type menu', () => {
  test('lists every chart type with its icon and name; a pick changes the chart type, and setStyles changes the button', async ({ page }) => {
    await chartWithBar(page)
    const button = page.getByRole('button', { name: 'Chart type: Candles' })
    await expect(button.locator('svg')).toHaveCount(1)
    await button.click()
    const menu = page.getByRole('menu', { name: 'Chart type' })
    const items = menu.getByRole('menuitemradio')
    await expect(items).toHaveCount(19)
    expect(await items.first().locator('svg').count()).toBe(1)
    await expect(menu.getByRole('menuitemradio', { name: 'Candles', exact: true })).toHaveAttribute('aria-checked', 'true')
    await expect(menu.getByRole('menuitemradio', { name: 'Candles', exact: true })).toBeFocused()
    await menu.getByRole('menuitemradio', { name: 'Area', exact: true }).click()
    expect(await page.evaluate(() => window.chart.getStyles().candle.type)).toBe('area')
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button', { name: 'Chart type: Area' })).toHaveAttribute('title', 'Area')
    await page.evaluate(() => window.chart.setStyles({ candle: { type: 'renko' } }))
    await expect(page.getByRole('button', { name: 'Chart type: Renko' })).toBeVisible()
    // By keyboard: down opens it on Renko, up goes to Point & figure, Enter picks it.
    await page.getByRole('button', { name: 'Chart type: Renko' }).focus()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitemradio', { name: 'Renko' })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => window.chart.getStyles().candle.type)).toBe('pnf')
    await expect(page.getByRole('button', { name: 'Chart type: Point & figure' })).toBeFocused()
  })

  test('one menu at a time: opening one closes the others and the indicator menu', async ({ page }) => {
    await chartWithBar(page)
    await page.getByRole('button', { name: 'Indicators' }).click()
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeVisible()
    // The indicator window is over the chart and its bars: a press outside it closes it.
    const box = (await page.getByRole('button', { name: /^Time frame/ }).boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeHidden()
    await page.getByRole('button', { name: /^Time frame/ }).click()
    await expect(page.getByRole('menu', { name: 'Time frame' })).toBeVisible()
    await page.getByRole('button', { name: /^Chart type/ }).click()
    await expect(page.getByRole('menu', { name: 'Time frame' })).toBeHidden()
    await expect(page.getByRole('menu', { name: 'Chart type' })).toBeVisible()
    // A press on the chart closes it.
    await page.mouse.click(500, 400)
    await expect(page.getByRole('menu', { name: 'Chart type' })).toBeHidden()
  })
})

test.describe('the drawing sidebar beside the top bar', () => {
  test('takes the same colours as the top bar, and follows the theme and the styles', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true, drawings: { toolbar: true } } })
      await window.chart.ready()
    })
    // The bars' ground and ink: the top bar's (drawn in its ::before) and the sidebar panel's; the ground round them is the chart's.
    const look = (): Promise<string[][]> => page.evaluate(() => {
      const bar = getComputedStyle(document.querySelector('.candl-topbar')!, '::before')
      const panel = getComputedStyle(document.querySelector('.candl-toolbar-panel')!)
      const lines = [document.querySelector('.candl-topbar-sep')!, document.querySelector('.candl-toolbar-sep')!].map((line) => getComputedStyle(line).backgroundColor)
      return [[bar.backgroundColor, getComputedStyle(document.querySelector('.candl-topbar')!).color], [panel.backgroundColor, panel.color], lines,
        [getComputedStyle(document.querySelector('.candl-topbar')!).backgroundColor, getComputedStyle(document.querySelector('.candl-toolbar')!).backgroundColor]]
    })
    await expect.poll(async () => { const [bar, panel, lines] = await look(); return [panel, lines[1]] }).toEqual([(await look())[0], (await look())[2][0]])
    expect((await look())[0][0]).toBe('rgb(255, 255, 255)')
    await page.evaluate(() => window.chart.setTheme('dark'))
    await expect.poll(async () => (await look())[1]).toEqual(['rgb(31, 31, 31)', 'rgb(219, 219, 219)'])
    expect((await look())[0]).toEqual((await look())[1])
    // A background of your own: the ground round the top bar follows it; the bars keep theirs. The sidebar's
    // strip has no ground of its own: the chart draws under it.
    await page.evaluate(() => window.chart.setStyles({ background: { color: '#102030' } } as never))
    await expect.poll(async () => (await look())[3]).toEqual(['rgb(16, 32, 48)', 'rgba(0, 0, 0, 0)'])
    expect((await look())[1][0]).toBe('rgb(31, 31, 31)')
  })
})
