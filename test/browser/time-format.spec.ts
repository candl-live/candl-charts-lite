import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// 12 or 24 hours (Chart settings > Scales and lines > Time hours format, styles.hour12): every time the chart
// writes follows it. The time axis and the crosshair's time tag are drawn on canvases, so the texts are read
// as the page draws them, per canvas.

const TWENTY_FOUR = /^\d{1,2}:\d{2}$/
const TWELVE = /^\d{1,2}:\d{2} (AM|PM)$/

declare global {
  interface Window {
    drawnTexts: Map<HTMLCanvasElement, string[]>
  }
}

async function open(page: Page, query = ''): Promise<void> {
  await page.addInitScript(() => {
    window.drawnTexts = new Map()
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      const list = window.drawnTexts.get(this.canvas as HTMLCanvasElement) ?? []
      list.push(String(text))
      window.drawnTexts.set(this.canvas as HTMLCanvasElement, list)
      return fillText.call(this, text, ...rest)
    }
  })
  await openHarness(page, query)
}

/** The times each chart in the page draws (texts with a clock in them), after a fresh paint of every chart. */
async function times(page: Page): Promise<string[][]> {
  return page.evaluate(async () => {
    window.drawnTexts.clear()
    const charts = window.ws ? window.ws.charts() : [window.chart]
    for (const chart of charts) chart.surface.invalidate()
    await window.drawn(3)
    return charts.map((chart: { surface: { canvas?: HTMLCanvasElement } }, index: number) => {
      const root = window.ws ? document.querySelectorAll('#ws .candl-ws-cell')[index] ?? document : document
      const out: string[] = []
      for (const [canvas, texts] of window.drawnTexts) if (root === document || root.contains(canvas)) out.push(...texts)
      return [...new Set(out.filter((text) => /\d:\d\d/.test(text)))]
    })
  })
}

/** The clock part of a time: a tick label as it is, the crosshair's tag ("Thu 01 Jan '26  14:30") after its date. */
const clockOf = (text: string): string => text.split('  ').pop()!

function expectHours(labels: string[], hour12: boolean): void {
  expect(labels.length).toBeGreaterThan(0)
  for (const label of labels) {
    if (hour12) expect(clockOf(label)).toMatch(TWELVE)
    else {
      expect(clockOf(label)).toMatch(TWENTY_FOUR)
      expect(label).not.toMatch(/AM|PM/)
    }
  }
}

/** The crosshair over the middle of the chart: its time tag is drawn on the time axis. */
async function hover(page: Page): Promise<void> {
  const box = (await page.locator('#chart canvas').first().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.evaluate(() => window.drawn(3))
}

test.describe('12 or 24 hours', () => {
  test('24 hours by default: the time axis and the crosshair tag show 14:30, never AM or PM', async ({ page }) => {
    await open(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { count: 1500 })
      await window.settled()
    })
    await hover(page)
    const [labels] = await times(page)
    expectHours(labels, false)
    // The crosshair's tag is among them: a date, then the time.
    expect(labels.some((label) => label.includes('  '))).toBe(true)
    expect(await page.evaluate(() => window.chart.getStyles().hour12)).toBe(false)
  })

  test('from init options, setStyles and setState; at once from Chart settings', async ({ page }) => {
    await open(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { styles: { hour12: true }, bottomBar: true } })
      await window.chart.ready()
      await window.settled()
    })
    await hover(page)
    expectHours((await times(page))[0], true)
    await expect(page.locator('.candl-bottombar-clock')).toHaveText(/^\d{1,2}:\d{2}:\d{2} (AM|PM) UTC$/)

    // getState keeps it; setState puts it back.
    const state = await page.evaluate(() => window.chart.getState())
    expect(state.styles.hour12).toBe(true)
    await page.evaluate(() => window.chart.setStyles({ hour12: false }))
    expectHours((await times(page))[0], false)
    await expect(page.locator('.candl-bottombar-clock')).toHaveText(/^\d{2}:\d{2}:\d{2} UTC$/)
    await page.evaluate((state) => window.chart.setState(state), state)
    expectHours((await times(page))[0], true)

    // The dialog: 24-hours, then the chart draws 24 hours before the dialog closes.
    await page.evaluate(() => window.chart.openChartSettings())
    await page.getByRole('tab', { name: 'Scales and lines' }).click()
    const hours = page.locator('[data-settings-row="hours"]')
    await expect(hours).toContainText('12-hours')
    await hours.locator('[data-choice="hours"]').click()
    await page.getByText('24-hours', { exact: true }).last().click()
    await expect(hours).toContainText('24-hours')
    expectHours((await times(page))[0], false)
    await expect(page.locator('.candl-bottombar-clock')).toHaveText(/^\d{2}:\d{2}:\d{2} UTC$/)
    expect(await page.evaluate(() => window.chart.getStyles().hour12)).toBe(false)
  })

  test('every chart of a workspace: set on one chart, the others follow, new charts and setState too', async ({ page }) => {
    await open(page, '?ws')
    await page.evaluate(async () => {
      await window.makeWorkspace({ layout: '2h' })
      await Promise.all(window.ws.charts().map((chart: { ready(): Promise<void> }) => chart.ready()))
    })
    await expect.poll(async () => (await times(page)).every((labels) => labels.length > 0)).toBe(true)
    for (const labels of await times(page)) expectHours(labels, false)

    await page.evaluate(() => window.ws.activeChart().setStyles({ hour12: true }))
    const charts = await times(page)
    expect(charts).toHaveLength(2)
    for (const labels of charts) expectHours(labels, true)
    expect(await page.evaluate(() => window.ws.charts().map((chart: { getStyles(): { hour12: boolean } }) => chart.getStyles().hour12))).toEqual([true, true])

    // A bigger layout: the new charts take it too.
    const saved = await page.evaluate(() => window.ws.getState())
    await page.evaluate(() => window.ws.setLayout('4'))
    expect(await page.evaluate(() => window.ws.charts().map((chart: { getStyles(): { hour12: boolean } }) => chart.getStyles().hour12))).toEqual([true, true, true, true])

    // Back to 24 hours from the second chart; then a workspace state kept with 12 hours puts 12 back on all.
    await page.evaluate(() => window.ws.charts()[1].setStyles({ hour12: false }))
    expect(await page.evaluate(() => window.ws.charts().map((chart: { getStyles(): { hour12: boolean } }) => chart.getStyles().hour12))).toEqual([false, false, false, false])
    await page.evaluate((state) => window.ws.setState(state), saved)
    for (const labels of await times(page)) expectHours(labels, true)
  })
})
