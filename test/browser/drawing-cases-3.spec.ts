import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// Every drawing tool's settings window as the chart shows it: its rows on each tab, a change
// that shows and Cancel putting it back; Ok kept through exportDrawings and importDrawings; a
// pitchfork's Style select, a Gann fan's levels table, and the patterns' bar.

interface ToolInfo { name: string; title: string; group: string; placement: 'press' | 'draft' | 'stroke' }

async function chartWith(page: Page): Promise<void> {
  await openHarness(page)
  await page.evaluate(async () => {
    window.makeChart('chart', { options: { drawings: { toolbar: true, magnet: 'off' } } })
    await window.chart.ready()
    await window.settled()
  })
  await frames(page)
}

const count = (page: Page): Promise<number> => page.evaluate(() => window.chart.getDrawings().length)
const style = (page: Page, id: string) => page.evaluate((id) => window.chart.getDrawingStyle(id), id)
const zigzag = (n: number): Array<[number, number]> => Array.from({ length: n }, (_, index) => [260 + index * 70, index % 2 === 0 ? 450 : 250])

/** Places `tool` from code as a user would, and gives its id. */
async function place(page: Page, tool: ToolInfo): Promise<string> {
  await page.evaluate((name) => window.chart.setDrawingTool(name), tool.name)
  if (tool.placement === 'press') await page.mouse.click(500, 350)
  else if (tool.placement === 'stroke') {
    await page.mouse.move(300, 350)
    await page.mouse.down()
    for (let x = 310; x <= 700; x += 10) await page.mouse.move(x, 350 - Math.sin((x - 300) / 60) * 80)
    await page.mouse.up()
  } else {
    for (const [x, y] of zigzag(9)) {
      await page.mouse.click(x, y)
      await frames(page, 1)
      if (await count(page) > 0) break
    }
    if (await count(page) === 0) await page.keyboard.press('Enter')
  }
  await expect.poll(() => count(page), { message: tool.name }).toBe(1)
  return page.evaluate(() => window.chart.getDrawings()[0].id)
}

async function openSettings(page: Page, title: string) {
  await page.getByRole('toolbar', { name: title, exact: true }).locator('[data-action="settings"]').click()
  const dialog = page.getByRole('dialog', { name: `${title} settings` })
  await expect(dialog).toBeVisible()
  return dialog
}

test('every drawing\'s settings rows show on each tab, a change shows at once, and Cancel puts the drawing back', async ({ page }) => {
  test.setTimeout(240_000)
  await chartWith(page)
  const tools = await page.evaluate(() => window.lib.getSupportedDrawingTools()) as ToolInfo[]
  const problems: Record<string, string> = {}
  for (const tool of tools) {
    const id = await place(page, tool)
    const dialog = await openSettings(page, tool.title)
    const before = await style(page, id)
    const tabs = await dialog.getByRole('tab').allTextContents()
    for (const tab of tabs) {
      await dialog.getByRole('tab', { name: tab, exact: true }).click()
      if (await dialog.locator('[role="tabpanel"] :is(input, select, textarea, button)').count() === 0) problems[tool.name] = `${tab}: no rows`
    }
    // The first list on the Style tab (or the first tab), set to another choice: the drawing changes at once.
    await dialog.getByRole('tab').first().click()
    const select = dialog.locator('[role="tabpanel"] select[data-row]').first()
    if (await select.count() > 0) {
      const options = await select.locator('option').evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value))
      const now = await select.inputValue()
      await select.selectOption(options.find((option) => option !== now) ?? now)
      await expect.poll(async () => JSON.stringify(await style(page, id)), { message: tool.name }).not.toBe(JSON.stringify(before))
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    if (JSON.stringify(await style(page, id)) !== JSON.stringify(before)) problems[tool.name] = 'Cancel left it changed'
    await page.evaluate(() => {
      window.chart.clearDrawings()
      window.chart.setDrawingTool(null)
    })
    await expect.poll(() => count(page)).toBe(0)
  }
  expect(problems).toEqual({})
})

test('Ok keeps a change through exportDrawings and importDrawings, for a tool from each group', async ({ page }) => {
  await chartWith(page)
  const tools = await page.evaluate(() => window.lib.getSupportedDrawingTools()) as ToolInfo[]
  const groups = [...new Set(tools.map((tool) => tool.group))]
  for (const group of groups) {
    const tool = tools.find((entry) => entry.group === group)!
    const id = await place(page, tool)
    const dialog = await openSettings(page, tool.title)
    const width = dialog.getByLabel('Line width').first()
    if (await width.count() > 0) await width.selectOption(String(Number(await width.inputValue()) === 3 ? 2 : 3))
    else {
      const select = dialog.locator('select[data-row]').first()
      const options = await select.locator('option').evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value))
      const now = await select.inputValue()
      await select.selectOption(options.find((option) => option !== now) ?? now)
    }
    await dialog.getByRole('button', { name: 'Ok' }).click()
    await expect(dialog).toBeHidden()
    const kept = await style(page, id)
    const json = await page.evaluate(() => window.chart.exportDrawings())
    await page.evaluate(() => window.chart.clearDrawings())
    await page.evaluate((json) => window.chart.importDrawings(json), json)
    expect(await style(page, id), tool.name).toEqual(kept)
    await page.evaluate(() => {
      window.chart.clearDrawings()
      window.chart.setDrawingTool(null)
    })
  }
})

test('a pitchfork\'s Style select turns it into another variant, the window and all', async ({ page }) => {
  await chartWith(page)
  await place(page, { name: 'pitchfork', title: 'Pitchfork', group: 'lines', placement: 'draft' })
  const dialog = await openSettings(page, 'Pitchfork')
  await dialog.locator('select[data-row="variant"][data-part="value"]').selectOption('schiff-pitchfork')
  const renamed = page.getByRole('dialog', { name: 'Schiff Pitchfork settings' })
  await expect(renamed).toBeVisible()
  await expect(renamed.locator('select[data-row="variant"][data-part="value"]')).toHaveValue('schiff-pitchfork')
  await renamed.getByRole('button', { name: 'Ok' }).click()
  await expect.poll(() => page.evaluate(() => window.chart.getDrawings()[0].type)).toBe('schiff-pitchfork')
  await expect(page.getByRole('toolbar', { name: 'Schiff Pitchfork' })).toBeVisible()
})

test('a Gann fan\'s levels table edits one angle', async ({ page }) => {
  await chartWith(page)
  await place(page, { name: 'gann-fan', title: 'Gann Fan', group: 'fibonacci', placement: 'draft' })
  const dialog = await openSettings(page, 'Gann Fan')
  // 1×3 starts off; turning it on keeps the whole table.
  const oneByThree = dialog.locator('input[data-row="levels"][data-part="level-2-on"]')
  if (await oneByThree.count() === 0) await dialog.getByRole('tab').nth(1).click()
  await expect(oneByThree).not.toBeChecked()
  await oneByThree.check()
  await dialog.locator('select[data-row="levels"][data-part="level-2-width"]').selectOption('3')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  await expect.poll(async () => {
    const drawing = JSON.parse(await page.evaluate(() => window.chart.exportDrawings()))[0]
    return (drawing.gannLevels as Array<{ label: string; on: boolean; width: number }> | undefined)?.find((level) => level.label === '1×3')
  }).toMatchObject({ on: true, width: 3 })
})

test('the patterns\' bar: line, background and text colours, and width, no line style', async ({ page }) => {
  await chartWith(page)
  await place(page, { name: 'xabcd-pattern', title: 'XABCD Pattern', group: 'patterns', placement: 'draft' })
  const bar = page.getByRole('toolbar', { name: 'XABCD Pattern' })
  for (const action of ['line', 'fill', 'text', 'width']) await expect(bar.locator(`[data-action="${action}"]`)).toBeVisible()
  await expect(bar.locator('[data-action="style"]')).toHaveCount(0)
})

test.fixme('the Fibonacci speed fan\'s right-click Reverse flips it', () => {
  // The package's drawing menu has no tool-specific items (Reverse, wave degree): Visual order, Visibility on intervals, Clone, Copy, Lock, Hide, Delete, Settings… only.
})

test.fixme('the text tools: typed in place, Shift+Enter a new line, Enter or a click away commits, Escape on an empty one removes it, the text style bar', () => {
  // The package offers no text tools (text, note, callout, comment, signpost, flag) yet: they need a text editor.
})

test.fixme('an Elliott wave\'s bar sets its degree, and its More options its visibility', () => {
  // The package's bar over a selection has no wave-degree button and no More options menu for Elliott waves.
})

test.fixme('Ctrl+R arms the last tool used again after Escape, and does nothing before one was used', () => {
  // The package binds no key to re-arm the last tool.
})
