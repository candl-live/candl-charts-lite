import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// CandL's own cases for the script editor on the indicator popup's Custom tab: a mistake placed on its line and
// column, the line numbers beside the code, the coloured copy lined up with the text, and a script that never ends.

const code = (page: Page) => page.getByRole('textbox', { name: /Script code$/ })
const status = (page: Page) => page.locator('[data-se-status-label]')
const marked = (page: Page) => page.locator('.candl-se-gutter .code-line-number.is-error')
const numbers = (page: Page) => page.locator('.candl-se-gutter .code-line-number')
const tint = (page: Page) => page.locator('.candl-se-errline')

async function openEditor(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.clear())
  await openHarness(page)
  await page.evaluate(async () => {
    window.makeChart('chart', { options: { theme: 'dark' } })
    await window.settled()
  })
  await page.evaluate(() => window.chart.openIndicatorMenu())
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

/** Where the caret is: its line and column, 1-based. */
const caret = (page: Page) => code(page).evaluate((area: HTMLTextAreaElement) => {
  const before = area.value.slice(0, area.selectionStart)
  return { line: before.split('\n').length, column: before.length - before.lastIndexOf('\n') }
})

/** A line's height, where the top of line `line` is on screen in the code, and where its number is. */
const layout = (page: Page, line: number) => page.evaluate((target) => {
  const area = document.querySelector<HTMLTextAreaElement>('.candl-se textarea')!
  const gutter = document.querySelector<HTMLElement>('.candl-se-gutter')!
  const style = getComputedStyle(area)
  const lineHeight = parseFloat(style.lineHeight)
  const box = area.getBoundingClientRect()
  const number = gutter.querySelectorAll('.code-line-number')[target - 1] as HTMLElement | undefined
  return {
    lineHeight,
    expected: box.top + parseFloat(style.paddingTop) + (target - 1) * lineHeight - area.scrollTop,
    number: number ? number.getBoundingClientRect().top : null,
    gutterScroll: gutter.scrollTop,
    textScroll: area.scrollTop,
  }
}, line)

/** How far the middle of the coloured copy's second line is from the middle of the second number: 0 when level. */
const offsetOfLineTwo = (page: Page) => page.evaluate(() => {
  const copy = document.querySelector('.candl-se-highlight')!
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.includes('open')) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const text = range.getBoundingClientRect()
    const number = document.querySelectorAll('.candl-se-gutter .code-line-number')[1]!.getBoundingClientRect()
    return text.top + text.height / 2 - (number.top + number.height / 2)
  }
  throw new Error('the second line is not in the coloured copy')
})

const FIVE = [
  '//@name Spread',
  'const fast = ta.sma(close, 9)',
  'const slow = ta.sma(close, 21)',
  '',
  'const spread = fast - ;',
  'plot(spread)',
].join('\n')

test.describe('a mistake in the script', () => {
  test('a syntax error on line 5 says "Line 5, column 23", marks the line and its number; the message puts the cursor there', async ({ page }) => {
    await openEditor(page)
    await write(page, FIVE)
    await expect(status(page)).toHaveText(/^Line 5, column 23: /, { timeout: 20_000 })
    await expect(marked(page)).toHaveText('5')
    await expect(tint(page)).toBeVisible()
    const spot = await layout(page, 5)
    const tinted = (await tint(page).boundingBox())!
    expect(Math.abs(tinted.y - spot.expected)).toBeLessThanOrEqual(1)
    expect(tinted.height).toBe(spot.lineHeight)
    await expect(status(page)).toHaveAttribute('role', 'button')
    await status(page).click()
    await expect(code(page)).toBeFocused()
    expect(await caret(page)).toEqual({ line: 5, column: 23 })
  })

  test('once it is fixed the mark goes with the next preview, and the message stops being a button', async ({ page }) => {
    await openEditor(page)
    await write(page, FIVE)
    await expect(marked(page)).toHaveText('5', { timeout: 20_000 })
    await write(page, FIVE.replace('fast - ;', 'fast.map((value, index) => value - slow[index])'))
    await expect(status(page)).toHaveText(/^Live preview · 1 output/, { timeout: 20_000 })
    await expect(marked(page)).toHaveCount(0)
    await expect(tint(page)).toBeHidden()
    await expect(status(page)).not.toHaveAttribute('role', 'button')
  })

  test('a run-time error is on the script\'s own line: an unknown name on line 7', async ({ page }) => {
    await openEditor(page)
    await write(page, ['const fast = ta.sma(close, 9)', 'const slow = ta.sma(close, 21)', '', 'const a = 1', 'const b = 2', '', 'plot(fast - missing)'].join('\n'))
    await expect(status(page)).toHaveText('Line 7, column 13: missing is not defined', { timeout: 20_000 })
    await expect(marked(page)).toHaveText('7')
    await status(page).click()
    expect(await caret(page)).toEqual({ line: 7, column: 13 })
  })

  test('a mistake found inside plotshape() or ta.* points at the script\'s line that called it', async ({ page }) => {
    await openEditor(page)
    await write(page, ['plot(close)', '', '', '', '', '', '', '', 'plotshape(5)'].join('\n'))
    await expect(status(page)).toHaveText(/^Line 9, column 1: plotshape\(\) needs a series/, { timeout: 20_000 })
    await expect(marked(page)).toHaveText('9')
    await write(page, ['plot(close)', 'plot(ta.noSuchFunction(close, 14))'].join('\n'))
    await expect(status(page)).toHaveText('Line 2, column 9: ta.noSuchFunction is not a function', { timeout: 20_000 })
    await expect(marked(page)).toHaveText('2')
  })

  test('a bad plot() call and an empty ta.sma() say their line', async ({ page }) => {
    await openEditor(page)
    await write(page, ['const a = close', '', 'plot()'].join('\n'))
    await expect(status(page)).toHaveText(/^Line 3, column \d+: plot\(\) needs a series of numbers, such as close or ta\.sma\(close, 14\)\.$/, { timeout: 20_000 })
    await expect(marked(page)).toHaveText('3')
    await write(page, ['plot(close)', 'plot("x")'].join('\n'))
    await expect(status(page)).toHaveText(/^Line 2, column \d+: plot\(\) needs a series of numbers/, { timeout: 20_000 })
    await write(page, ['// @name Empty average', '', '', 'const a = 1', '', 'const s = ta.sma()', 'plot(s)'].join('\n'))
    await expect(status(page)).toHaveText(/^Line 6, column \d+: /, { timeout: 20_000 })
    await expect(marked(page)).toHaveText('6')
  })

  test('an input declared wrongly says where and how to write it; Save & add keeps it off the chart', async ({ page }) => {
    await openEditor(page)
    await write(page, 'plot(close)\nconst n = input.int("length", "Length")\nplot(ta.ema(close, n))')
    await expect(status(page)).toHaveText(/^Line 2, column 17: Input .* needs a numeric default/, { timeout: 20_000 })
    await expect(status(page)).toContainText("input.int('length', 'Length', 14)")
    await expect(marked(page)).toHaveText('2')
    await page.getByRole('button', { name: 'Save & add' }).click()
    await expect(page.locator('[data-se-status]')).toContainText('Saved, but not added')
    expect(await page.evaluate(() => window.chart.getIndicators())).toEqual([])
  })

  test('typing clears the mark until the next preview says where the mistake is now', async ({ page }) => {
    await openEditor(page)
    await write(page, FIVE)
    await expect(marked(page)).toHaveText('5', { timeout: 20_000 })
    await code(page).press('End')
    await code(page).pressSequentially(' ')
    await expect(marked(page)).toHaveCount(0)
    await expect(marked(page)).toHaveText('5', { timeout: 20_000 })
  })

  test('an endless loop is stopped, says why, and isn\'t started again on every tick', async ({ page }) => {
    await openEditor(page)
    await write(page, 'while (true) {}\nplot(close)')
    await expect(page.locator('[data-se-status]')).toContainText('Stopped', { timeout: 20_000 })
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => {
        const last = window.chart.getDataList().at(-1)
        window.push({ ...last, close: last.close + 0.1, high: Math.max(last.high, last.close + 0.1) })
      })
      await page.waitForTimeout(500)
    }
    await expect(page.locator('[data-se-status]')).toContainText('Stopped')
  })
})

test.describe('the line numbers', () => {
  const two00 = `${Array.from({ length: 199 }, (_, index) => `// line ${index + 1}`).join('\n')}\nplot(close)`

  test('are one a line, 1 to 200, and stay level with the lines while the script scrolls', async ({ page }) => {
    await openEditor(page)
    await write(page, two00)
    await expect(numbers(page)).toHaveCount(200)
    await expect(numbers(page).first()).toHaveText('1')
    await expect(numbers(page).last()).toHaveText('200')
    for (const top of [0, 35, 410, 1234, 99_999]) {
      await code(page).evaluate((area: HTMLTextAreaElement, value) => { area.scrollTop = value }, top)
      await frames(page)
      const seen = await code(page).evaluate((area: HTMLTextAreaElement) => area.scrollTop)
      const here = Math.floor(seen / 18) + 3
      for (const line of [here, Math.min(200, here + 8)]) {
        const spot = await layout(page, line)
        expect(Math.abs(spot.number! - spot.expected), `line ${line} at scrollTop ${seen}`).toBeLessThanOrEqual(0.5)
      }
      expect((await layout(page, 1)).gutterScroll).toBe(seen)
    }
  })

  test('the number of the last line is reachable at the very end, level with it', async ({ page }) => {
    await openEditor(page)
    await write(page, two00)
    await code(page).evaluate((area: HTMLTextAreaElement) => { area.scrollTop = 1e9 })
    await frames(page)
    const spot = await layout(page, 200)
    expect(Math.abs(spot.number! - spot.expected)).toBeLessThanOrEqual(0.5)
  })

  test('a long line does not wrap under them: it scrolls sideways, and each number keeps its own line', async ({ page }) => {
    await openEditor(page)
    await write(page, `plot(close) // ${'a long comment '.repeat(60)}\nplot(open)\nplot(high)`)
    await expect(numbers(page)).toHaveCount(3)
    const metrics = await code(page).evaluate((area: HTMLTextAreaElement) => ({ wide: area.scrollWidth > area.clientWidth, wrap: getComputedStyle(area).whiteSpace }))
    expect(metrics.wide).toBe(true)
    expect(metrics.wrap).toBe('pre')
    expect(Math.abs(await offsetOfLineTwo(page))).toBeLessThanOrEqual(3)
    await code(page).evaluate((area: HTMLTextAreaElement) => { area.scrollLeft = 300 })
    await frames(page)
    expect(await page.locator('.candl-se-highlight').evaluate((pre) => pre.scrollLeft)).toBe(300)
    expect(Math.abs(await offsetOfLineTwo(page))).toBeLessThanOrEqual(3)
  })

  test('grow and shrink with the script', async ({ page }) => {
    await openEditor(page)
    await write(page, 'plot(close)')
    await expect(numbers(page)).toHaveCount(1)
    await write(page, 'plot(close)\n\n\nplot(open)')
    await expect(numbers(page)).toHaveCount(4)
    await write(page, '')
    await expect(numbers(page)).toHaveCount(1)
  })
})

test('the editor colours the code and keeps the colours lined up with the text, as it is typed and scrolled', async ({ page }) => {
  await openEditor(page)
  const layer = page.locator('.candl-se-highlight')
  await expect(layer.locator('.code-keyword').first()).toHaveText('const')
  await expect(layer.locator('.code-comment').first()).toContainText('Series')
  await code(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('\nconst threshold = 70 // overbought')
  await expect(layer.locator('.code-number', { hasText: '70' })).toHaveCount(1)
  await expect(layer.locator('.code-comment', { hasText: '// overbought' })).toHaveCount(1)
  // Same text, same box, same scroll.
  const value = await code(page).inputValue()
  expect((await layer.textContent())?.replace(/ $/, '')).toBe(value.replace(/\n$/, '\n'))
  expect(await layer.boundingBox()).toEqual(await code(page).boundingBox())
  await page.keyboard.type('\n'.repeat(60))
  await frames(page)
  const heights = await page.evaluate(() => {
    const area = document.querySelector<HTMLTextAreaElement>('.candl-se textarea')!
    const pre = document.querySelector<HTMLElement>('.candl-se-highlight')!
    return { area: area.scrollHeight, pre: pre.scrollHeight, scrolled: area.scrollTop, layerScrolled: pre.scrollTop }
  })
  expect(heights.pre).toBe(heights.area)
  expect(heights.scrolled).toBeGreaterThan(0)
  expect(heights.layerScrolled).toBe(heights.scrolled)
})

test.describe('not in the package yet', () => {
  test.fixme('Preview steps the popup aside so an unsaved edit runs on the chart, with Back to editor and Save on a bar', async () => {
    // The editor previews live in place; there is no step-aside preview bar.
  })
  test.fixme('View diff and the note on an edited built-in: what changed against the original', async () => {
    // The editor has Revert to original but no diff view.
  })
})
