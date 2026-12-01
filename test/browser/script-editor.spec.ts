import { expect, test, type Page } from '@playwright/test'
import { openHarness, type Watch } from './support'

// The script editor on the indicator popup's Custom tab, as candl.live has it: write a script, see it drawn and its
// mistakes marked on their line, keep it in the list (saved in localStorage), and open an indicator's code from its
// legend row's { }: a built-in read-only (Edit, Save as copy), a saved script editable.

const SMA = 'const n = input.int("length", "Length", 5, { min: 1 });\nplot(ta.sma(close, n), { name: "Mine" });'

/** A dark chart with its bars in; `extra` runs after it is made. */
async function chart(page: Page, options: Record<string, unknown> = {}, extra = ''): Promise<Watch> {
  const watch = await openHarness(page)
  await page.evaluate(async ({ options, extra }) => {
    window.makeChart('chart', { options: { theme: 'dark', ...options } })
    if (extra) new Function(extra)()
    await window.settled()
  }, { options, extra })
  return watch
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Indicators' })
const code = (page: Page) => page.getByRole('textbox', { name: /Script code$/ })
const status = (page: Page) => page.locator('[data-se-status]')

async function openCustom(page: Page): Promise<void> {
  await page.evaluate(() => window.chart.openIndicatorMenu())
  await expect(dialog(page)).toBeVisible()
  await page.getByRole('tab', { name: 'Custom' }).click()
  await expect(code(page)).toBeVisible()
}

/** Replace the editor's code with `text`, as typing it would. */
async function write(page: Page, text: string): Promise<void> {
  await code(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await code(page).fill(text)
}

const indicators = (page: Page) => page.evaluate(() => window.chart.getIndicators())
const scripts = (page: Page) => page.evaluate(() => window.chart.getCustomScripts())
/** Whether an indicator's first line has values on the chart. */
const drawsValues = (page: Page, uid: string) => page.evaluate((uid) => {
  const layer = (window.chart as unknown as { indicators: { results: Map<string, { outputs: Array<{ values: Array<number | null> }> }> } }).indicators
  return layer.results.get(uid)?.outputs[0]?.values.some((value) => typeof value === 'number') ?? false
}, uid)

/** Press { } on the legend row of indicator `uid`, as the pointer would. */
async function pressSource(page: Page, uid: string): Promise<void> {
  const row = page.locator(`#chart [data-row="${uid}"]`)
  await expect(row).toHaveCount(1)
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x - 30, box.y + box.height / 2)
  await row.locator('[data-row-button="source"]').click()
}

test.describe('the script editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('kept')) localStorage.clear()
    })
  })

  test('the Custom tab: a script typed, previewed, then saved and added with Save & add draws on the chart', async ({ page }) => {
    const watch = await chart(page)
    await openCustom(page)
    // candl.live's starting script: a moving average, previewed live.
    await expect(page.getByRole('textbox', { name: 'Script name' })).toHaveValue('Custom Moving Average')
    await expect(page.locator('.candl-se-gutter .code-line-number')).toHaveCount(14)
    await expect(page.locator('.candl-se-highlight .code-namespace').first()).toHaveText('input')
    await expect(page.locator('.candl-se-highlight .code-comment').first()).toContainText('// Series')
    await write(page, SMA)
    await expect(page.locator('.candl-se-gutter .code-line-number')).toHaveCount(2)
    await expect(status(page)).toHaveAttribute('data-state', 'ready')
    await expect(status(page)).toContainText('Live preview · 1 output')
    await page.getByRole('textbox', { name: 'Script name' }).fill('Five average')
    await page.getByRole('button', { name: 'Save & add' }).click()
    await expect(status(page)).toContainText('Saved and added to the chart.')
    const [added] = await indicators(page)
    expect(added.name).toMatch(/^script:/)
    expect((await scripts(page)).map((script) => script.name)).toEqual(['Five average'])
    await expect.poll(() => drawsValues(page, added.id)).toBe(true)
    // In the list, with how many are on the chart.
    await expect(page.locator('.candl-se-row.is-current')).toContainText('Five average')
    await expect(page.locator('.candl-se-row.is-current')).toContainText('1 active')
    expect(watch.chunks()).toContain('editor')
    expect(watch.errors).toEqual([])
  })

  test('a mistake: its line is marked in the line numbers and tinted, the message says where, and a press on it goes there', async ({ page }) => {
    await chart(page)
    await openCustom(page)
    await write(page, 'const a = 1;\nconst b = 2;\nplot(nope(close));')
    await expect(status(page)).toHaveAttribute('data-state', 'error')
    await expect(page.locator('.candl-se-gutter .code-line-number.is-error')).toHaveText('3')
    await expect(page.locator('.candl-se-errline')).toBeVisible()
    const tint = await page.locator('.candl-se-errline').boundingBox()
    const area = await code(page).boundingBox()
    // Line 3 of 18 px lines, 9 px in.
    expect(Math.round(tint!.y - area!.y)).toBe(9 + 2 * 18)
    const message = page.locator('[data-se-status-label]')
    await expect(message).toHaveAttribute('role', 'button')
    await message.click()
    expect(await code(page).evaluate((area: HTMLTextAreaElement) => area.value.slice(0, area.selectionStart).split('\n').length)).toBe(3)
    // A syntax error too: the parser says where.
    await write(page, 'plot(close\nconst x = ;')
    await expect(page.locator('.candl-se-gutter .code-line-number.is-error')).toHaveText(/^[12]$/)
    // Save & add keeps it off the chart, as candl.live does.
    await page.getByRole('button', { name: 'Save & add' }).click()
    await expect(status(page)).toContainText('Saved, but not added')
    expect(await indicators(page)).toEqual([])
  })

  test('Save, rename, Duplicate and Delete in the list; the saved scripts come back after a reload', async ({ page }) => {
    await chart(page)
    await openCustom(page)
    await write(page, SMA)
    await page.getByRole('textbox', { name: 'Script name' }).fill('First')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(status(page)).toContainText('Saved.')
    // Rename: a new name, saved.
    await page.getByRole('textbox', { name: 'Script name' }).fill('Renamed')
    await page.getByRole('textbox', { name: 'Script name' }).press('Enter')
    await expect.poll(async () => (await scripts(page)).map((script) => script.name)).toEqual(['Renamed'])
    await page.getByRole('button', { name: 'Duplicate' }).click()
    await expect(status(page)).toContainText('Duplicated as “Renamed (copy)”.')
    await expect.poll(async () => (await scripts(page)).map((script) => script.name).sort()).toEqual(['Renamed', 'Renamed (copy)'])
    await expect(page.locator('.candl-se-row')).toHaveCount(2)
    // Delete asks first: its second press says yes.
    await page.getByRole('button', { name: 'Delete script' }).click()
    await page.getByRole('button', { name: 'Delete?' }).click()
    await expect(status(page)).toContainText('Script deleted.')
    await expect.poll(async () => (await scripts(page)).map((script) => script.name)).toEqual(['Renamed'])
    // Kept in localStorage, under the package's key.
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('candl-charts.scripts.v1') ?? '[]').map((script: { name: string }) => script.name))
    expect(kept).toEqual(['Renamed'])
    await page.evaluate(() => sessionStorage.setItem('kept', '1'))
    await page.reload()
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    await page.evaluate(async () => {
      window.makeChart('chart', { options: { theme: 'dark' } })
      await window.settled()
    })
    expect((await scripts(page)).map((script) => script.name)).toEqual(['Renamed'])
    await openCustom(page)
    await expect(page.locator('.candl-se-row')).toContainText('Renamed')
    // A press on it opens it; + adds it.
    await page.getByRole('button', { name: 'Edit Renamed' }).click()
    await expect(code(page)).toHaveValue(SMA)
    await page.getByRole('button', { name: 'Add Renamed' }).click()
    await expect.poll(async () => (await indicators(page)).length).toBe(1)
  })

  test('{ } on a built-in opens its code read-only, with Edit and Save as copy; Save as copy makes a script of its own', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('RSI')")
    const [rsi] = await indicators(page)
    await pressSource(page, rsi.id)
    await expect(code(page)).toBeVisible()
    await expect(code(page)).toBeFocused()
    await expect(code(page)).toHaveJSProperty('readOnly', true)
    await expect(page.locator('.candl-se-badge')).toHaveText('Built-in · Original')
    await expect(page.locator('[data-se-lang]')).toHaveText('JavaScript · read-only')
    await expect(status(page)).toContainText('Read-only. Click Edit to change RSI')
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Save as copy' }).click()
    await expect(status(page)).toContainText('Saved as “Relative Strength Index (copy)”.')
    await expect(code(page)).toHaveJSProperty('readOnly', false)
    const [copy] = await scripts(page)
    expect(copy.name).toBe('Relative Strength Index (copy)')
    expect(copy.source).toContain('rsi')
  })

  test('a built-in\'s Edit, then Save, runs the edit for every one of it on the chart; Revert to original asks, then puts it back', async ({ page }) => {
    await chart(page, {}, "window.chart.createIndicator('SMA', { params: { period: 9 } })")
    const [sma] = await indicators(page)
    await pressSource(page, sma.id)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(code(page)).toHaveJSProperty('readOnly', false)
    await expect(status(page)).toContainText('Editing. Changes preview live; Save applies them to every SMA')
    const before = await code(page).inputValue()
    await code(page).fill(`${before}\n// mine`)
    await expect(page.locator('.candl-se-unsaved')).toHaveText('Unsaved changes')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(status(page)).toContainText('Saved. Every SMA on your charts runs your version.')
    await expect(page.locator('.candl-se-badge')).toHaveText('Built-in · Modified')
    await page.getByRole('button', { name: 'Revert to original' }).click()
    await page.getByRole('button', { name: 'Revert?' }).click()
    await expect(status(page)).toContainText('Reverted. Every SMA runs the original again.')
    await expect(code(page)).toHaveValue(before)
    await expect(page.locator('.candl-se-badge')).toHaveText('Built-in · Original')
  })

  test('with editor: false the Custom tab lists the page\'s indicators as before, and { } shows the code read-only', async ({ page }) => {
    await chart(page, { indicatorMenu: { editor: false } }, "window.chart.createIndicator('RSI'); window.chart.createCustomIndicator('MID', (bars) => bars.map((bar) => (bar.high + bar.low) / 2))")
    const [rsi] = await indicators(page)
    await pressSource(page, rsi.id)
    await expect(page.locator('.candl-isource-code')).toContainText('Relative Strength Index')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.chart.openIndicatorMenu())
    await page.getByRole('tab', { name: 'Custom' }).click()
    await expect(page.locator('.candl-imodal-badge')).toHaveText(['MID'])
    await expect(code(page)).toHaveCount(0)
  })

  test('{ } on an indicator made from a function keeps its read-only view', async ({ page }) => {
    await chart(page, {}, "window.chart.createCustomIndicator('MID', (bars) => bars.map((bar) => (bar.high + bar.low) / 2))")
    const [mid] = await indicators(page)
    await pressSource(page, mid.id)
    await expect(page.locator('.candl-isource-code')).toContainText('bar.high + bar.low')
    await expect(code(page)).toHaveCount(0)
  })

  test('{ } on a script indicator opens it editable; its settings show the inputs it declares', async ({ page }) => {
    await chart(page)
    const id = await page.evaluate((source) => window.chart.createScriptIndicator(source, { name: 'Five average', params: { length: 7 } }), SMA)
    expect(await indicators(page)).toMatchObject([{ id, params: { length: 7 } }])
    await expect.poll(() => drawsValues(page, id)).toBe(true)
    await pressSource(page, id)
    await expect(code(page)).toHaveValue(SMA)
    await expect(code(page)).toHaveJSProperty('readOnly', false)
    await expect(page.getByRole('textbox', { name: 'Script name' })).toHaveValue('Five average')
    // In the code the first Escape frees Tab and the second closes. The popup moves focus into the
    // code a frame after it opens, so the presses wait for it to be there.
    await expect(code(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
    await page.evaluate((id) => window.chart.openIndicatorSettings(id), id)
    await expect(page.getByRole('spinbutton', { name: 'Length' })).toHaveValue('7')
  })

  test('the keyboard: Tab and Shift+Tab indent, Enter keeps the indent, Escape then Tab leaves the code, Cmd/Ctrl+S saves', async ({ page }) => {
    await chart(page)
    await openCustom(page)
    await write(page, 'if (true) {')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('plot(close)')
    expect(await code(page).inputValue()).toBe('if (true) {\n  plot(close)')
    await page.keyboard.press('Home')
    await page.keyboard.press('Tab')
    expect(await code(page).inputValue()).toBe('if (true) {\n    plot(close)')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await code(page).inputValue()).toBe('if (true) {\nplot(close)')
    await expect(code(page)).toBeFocused()
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(async () => (await scripts(page)).length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(code(page)).not.toBeFocused()
    await expect(dialog(page)).toBeVisible()
    // The tabs by arrow keys still work, and Escape closes.
    await page.getByRole('tab', { name: 'Custom' }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('tab', { name: 'Built-ins' })).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
  })

  test('on a phone: the popup fills the chart and the editor stacks the list over the code', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await chart(page)
    await openCustom(page)
    const box = await page.locator('.candl-imodal').boundingBox()
    expect(Math.round(box!.width)).toBe(390)
    expect(Math.round(box!.height)).toBeGreaterThan(700)
    const library = await page.locator('.candl-se-library').boundingBox()
    const editor = await page.locator('.candl-se-editor').boundingBox()
    expect(editor!.y).toBeGreaterThan(library!.y + library!.height - 1)
    await write(page, SMA)
    await page.getByRole('button', { name: 'Save & add' }).click()
    await expect.poll(async () => (await indicators(page)).length).toBe(1)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(390)
  })

  test('createScriptIndicator rejects with the line of a mistake; the scripts option and onScriptsChange let a page keep them', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async (source) => {
      const told: string[][] = []
      ;(window as unknown as { told: string[][] }).told = told
      window.makeChart('chart', { options: { theme: 'dark', indicatorMenu: { storeScripts: false, scripts: [{ id: 'given', name: 'Given', source, pane: 'main', updatedAt: 1 }], onScriptsChange: (list: Array<{ name: string }>) => told.push(list.map((script) => script.name)) } } })
      await window.settled()
    }, SMA)
    expect((await scripts(page)).map((script) => script.name)).toEqual(['Given'])
    const saved = await page.evaluate((source) => window.chart.saveCustomScript({ name: 'Second', source }), SMA)
    expect(saved).toMatchObject({ name: 'Second', pane: 'separate', source: SMA })
    expect(await page.evaluate((id) => window.chart.removeCustomScript(id), saved.id)).toBe(true)
    expect(await page.evaluate(() => (window as unknown as { told: string[][] }).told)).toEqual([['Second', 'Given'], ['Given']])
    const failed = await page.evaluate(() => window.chart.createScriptIndicator('const x = 1;\nplot(close\n').then(() => null, (error: { name: string; line?: number; message: string }) => ({ name: error.name, line: error.line, message: error.message })))
    expect(failed?.name).toBe('ScriptCompileError')
    expect(failed?.line).toBeGreaterThanOrEqual(2)
    const added = await page.evaluate(() => window.chart.createIndicator('script:given'))
    expect(added).toBeTruthy()
    expect(await page.evaluate(() => localStorage.getItem('candl-charts.scripts.v1'))).toBeNull()
    // A script taken out of the list takes its indicators off the chart; getState names them so setState can put them back.
    expect((await page.evaluate(() => window.chart.getState())).indicators.map((indicator: { name: string }) => indicator.name)).toEqual(['script:given'])
    await page.evaluate(() => window.chart.removeCustomScript('given'))
    expect(await indicators(page)).toEqual([])
  })
})
