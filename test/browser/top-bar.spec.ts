import { expect, test } from '@playwright/test'
import { openHarness, pickTimeFrame } from './support'

// The top bar, the indicator menu and the logo: their chunks come only when they
// are asked for.

const indicatorNames = (page: import('@playwright/test').Page): Promise<string[]> =>
  page.evaluate(() => window.chart.getIndicators().map((indicator: { name: string }) => indicator.name))

test.describe('the top bar and the indicator menu', () => {
  test('the top bar sits along the top, the chart below it; its indicators button opens the menu with focus in the search', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true } })
      await window.chart.ready()
      await window.settled()
    })
    expect(await page.evaluate(() => document.querySelector('#chart canvas')!.getBoundingClientRect().top)).toBe(44)
    const bar = page.getByRole('toolbar', { name: 'Chart tools' })
    await expect(bar).toBeVisible()
    // The chart is on 1-minute bars: the time frame button says so.
    await expect(bar.getByRole('button', { name: 'Time frame: 1 minute' })).toHaveText('1m')
    await bar.getByRole('button', { name: 'Indicators' }).click()
    const menu = page.getByRole('dialog', { name: 'Indicators' })
    await expect(menu).toBeVisible()
    await expect(page.getByRole('searchbox', { name: 'Search indicators' })).toBeFocused()
    await expect(bar.getByRole('button', { name: 'Indicators' })).toHaveAttribute('aria-expanded', 'true')
    expect(watch.chunks()).toContain('top-bar-feature')
    expect(watch.errors).toEqual([])
  })

  test('adds an indicator by keyboard, counts it, Clear all (pressed twice) removes it; Escape closes and gives focus back', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true } })
      ;(window as unknown as { changes: string[] }).changes = []
      window.chart.on('indicatorChange', (event: { type: string; name: string }) => (window as unknown as { changes: string[] }).changes.push(`${event.type}:${event.name}`))
      await window.chart.ready()
    })
    const indicators = page.getByRole('button', { name: 'Indicators' })
    await indicators.focus()
    await page.keyboard.press('Enter')
    const search = page.getByRole('searchbox', { name: 'Search indicators' })
    await expect(search).toBeFocused()
    await page.keyboard.type('rsi')
    await expect(page.locator('.candl-imodal-choice').first()).toContainText('Relative Strength Index')
    await page.keyboard.press('Enter')
    await expect.poll(() => indicatorNames(page)).toEqual(['RSI'])
    await expect(page.locator('.candl-imodal-count')).toHaveText('1 active')
    await expect(page.locator('[data-count="RSI"]').first()).toHaveText('×1')
    const clear = page.getByRole('button', { name: 'Clear all' })
    await clear.click()
    await expect(page.getByRole('button', { name: 'Remove all?' })).toBeVisible()
    expect(await indicatorNames(page)).toEqual(['RSI'])
    await page.getByRole('button', { name: 'Remove all?' }).click()
    await expect.poll(() => indicatorNames(page)).toEqual([])
    await search.focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeHidden()
    await expect(indicators).toBeFocused()
    expect(await page.evaluate(() => (window as unknown as { changes: string[] }).changes)).toEqual(['add:RSI', 'remove:RSI'])
  })

  test('the menu without the top bar, from code: favourites first, only the built-ins asked for, custom ones listed', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { indicatorMenu: { include: ['MA', 'EMA', 'RSI', 'MACD'], favorites: ['RSI'] } } })
      chart.createCustomIndicator('MID', (bars: Array<{ high: number; low: number }>) => bars.map((bar) => (bar.high + bar.low) / 2))
      chart.openIndicatorMenu()
      await chart.ready()
    })
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeVisible()
    // Favourites, then every built-in asked for, the most used first; the custom ones on their own tab.
    const badges = (section: number): Promise<string[]> => page.locator('.candl-imodal-section').nth(section).locator('.candl-imodal-badge').allTextContents()
    expect(await badges(0)).toEqual(['RSI'])
    expect(await badges(1)).toEqual(['SMA', 'EMA', 'RSI', 'MACD'])
    await page.keyboard.type('sma')
    expect(await badges(0)).toEqual(['SMA'])
    await page.getByRole('tab', { name: 'Custom' }).click()
    // The Custom tab is the script editor; the ones made on the page are in its list, to add.
    await expect(page.locator('.candl-se-row', { hasText: 'On this page' })).toContainText('MID')
    await page.getByRole('button', { name: 'Add MID' }).click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators().map((indicator) => indicator.name))).toEqual(['MID', 'MID'])
    await page.getByRole('tab', { name: 'Custom' }).focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeHidden()
  })

  test('a period from the menu, by its label; the theme switch and your own buttons work', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      ;(window as unknown as { pressed: number }).pressed = 0
      window.makeChart('chart', { options: { topBar: { items: ['periods', 'theme', 'screenshot', { icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>', title: 'Mine', onClick: () => { (window as unknown as { pressed: number }).pressed++ } }], periods: [{ span: 1, type: 'minute' }, { span: 5, type: 'minute', label: 'Five' }] } } })
      await window.chart.ready()
    })
    await pickTimeFrame(page, 'Five')
    expect(await page.evaluate(() => window.chart.getPeriod())).toEqual({ span: 5, type: 'minute' })
    await expect(page.getByRole('button', { name: 'Time frame: Five' })).toHaveText('Five')
    await expect(page.getByRole('menu', { name: 'Time frame' })).toBeHidden()
    await page.getByRole('switch', { name: 'Dark theme' }).click()
    expect(await page.evaluate(() => window.chart.getTheme())).toBe('dark')
    await expect(page.getByRole('switch', { name: 'Dark theme' })).toHaveAttribute('aria-checked', 'true')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Chart snapshot' }).click()
    await page.getByRole('menuitem', { name: 'Download image' }).click()
    expect((await download).suggestedFilename()).toBe('TEST-5m.png')
    await page.getByRole('button', { name: 'Mine' }).click()
    expect(await page.evaluate(() => (window as unknown as { pressed: number }).pressed)).toBe(1)
    // Hidden again: the chart takes the room back.
    await page.evaluate(() => window.chart.setTopBar(false))
    expect(await page.evaluate(() => document.querySelector('.candl-topbar'))).toBeNull()
    expect(await page.evaluate(() => document.querySelector('#chart canvas')!.getBoundingClientRect().top)).toBe(0)
  })

  test('at phone width the menu is a sheet across the bottom', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { topBar: true } })
      window.chart.openIndicatorMenu()
      await window.chart.ready()
    })
    const box = await page.getByRole('dialog', { name: 'Indicators' }).boundingBox()
    expect(box).toMatchObject({ x: 0, width: 390 })
    expect(Math.round(box!.y + box!.height)).toBe(700)
  })

  test('the top bar chunk is not fetched when neither the top bar nor the menu is asked for', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { indicatorMenu: { favorites: ['RSI'] } } })
      await window.chart.ready()
      await window.settled()
    })
    await page.waitForTimeout(500)
    expect(watch.chunks()).not.toContain('top-bar-feature')
    expect(await page.evaluate(() => document.querySelector('.candl-topbar, .candl-imodal-back'))).toBeNull()
  })
})

test.describe('the logo', () => {
  test('at the bottom left of the price chart, above the time axis, a labelled link to candl.live in a new tab', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      await window.chart.ready()
      await window.settled()
    })
    const logo = page.getByRole('link', { name: 'CandL' })
    await expect(logo).toHaveAttribute('href', 'https://candl.live/')
    await expect(logo).toHaveAttribute('target', '_blank')
    await expect(logo).toHaveAttribute('rel', 'noopener')
    const box = (await logo.boundingBox())!
    // Right of the drawing sidebar, clear of the time axis at the foot.
    expect(box.x).toBeGreaterThanOrEqual(48)
    // The mark 28 px high and the word in 18 px, in a 36 px box.
    expect(box.height).toBe(36)
    expect(await logo.locator('svg').evaluate((element) => element.getBoundingClientRect().height)).toBe(28)
    expect(await logo.evaluate((element) => getComputedStyle(element).fontSize)).toBe('18px')
    const axis = await page.evaluate(() => (window.chart as unknown as { surface: { timeAxisHeight(): number } }).surface.timeAxisHeight())
    expect(box.y + box.height).toBeLessThanOrEqual(700 - axis)
    expect(await logo.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
    // On the picture too: without it the picture differs.
    const withLogo = await page.evaluate(() => window.chart.toImage())
    await page.evaluate(() => window.chart.setLogo(false))
    await expect(logo).toHaveCount(0)
    expect(await page.evaluate(() => window.chart.toImage())).not.toBe(withLogo)
    expect(await page.evaluate(() => window.chart.getLogo())).toEqual({ show: false, link: 'https://candl.live/' })
    // No link: a labelled picture.
    await page.evaluate(() => window.chart.setLogo({ link: null }))
    await expect(page.getByRole('img', { name: 'CandL' })).toBeVisible()
  })

  test('sits above indicator panes, on the price chart, and follows the theme', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart')
      window.chart.createIndicator('RSI')
      await window.chart.ready()
      await window.settled()
    })
    const logo = page.getByRole('link', { name: 'CandL' })
    const paneTop = (): Promise<number | null> => page.evaluate(() => (window.chart as unknown as { indicators: { paneRegions(): Array<{ top: number }> } }).indicators.paneRegions()[0]?.top ?? null)
    await expect.poll(paneTop).not.toBeNull()
    const pane = (await paneTop()) as number
    const box = (await logo.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(pane)
    const stop = (): Promise<string | null> => logo.locator('stop').first().getAttribute('stop-color')
    expect(await stop()).toBe('#7c3aed')
    await page.evaluate(() => window.chart.setTheme('dark'))
    expect(await stop()).toBe('#a78bfa')
  })
})
