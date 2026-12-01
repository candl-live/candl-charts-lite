import { expect, test, type Page } from '@playwright/test'
import { openHarness, probe } from './support'

// A workspace's desktops: separate sets of charts, each with its own layout; kept in the browser, or by the host.

const KEY = 'candl-charts.workspace.v1'

const names = (page: Page): Promise<string[]> => page.evaluate(() => window.ws.getDesktops().map((desktop: { name: string; active: boolean }) => `${desktop.active ? '*' : ''}${desktop.name}`))
const tickers = (page: Page): Promise<string[]> => page.evaluate(() => window.ws.charts().map((chart: any) => chart.getSymbol().ticker))
const deskButton = (page: Page) => page.locator('#ws .candl-ws-chrome:not([hidden]) [data-item="desktops"]')
const menu = (page: Page) => page.locator('#ws .candl-pop-desks')

test.describe('desktops', () => {
  test('from the menu: create, rename, switch (each keeps its own layout and charts), duplicate and delete', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.evaluate(() => localStorage.clear())
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true })
      ws.setLayout('2h')
      ws.charts()[1].setSymbol({ ticker: 'BBB' })
      ws.charts()[1].createIndicator('RSI')
    })
    await expect(deskButton(page)).toHaveText('Default')
    await expect(deskButton(page)).toHaveAttribute('aria-label', 'Workspace: Default')

    // New: the name form, Enter in its field; the new desktop shows at once, one chart, nothing on it.
    await deskButton(page).click()
    await expect(menu(page)).toBeVisible()
    await expect(menu(page).locator('[role="menuitemradio"][aria-checked="true"]')).toHaveText('Default')
    await expect(menu(page).locator('[data-desk="delete"]')).toHaveAttribute('aria-disabled', 'true')
    await menu(page).locator('[data-desk="new"]').click()
    const field = menu(page).locator('[data-desk-name]')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('New workspace')
    await field.fill('Stocks')
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeHidden()
    expect(await names(page)).toEqual(['Default', '*Stocks'])
    await expect(deskButton(page)).toHaveText('Stocks')
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('1')
    expect(await page.evaluate(() => window.ws.activeChart().getIndicators().length)).toBe(0)
    await page.evaluate(() => {
      window.ws.setLayout('3v')
      window.ws.charts()[2].setSymbol({ ticker: 'SSS' })
    })

    // A taken name is refused in the form, which says why.
    await deskButton(page).click()
    await menu(page).locator('[data-desk="rename"]').click()
    await field.fill('default')
    await menu(page).locator('[data-desk="save"]').click()
    await expect(menu(page).locator('[role="alert"]')).toHaveText('There’s already a workspace called “default”.')
    await field.fill('Equities')
    await page.keyboard.press('Enter')
    expect(await names(page)).toEqual(['Default', '*Equities'])

    // Switch back: Default's layout and charts, indicators and all.
    await deskButton(page).click()
    await menu(page).locator('[role="menuitemradio"]', { hasText: 'Default' }).click()
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('2h')
    expect(await tickers(page)).toEqual(['AAA', 'BBB'])
    expect(await page.evaluate(() => window.ws.charts()[1].getIndicators().map((indicator: { name: string }) => indicator.name))).toEqual(['RSI'])
    // And forth: Equities as it was left.
    await page.evaluate(() => window.ws.switchDesktop(window.ws.getDesktops()[1].id))
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('3v')
    expect(await tickers(page)).toEqual(['AAA', 'AAA', 'SSS'])

    // Duplicate: a copy, separate from then on.
    await deskButton(page).click()
    await menu(page).locator('[data-desk="duplicate"]').click()
    await expect(field).toHaveValue('Equities copy')
    await menu(page).locator('[data-desk="save"]').click()
    expect(await names(page)).toEqual(['Default', 'Equities', '*Equities copy'])
    expect(await tickers(page)).toEqual(['AAA', 'AAA', 'SSS'])
    await page.evaluate(() => window.ws.charts()[0].setSymbol({ ticker: 'COPY' }))

    // Delete it: asked first; then the desktop before it shows, untouched by the copy.
    await deskButton(page).click()
    await menu(page).locator('[data-desk="delete"]').click()
    await expect(menu(page)).toContainText('Delete Equities copy and everything in it?')
    await menu(page).locator('[data-desk="confirm"]').click()
    expect(await names(page)).toEqual(['Default', '*Equities'])
    expect(await tickers(page)).toEqual(['AAA', 'AAA', 'SSS'])
    expect(watch.errors).toEqual([])
  })

  test('the menu by keyboard: down opens it, arrows move, Escape closes and gives focus back', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(() => window.makeWorkspace({ topBar: true, desktops: { storage: false } }))
    await deskButton(page).focus()
    await page.keyboard.press('ArrowDown')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page).locator('[role="menuitemradio"]')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu(page).locator('[data-desk="new"]')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toBeHidden()
    await expect(deskButton(page)).toBeFocused()
    await expect(menu(page).locator('[role="menu"]')).toHaveCount(1)
  })

  test('the API: create, duplicate, rename, switch and remove, with desktopChange; Default and the last can\'t be removed', async ({ page }) => {
    await openHarness(page, '?ws')
    const result = await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false } })
      const seen: string[] = []
      ws.on('desktopChange', ({ type }: { type: string }) => seen.push(type))
      const made = ws.createDesktop('Two')
      const copy = ws.duplicateDesktop(made.id)
      ws.renameDesktop(copy.id, 'Three')
      ws.switchDesktop('default')
      const errors: string[] = []
      for (const call of [() => ws.removeDesktop('default'), () => ws.renameDesktop(made.id, 'three'), () => ws.switchDesktop('nope')]) {
        try {
          call()
        } catch (error) {
          errors.push((error as Error).message)
        }
      }
      ws.removeDesktop(copy.id)
      return { seen, errors, desktops: ws.getDesktops().map((desktop: { name: string }) => desktop.name) }
    })
    expect(result.seen).toEqual(['create', 'duplicate', 'rename', 'switch', 'remove'])
    expect(result.errors).toEqual(['The Default workspace can’t be deleted', 'There’s already a workspace called “three”.', 'That workspace no longer exists.'])
    expect(result.desktops).toEqual(['Default', 'Two'])
  })

  test('a reload brings every desktop back from the browser, each with its layout, charts and sync', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(() => localStorage.clear())
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true })
      ws.setLayout('2v')
      ws.charts()[1].setSymbol({ ticker: 'BBB' })
      ws.charts()[1].createIndicator('MA')
      ws.setSync({ crosshair: true })
      ws.createDesktop('Second')
      ws.setLayout('3h')
      ws.charts()[2].setSymbol({ ticker: 'THIRD' })
    })
    await page.reload()
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
    await page.evaluate(() => window.makeWorkspace({ topBar: true }))
    expect(await names(page)).toEqual(['Default', '*Second'])
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('3h')
    expect(await tickers(page)).toEqual(['AAA', 'AAA', 'THIRD'])
    await page.evaluate(() => window.ws.switchDesktop('default'))
    expect(await page.evaluate(() => window.ws.getLayout())).toBe('2v')
    expect(await tickers(page)).toEqual(['AAA', 'BBB'])
    expect(await page.evaluate(() => window.ws.charts()[1].getIndicators().map((indicator: { name: string }) => indicator.name))).toEqual(['MA'])
    expect(await page.evaluate(() => window.ws.getSync().crosshair)).toBe(true)
    const kept = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY)
    expect(kept.version).toBe(1)
  })

  test('storage off writes nothing to the browser; the host\'s load and save hooks keep the desktops', async ({ page }) => {
    await openHarness(page, '?ws')
    await page.evaluate(() => localStorage.clear())
    const result = await page.evaluate(async (key) => {
      const saved: any[] = []
      const changes: any[] = []
      const ws = await window.makeWorkspace({
        desktops: { storage: false, save: (state: unknown) => saved.push(state), onChange: (state: unknown) => changes.push(state) },
      })
      ws.setLayout('2h')
      ws.createDesktop('Server')
      await new Promise((resolve) => setTimeout(resolve, 600))
      const last = saved[saved.length - 1]
      ws.dispose()
      // A second workspace starts from what the host's load hook gives it (here, asynchronously).
      const again = await window.makeWorkspace({ desktops: { storage: false, load: () => Promise.resolve(last) } })
      return {
        local: localStorage.getItem(key),
        keys: Object.keys(localStorage),
        saves: saved.length,
        changes: changes.length,
        lastDesktops: last.desktops.map((desktop: { name: string; layout: string }) => `${desktop.name}:${desktop.layout}`),
        restored: again.getDesktops().map((desktop: { name: string }) => desktop.name),
        layout: again.getLayout(),
      }
    }, KEY)
    expect(result.local).toBeNull()
    expect(result.keys.filter((name: string) => name.startsWith('candl-charts.workspace'))).toEqual([])
    expect(result.saves).toBeGreaterThan(0)
    expect(result.changes).toBe(1)
    expect(result.lastDesktops).toEqual(['Default:2h', 'Server:1'])
    expect(result.restored).toEqual(['Default', 'Server'])
    expect(result.layout).toBe('1')
  })

  test('a load hook that gives something unreadable starts afresh with a warning; setState refuses it with a TypeError', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    const result = await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false, load: () => ({ version: 7, desktops: [] }) } })
      let thrown = ''
      try {
        ws.setState({ version: 3, desktops: [{}] })
      } catch (error) {
        thrown = `${(error as Error).name}: ${(error as Error).message}`
      }
      return { desktops: ws.getDesktops().length, thrown }
    })
    expect(result.desktops).toBe(1)
    expect(result.thrown).toMatch(/^TypeError: setState: this workspace state is version 3/)
    expect(watch.warnings.some((warning) => warning.includes('could not be read'))).toBe(true)
  })

  test('getState and setState carry every desktop between workspaces', async ({ page }) => {
    await openHarness(page, '?ws')
    const result = await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ desktops: { storage: false } })
      ws.setLayout('4')
      ws.charts()[3].setSymbol({ ticker: 'FOUR' })
      ws.createDesktop('B')
      const state = ws.getState()
      ws.dispose()
      const next = await window.makeWorkspace({ desktops: { storage: false } })
      next.setState(state)
      next.switchDesktop('default')
      return { layout: next.getLayout(), last: next.charts()[3].getSymbol().ticker, desktops: next.getDesktops().length }
    })
    expect(result).toEqual({ layout: '4', last: 'FOUR', desktops: 2 })
  })

  test('dispose leaves nothing behind: elements, listeners, timers, frames, workers, observers, the container as it was', async ({ page }) => {
    const watch = await openHarness(page, '?ws')
    await page.waitForTimeout(300)
    const before = await probe(page)
    const style = await page.evaluate(() => document.getElementById('ws')!.getAttribute('style'))
    await page.evaluate(async () => {
      const ws = await window.makeWorkspace({ topBar: true, drawings: { toolbar: true }, bottomBar: true, rightBar: { open: 'layers' }, desktops: { storage: false } })
      ws.setLayout('4')
      ws.setSync({ crosshair: true, time: true })
      ws.charts()[1].createIndicator('RSI')
      await Promise.all(ws.charts().map((chart: any) => chart.ready()))
    })
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="layout"]')
    await page.keyboard.press('Escape')
    await page.click('#ws .candl-ws-chrome:not([hidden]) [data-item="desktops"]')
    await page.keyboard.press('Escape')
    await page.mouse.move(300, 300)
    await page.mouse.move(320, 310)
    await page.waitForTimeout(600)
    const during = await probe(page)
    expect(during.workers).toBeGreaterThan(0)
    await page.evaluate(async () => {
      window.ws.dispose()
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })
    const after = await probe(page)
    expect(await page.evaluate(() => document.getElementById('ws')!.children.length)).toBe(0)
    expect(await page.evaluate(() => document.getElementById('ws')!.className)).toBe('')
    expect(await page.evaluate(() => document.getElementById('ws')!.getAttribute('style') ?? '')).toBe(style ?? '')
    const left = Object.entries(after.listeners).filter(([key, count]) => !key.startsWith(':') && count > (before.listeners[key] ?? 0))
    expect(left).toEqual([])
    expect(after.intervals).toBeLessThanOrEqual(before.intervals)
    expect(after.timeouts).toBeLessThanOrEqual(before.timeouts)
    expect(after.rafPending).toBeLessThanOrEqual(before.rafPending)
    expect(after.workers).toBe(0)
    expect(after.observers).toBeLessThanOrEqual(before.observers)
    expect(await page.evaluate(() => window.ws.isDisposed())).toBe(true)
    expect(await page.evaluate(() => {
      try {
        window.ws.setLayout('2h')
        return 'ran'
      } catch (error) {
        return (error as Error).message
      }
    })).toBe('This workspace was disposed; call initWorkspace() for a new one.')
    expect(watch.errors).toEqual([])
  })
})
