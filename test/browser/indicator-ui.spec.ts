import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// The indicator popup (adding by search and by keyboard, favourites) and an indicator's settings
// dialog (an input, a line's colour, Cancel and Ok), each through the chart's own methods.

const indicators = (page: Page): Promise<Array<{ name: string; params: Record<string, number>; visible: boolean; colors?: Record<string, string> }>> =>
  page.evaluate(() => window.chart.getIndicators())

async function chart(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options: { topBar: true, ...options } })
    await window.chart.ready()
    await window.settled()
  }, options)
}

test.describe('the indicator popup', () => {
  test('adds by search: the top match with Enter, any row with a press; it stays open for more', async ({ page }) => {
    await chart(page)
    await page.getByRole('button', { name: 'Indicators' }).click()
    const dialog = page.getByRole('dialog', { name: 'Indicators' })
    await expect(dialog).toBeVisible()
    await page.keyboard.type('rsi')
    await expect(dialog.locator('.candl-imodal-head')).toHaveText(/result/)
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await indicators(page)).map((entry) => entry.name)).toEqual(['RSI'])
    await page.getByRole('searchbox', { name: 'Search indicators' }).fill('bollinger')
    await dialog.getByRole('button', { name: 'Add Bollinger Bands', exact: true }).click()
    await expect.poll(async () => (await indicators(page)).map((entry) => entry.name)).toEqual(['RSI', 'BOLL'])
    await expect(dialog).toBeVisible()
    await page.getByRole('searchbox', { name: 'Search indicators' }).fill('nothing like this')
    await expect(dialog.getByText('No indicators match “nothing like this”')).toBeVisible()
  })

  test('the keyboard: Down from the search into the rows, Up and Down between them, Enter adds; Escape closes and gives focus back', async ({ page }) => {
    await chart(page)
    const button = page.getByRole('button', { name: 'Indicators' })
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('searchbox', { name: 'Search indicators' })).toBeFocused()
    const rows = page.locator('.candl-imodal-choice')
    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(0)).toBeFocused()
    await expect(rows.nth(0)).toHaveAttribute('aria-label', 'Add Simple Moving Average')
    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(1)).toBeFocused()
    await expect(rows.nth(1)).toHaveAttribute('aria-label', 'Add Exponential Moving Average')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await indicators(page)).map((entry) => entry.name)).toEqual(['EMA'])
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('searchbox', { name: 'Search indicators' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeHidden()
    await expect(button).toBeFocused()
  })

  test('a star makes a favourite, listed first and kept in this browser; exclude leaves one out', async ({ page }) => {
    await chart(page, { indicatorMenu: { exclude: ['MACD'] } })
    await page.evaluate(() => window.chart.openIndicatorMenu())
    const dialog = page.getByRole('dialog', { name: 'Indicators' })
    await expect(dialog.getByRole('button', { name: 'Add MACD' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Add Relative Strength Index to favourites' }).click()
    await expect(dialog.locator('.candl-imodal-section').first().locator('.candl-imodal-toggle')).toContainText('Favourites')
    await expect(dialog.getByRole('button', { name: 'Remove Relative Strength Index from favourites' }).first()).toHaveAttribute('aria-pressed', 'true')
    expect(await dialog.locator('.candl-imodal-section').first().locator('.candl-imodal-badge').allTextContents()).toEqual(['RSI'])
    expect(await page.evaluate(() => localStorage.getItem('candl-charts.indicator-favourites.v1'))).toBe('["RSI"]')
    // A section folds.
    const all = dialog.getByRole('button', { name: /All indicators/ })
    await all.click()
    await expect(all).toHaveAttribute('aria-expanded', 'false')
  })
})

test.describe('the indicator settings', () => {
  async function withRsi(page: Page): Promise<string> {
    await chart(page, { rightBar: { open: 'layers' } })
    return page.evaluate(async () => {
      const id = window.chart.createIndicator('RSI') as string
      await window.chart.ready()
      // Its script and its first run: the dialog's labels and lines come with them.
      for (let tries = 0; tries < 100 && !document.querySelector('#chart [data-row-button]'); tries += 1) await new Promise((done) => setTimeout(done, 30))
      return id
    })
  }

  test('an input changes the indicator through updateIndicator; Cancel puts it back, Ok keeps it', async ({ page }) => {
    const id = await withRsi(page)
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    const dialog = page.getByRole('dialog', { name: 'Relative Strength Index' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('tab', { name: 'Inputs' })).toHaveAttribute('aria-selected', 'true')
    const length = dialog.getByLabel('RSI Length')
    await length.fill('21')
    await length.press('Tab')
    expect((await indicators(page))[0].params.period).toBe(21)
    // An empty field isn't a number: it is put back.
    await length.fill('')
    await length.press('Tab')
    await expect(length).toHaveValue('21')
    // A choice: Source, from its drop-down.
    await dialog.getByRole('button', { name: /^Source/ }).click()
    await page.getByRole('menuitemradio', { name: 'Open' }).click()
    expect((await indicators(page))[0].params.source).not.toBe(0)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect((await indicators(page))[0].params).toMatchObject({ period: 14, source: 0 })
    // Again, and Ok keeps it.
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    await dialog.getByLabel('RSI Length').fill('30')
    await dialog.getByLabel('RSI Length').press('Enter')
    await dialog.getByRole('button', { name: 'Ok' }).click()
    expect((await indicators(page))[0].params.period).toBe(30)
  })

  test('a line\'s colour from the palette; Escape cancels it; the Visibility tab shows and hides it; the Layers row opens it', async ({ page }) => {
    const id = await withRsi(page)
    // From the Layers panel's row.
    await page.locator('.candl-layers-row[data-kind="indicator"]').hover()
    await page.locator('.candl-layers-row[data-kind="indicator"] [data-action="settings"]').click()
    const dialog = page.getByRole('dialog', { name: 'Relative Strength Index' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('tab', { name: 'Style' }).click()
    await dialog.getByRole('button', { name: 'RSI colour' }).click()
    const palette = page.getByRole('dialog', { name: 'RSI colour' })
    await palette.getByRole('textbox', { name: 'Hex colour' }).fill('#2962ff')
    await palette.getByRole('textbox', { name: 'Hex colour' }).press('Enter')
    await expect.poll(async () => JSON.stringify((await indicators(page))[0].colors ?? {})).toContain('#2962ff')
    await palette.getByRole('button', { name: 'Done' }).click()
    await dialog.getByRole('tab', { name: 'Visibility' }).click()
    await dialog.getByRole('checkbox', { name: 'Show on the chart' }).uncheck()
    expect((await indicators(page))[0].visible).toBe(false)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    const after = (await indicators(page))[0]
    expect(after.visible).toBe(true)
    expect(JSON.stringify(after.colors ?? {})).not.toContain('#2962ff')
    expect(await page.evaluate((id) => window.chart.getIndicators()[0].id === id, id)).toBe(true)
  })

  test('the gear on the indicator\'s legend row opens its settings, as on candl.live', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { controls: { indicator: { show: 'always' } } } })
      window.chart.createIndicator('RSI')
      await window.chart.ready()
      for (let tries = 0; tries < 100 && !document.querySelector('#chart [data-row-button="settings"]'); tries += 1) await new Promise((done) => setTimeout(done, 30))
    })
    const gear = page.locator('#chart [data-row-button="settings"]')
    await expect(gear).toHaveAttribute('aria-label', 'Settings')
    await gear.click()
    await expect(page.getByRole('dialog', { name: 'Relative Strength Index' })).toBeVisible()
  })
})
