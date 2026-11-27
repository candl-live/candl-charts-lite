import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// The chart settings dialog: it shows what init() was given, and its changes go through setStyles,
// setLegend and setCrosshair (getStyles reads them back); Cancel puts them back.

async function open(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async (options) => {
    window.makeChart('chart', { options })
    await window.chart.ready()
    await window.settled()
    window.chart.openChartSettings()
  }, options)
  await expect(page.getByRole('dialog', { name: 'Chart settings' })).toBeVisible()
}

const row = (page: Page, id: string) => page.locator(`[data-settings-row="${id}"]`)

test.describe('chart settings', () => {
  test('shows the init options: candle colours, the grid, the watermark, the legend and crosshair', async ({ page }) => {
    await open(page, {
      styles: { candle: { bar: { upColor: '#26a69a' } }, grid: { horizontal: { show: false } }, watermark: { show: true, text: '@desk' } },
      legend: { volume: false }, crosshair: { show: false },
    })
    await expect(row(page, 'body').locator('[data-colour="body-up"]')).toHaveAttribute('title', '#26A69A')
    await page.getByRole('tab', { name: 'Canvas' }).click()
    await expect(row(page, 'grid-horizontal').getByRole('checkbox')).not.toBeChecked()
    await expect(row(page, 'grid-vertical').getByRole('checkbox')).toBeChecked()
    await expect(row(page, 'watermark').getByRole('checkbox')).toBeChecked()
    await expect(row(page, 'watermark-text').locator('input')).toHaveValue('@desk')
    await expect(row(page, 'crosshair').getByRole('checkbox')).not.toBeChecked()
    await page.getByRole('tab', { name: 'Status line' }).click()
    await expect(row(page, 'volume').getByRole('checkbox')).not.toBeChecked()
    await expect(row(page, 'bar-change').getByRole('checkbox')).toBeChecked()
  })

  test('changes candle colours, the watermark and the grid through the API; Cancel puts them back, Ok keeps them', async ({ page }) => {
    await open(page)
    // A candle colour from the palette.
    await row(page, 'body').locator('[data-colour="body-up"]').click()
    await page.getByRole('dialog', { name: 'Body, up' }).locator('[data-colour-hex]').fill('#123456')
    await page.getByRole('dialog', { name: 'Body, up' }).locator('[data-colour-hex]').press('Enter')
    expect(await page.evaluate(() => window.chart.getStyles().candle.bar.upColor)).toBe('#123456')
    await page.getByRole('dialog', { name: 'Body, up' }).getByRole('button', { name: 'Done' }).click()
    // The grid and the watermark.
    await page.getByRole('tab', { name: 'Canvas' }).click()
    await row(page, 'grid-vertical').getByRole('checkbox').uncheck()
    expect(await page.evaluate(() => window.chart.getStyles().grid.vertical.show)).toBe(false)
    await row(page, 'watermark').getByRole('checkbox').check()
    await row(page, 'watermark-text').locator('input').fill('candles')
    await row(page, 'watermark-size').getByRole('button').click()
    await page.getByRole('menuitemradio', { name: 'Large' }).click()
    expect(await page.evaluate(() => window.chart.getStyles().watermark)).toMatchObject({ show: true, text: 'candles', size: 'large' })
    // Cancel: everything as it was.
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toHaveCount(0)
    expect(await page.evaluate(() => {
      const styles = window.chart.getStyles()
      return [styles.candle.bar.upColor, styles.grid.vertical.show, styles.watermark.show, window.chart.getLegend().volume]
    })).toEqual([null, true, false, true])
    // Ok keeps them.
    await page.evaluate(() => window.chart.openChartSettings())
    await page.getByRole('tab', { name: 'Canvas' }).click()
    await row(page, 'grid-horizontal').getByRole('checkbox').uncheck()
    await page.getByRole('button', { name: 'Ok' }).click()
    expect(await page.evaluate(() => window.chart.getStyles().grid.horizontal.show)).toBe(false)
  })

  test('the keyboard: the search box has focus; arrows move along the tabs; Escape closes and cancels', async ({ page }) => {
    await open(page)
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Search settings')
    await page.keyboard.type('watermark')
    await expect(row(page, 'watermark')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-settings-search]')).toHaveValue('')
    await page.getByRole('tab', { name: 'Symbol' }).focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('tab', { name: 'Status line' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tab', { name: 'Status line' })).toBeFocused()
    await row(page, 'volume').getByRole('checkbox').uncheck()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Chart settings' })).toHaveCount(0)
    expect(await page.evaluate(() => window.chart.getLegend().volume)).toBe(true)
  })

  test('fits a phone: the tabs go across the top, the window the chart\'s width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await open(page)
    const [dialog, tabs] = await Promise.all([page.getByRole('dialog', { name: 'Chart settings' }).boundingBox(), page.getByRole('tablist').boundingBox()])
    expect(dialog!.width).toBeLessThanOrEqual(390 - 16)
    expect(tabs!.height).toBeLessThan(40)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
