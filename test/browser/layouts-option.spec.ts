import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// Layouts on a chart made by init(): with the `layouts` option its top bar has the layout button and the desktops
// menu; their first use turns the chart into a workspace (fetched then), the chart as chart 1, and the container's
// workspace opens again on the next visit. Without the option a chart has neither.

async function chart(page: Page, layouts = true): Promise<void> {
  await page.evaluate(async (layouts) => {
    const options: Record<string, unknown> = { topBar: true }
    if (layouts) options.layouts = { onWorkspace: (ws: unknown) => ((window as unknown as { ws: unknown }).ws = ws) }
    window.makeChart('chart', { options })
    await window.chart.ready()
    await window.settled()
  }, layouts)
}

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Chart tools' })

test.describe('layouts on a chart of its own', () => {
  test('with layouts, its top bar has the layout and desktops buttons; nothing of the workspace is fetched until one is pressed', async ({ page }) => {
    const watch = await openHarness(page)
    await chart(page)
    await expect(bar(page).locator('button[data-item="layout"]')).toHaveAttribute('aria-label', 'Chart layout: Single chart')
    await expect(bar(page).locator('button[data-item="desktops"]')).toHaveText('Default')
    expect(await page.evaluate(() => window.chart.getTopBar().items)).not.toContain('layout')
    expect(watch.chunks().filter((name) => name.startsWith('workspace') || name === 'from-chart')).toEqual([])
    // The order: layout before the picture, desktops before full screen.
    expect(await bar(page).locator('button[data-item]').evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.item)))
      .toEqual(['periods', 'chartType', 'indicators', 'layout', 'screenshot', 'desktops', 'fullscreen'])
  })

  test('the layout button turns the chart into a workspace keeping its state as chart 1, and its menu opens; two charts from there', async ({ page }) => {
    const watch = await openHarness(page)
    await chart(page)
    const before = await page.evaluate(() => {
      window.chart.createIndicator('RSI')
      window.chart.setStyles({ candle: { type: 'line' }, sessionBreaks: { color: '#ff00ff' } })
      const state = window.chart.getState()
      return { symbol: state.symbol, period: state.period, styles: state.styles, indicators: state.indicators.map((entry) => entry.name) }
    })
    await bar(page).locator('button[data-item="layout"]').click()
    const menu = page.getByRole('menu', { name: 'Chart layout' })
    await expect(menu).toBeVisible()
    expect(watch.chunks()).toContain('from-chart')
    expect(await page.evaluate(() => window.chart.isDisposed())).toBe(true)
    const first = () => page.evaluate(() => {
      const ws = (window as unknown as { ws: { charts(): Array<typeof window.chart> } }).ws
      const state = ws.charts()[0].getState()
      return { symbol: state.symbol, period: state.period, styles: state.styles, indicators: state.indicators.map((entry) => entry.name) }
    })
    await expect.poll(first).toEqual(before)
    await menu.getByRole('menuitemradio', { name: 'Two side by side' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { ws: { charts(): unknown[] } }).ws.charts().length)).toBe(2)
    expect(await first()).toEqual(before)
    // Its data loader went with it: the new chart has bars.
    await expect.poll(() => page.evaluate(() => (window as unknown as { ws: { charts(): Array<typeof window.chart> } }).ws.charts()[1].getDataList().length)).toBeGreaterThan(0)
    await expect(page.locator('.candl-ws-cell')).toHaveCount(2)
  })

  test('the desktops button turns it into a workspace too, with its desktops menu open', async ({ page }) => {
    await openHarness(page)
    await chart(page)
    await bar(page).locator('button[data-item="desktops"]').click()
    await expect(page.getByRole('menu', { name: 'Workspaces' })).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { ws: { getDesktops(): unknown[] } }).ws.getDesktops())).toEqual([{ id: 'default', name: 'Default', active: true }])
  })

  test('the workspace is kept for the container and opens again on the next visit, as it was left', async ({ page }) => {
    await openHarness(page)
    await chart(page)
    await bar(page).locator('button[data-item="layout"]').click()
    await page.getByRole('menu', { name: 'Chart layout' }).getByRole('menuitemradio', { name: 'Two by two' }).click()
    await expect(page.locator('.candl-ws-cell')).toHaveCount(4)
    await page.reload()
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    await chart(page)
    await expect(page.locator('.candl-ws-cell')).toHaveCount(4)
    expect(await page.evaluate(() => (window as unknown as { ws: { getLayout(): string } }).ws.getLayout())).toBe('4')
  })

  test('without the option (the default): no layout or desktops button, and nothing kept is opened', async ({ page }) => {
    const watch = await openHarness(page)
    // Even with a workspace kept for the container.
    await page.evaluate(() => localStorage.setItem('candl-charts.layouts.v1.chart', JSON.stringify({ version: 1, active: 'default', desktops: [{ id: 'default', name: 'Default', layout: '2h', charts: [] }] })))
    await chart(page, false)
    await expect(bar(page).locator('button[data-item="indicators"]')).toBeVisible()
    await expect(page.locator('.candl-ws')).toHaveCount(0)
    await expect(bar(page).locator('button[data-item="layout"]')).toHaveCount(0)
    await expect(bar(page).locator('button[data-item="desktops"]')).toHaveCount(0)
    expect(watch.chunks().filter((name) => name.startsWith('workspace') || name === 'from-chart')).toEqual([])
  })

  test('toWorkspace(chart, { layout }) does the same from code', async ({ page }) => {
    await openHarness(page)
    await chart(page, false)
    const count = await page.evaluate(async () => {
      const lib = (window as unknown as { lib: { toWorkspace(chart: unknown, options: unknown): Promise<{ charts(): unknown[] } | null> } }).lib
      const ws = await lib.toWorkspace(window.chart, { layout: '3h' })
      return ws?.charts().length
    })
    expect(count).toBe(3)
  })
})
