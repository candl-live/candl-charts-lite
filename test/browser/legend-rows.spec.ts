import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// The indicators' legend rows, as candl.live has them: a dash in the indicator's colour, its name and inputs, its
// value, then eye, gear, { } and × while the pointer is on the row (always on a touch screen), on a rounded backing.

interface Group { id: string; left: number; top: number; height: number; buttons: string[] }

const ROW_LABELS = ['Hide indicator', 'Settings', 'Source code', 'Remove indicator']

/** A dark chart with SMA 9 over the price and RSI in a pane (and what `extra` adds), once their rows have buttons. */
async function chart(page: Page, options: Record<string, unknown> = {}, extra = ''): Promise<void> {
  await openHarness(page)
  await page.evaluate(async ({ options, extra }) => {
    window.makeChart('chart', { options: { theme: 'dark', ...options } })
    window.chart.createIndicator('SMA', { period: 9 })
    window.chart.createIndicator('RSI')
    if (extra) new Function(extra)()
    await window.chart.ready()
    const want = window.chart.getIndicators().length
    for (let tries = 0; tries < 200 && document.querySelectorAll('#chart [data-row]').length < want; tries += 1) await new Promise((done) => setTimeout(done, 30))
    await window.drawn()
  }, { options, extra })
}

const groups = (page: Page): Promise<Group[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#chart [data-row]')].map((group) => {
  const box = group.getBoundingClientRect()
  return { id: group.dataset.row ?? '', left: box.left, top: box.top, height: box.height, buttons: [...group.querySelectorAll('button')].map((button) => button.getAttribute('aria-label') ?? '') }
}))

/** The brightest ink on the canvases over the row's name and value (0–255). */
const inkAt = (page: Page, x0: number, x1: number, y: number): Promise<number> => page.evaluate(({ x0, x1, y }) => {
  let best = 0
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>('#chart canvas')) {
    const box = canvas.getBoundingClientRect()
    const scale = canvas.width / box.width
    const context = canvas.getContext('2d')
    if (!context || box.width === 0) continue
    const data = context.getImageData(Math.round((x0 - box.left) * scale), Math.round((y - 6 - box.top) * scale), Math.round((x1 - x0) * scale), Math.round(12 * scale)).data
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) best = Math.max(best, Math.min(data[i], data[i + 1], data[i + 2]))
  }
  return best
}, { x0, x1, y })

const opacity = (page: Page, id: string): Promise<string> => page.evaluate((id) => getComputedStyle(document.querySelector(`#chart [data-row="${id}"]`)!).opacity, id)

test.describe('the legend rows', () => {
  test('on the price chart and in a pane: eye, gear, { } and × after the name and value, shown on the row under the pointer', async ({ page }) => {
    await chart(page)
    const [sma, rsi] = await groups(page)
    expect(sma.buttons).toEqual(ROW_LABELS)
    expect(rsi.buttons).toEqual(ROW_LABELS)
    // The RSI row is in its pane, under the price chart's.
    expect(rsi.top).toBeGreaterThan(sma.top + 200)
    // Each button is candl.live's: 20 px, 1 px apart.
    const sizes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#chart [data-row] button')].slice(0, 2).map((button) => button.getBoundingClientRect()))
    expect(sizes[0].width).toBe(20)
    expect(sizes[1].left - sizes[0].right).toBe(1)
    // Hidden until the pointer is on the row's name or value; then that row's only.
    expect(await opacity(page, sma.id)).toBe('0')
    await page.mouse.move(sma.left - 30, sma.top + sma.height / 2)
    await expect.poll(() => opacity(page, sma.id)).toBe('1')
    expect(await opacity(page, rsi.id)).toBe('0')
    await page.mouse.move(rsi.left - 30, rsi.top + rsi.height / 2)
    await expect.poll(() => opacity(page, rsi.id)).toBe('1')
    expect(await opacity(page, sma.id)).toBe('0')
    // The text is there on the canvas: a dash, the name, the value.
    expect(await inkAt(page, 20, sma.left - 4, sma.top + sma.height / 2)).toBeGreaterThan(180)
  })

  test('the eye hides the indicator (eye-off, the name and value faint) and shows it again; × removes it', async ({ page }) => {
    await chart(page)
    const [sma] = await groups(page)
    const y = sma.top + sma.height / 2
    const before = await inkAt(page, 20, sma.left - 4, y)
    await page.mouse.move(sma.left - 30, y)
    const eye = page.locator(`#chart [data-row="${sma.id}"] [data-row-button="visibility"]`)
    await eye.click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators()[0].visible)).toBe(false)
    await expect(eye).toHaveAttribute('aria-label', 'Show indicator')
    await expect(eye.locator('path').first()).toHaveAttribute('d', /^M5\.5 5\.5L18\.5 18\.5/)
    await page.mouse.move(700, 500)
    await page.evaluate(() => window.drawn())
    const faint = await inkAt(page, 20, sma.left - 4, y)
    expect(faint).toBeLessThan(before * 0.7)
    expect(faint).toBeGreaterThan(20)
    await page.mouse.move(sma.left - 30, y)
    await eye.click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators()[0].visible)).toBe(true)
    await page.locator(`#chart [data-row="${sma.id}"] [data-row-button="remove"]`).click()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators().map((indicator) => indicator.name))).toEqual(['RSI'])
  })

  test('the gear opens the settings; in a pane too', async ({ page }) => {
    await chart(page)
    const [, rsi] = await groups(page)
    await page.mouse.move(rsi.left - 30, rsi.top + rsi.height / 2)
    await page.locator(`#chart [data-row="${rsi.id}"] [data-row-button="settings"]`).click()
    await expect(page.getByRole('dialog', { name: 'Relative Strength Index' })).toBeVisible()
  })

  test('{ } opens a built-in\'s script in the script editor, read-only', async ({ page }) => {
    await chart(page)
    const [, rsi] = await groups(page)
    await page.mouse.move(rsi.left - 30, rsi.top + rsi.height / 2)
    await page.locator(`#chart [data-row="${rsi.id}"] [data-row-button="source"]`).click()
    await expect(page.getByRole('dialog', { name: 'Indicators' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Custom' })).toHaveAttribute('aria-selected', 'true')
    const code = page.getByRole('textbox', { name: 'Relative Strength Index · Script code' })
    await expect(code).toHaveJSProperty('readOnly', true)
    await expect(code).toHaveValue(/\/\/@version/)
  })

  test('with the editor off, { } shows a built-in\'s script, read-only, and Copy puts it on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await chart(page, { indicatorMenu: { editor: false } })
    const [, rsi] = await groups(page)
    await page.mouse.move(rsi.left - 30, rsi.top + rsi.height / 2)
    await page.locator(`#chart [data-row="${rsi.id}"] [data-row-button="source"]`).click()
    const dialog = page.getByRole('dialog', { name: 'Relative Strength Index' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Source code')
    const code = dialog.locator('pre')
    await expect(code).toContainText('//@version')
    await expect(code).toContainText('plot(')
    expect(await code.evaluate((element) => getComputedStyle(element).fontFamily)).toMatch(/mono|Menlo|Consolas/i)
    const text = await code.textContent()
    await dialog.getByRole('button', { name: 'Copy' }).click()
    await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('{ } on a custom indicator shows the function it was made from', async ({ page }) => {
    await chart(page, {}, "window.chart.createCustomIndicator('DOUBLE', (bars) => bars.map((bar) => bar.close * 2), { pane: 'main' })")
    const rows = await groups(page)
    const custom = rows.find((row) => !row.id.startsWith('sma') && !row.id.startsWith('rsi'))!
    expect(custom.buttons).toEqual(ROW_LABELS)
    await page.mouse.move(custom.left - 30, custom.top + custom.height / 2)
    await page.locator(`#chart [data-row="${custom.id}"] [data-row-button="source"]`).click()
    await expect(page.getByRole('dialog', { name: 'DOUBLE' }).locator('pre')).toHaveText('(bars) => bars.map((bar) => bar.close * 2)')
  })

  test('controls.indicator.buttons trims the set; show: always keeps them in view', async ({ page }) => {
    await chart(page, { controls: { indicator: { show: 'always', buttons: ['visibility', 'remove'] } } })
    const [sma, rsi] = await groups(page)
    expect(sma.buttons).toEqual(['Hide indicator', 'Remove indicator'])
    expect(rsi.buttons).toEqual(['Hide indicator', 'Remove indicator'])
    expect(await opacity(page, sma.id)).toBe('1')
    await page.evaluate(() => window.chart.setControls({ indicator: { buttons: ['source'] } }))
    await expect.poll(async () => (await groups(page))[0].buttons).toEqual(['Source code'])
  })

  test('the keyboard: one Tab stop a row, the arrows along it and to the next, the eye keeps the focus', async ({ page }) => {
    await chart(page)
    const [sma] = await groups(page)
    const first = page.locator(`#chart [data-row="${sma.id}"] button`).first()
    await first.focus()
    expect(await opacity(page, sma.id)).toBe('1')
    const tabStops = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#chart [data-row] button')].filter((button) => button.tabIndex === 0).length)
    expect(tabStops).toBe(2)
    await page.keyboard.press('ArrowRight')
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'Settings')
    await page.keyboard.press('ArrowDown')
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'Settings')
    expect(await page.evaluate(() => document.activeElement?.closest<HTMLElement>('[data-row]')?.dataset.row)).toMatch(/^rsi/)
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators()[1].visible)).toBe(false)
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', 'Show indicator')
  })

  test('the buttons\' names follow the page\'s language', async ({ page }) => {
    await chart(page)
    await page.evaluate(() => window.lib.setLocale({ words: { indicatorSource: 'Code source', hideIndicator: 'Masquer' } }))
    await expect.poll(async () => (await groups(page))[0].buttons).toEqual(['Masquer', 'Settings', 'Code source', 'Remove indicator'])
  })
})

test.describe('the legend rows on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 800, height: 700 } })

  test('show their buttons without a hover, larger and further apart, and a tap works', async ({ page }) => {
    await chart(page)
    const [sma] = await groups(page)
    expect(await opacity(page, sma.id)).toBe('1')
    const sizes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#chart [data-row] button')].slice(0, 2).map((button) => button.getBoundingClientRect()))
    expect(sizes[0].width).toBe(28)
    expect(sizes[1].left - sizes[0].right).toBe(6)
    await page.locator(`#chart [data-row="${sma.id}"] [data-row-button="visibility"]`).tap()
    await expect.poll(() => page.evaluate(() => window.chart.getIndicators()[0].visible)).toBe(false)
  })
})
