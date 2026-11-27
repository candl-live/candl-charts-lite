import { expect, test } from '@playwright/test'
import { drawingsJson, openHarness } from './support'

// The public API, driven as a page would drive it.

test.describe('init and dispose', () => {
  test('a second init on a container returns the chart there, and warns only when it was handed options', async ({ page }) => {
    const watch = await openHarness(page)
    const same = await page.evaluate(() => {
      const first = window.lib.init('chart')
      const second = window.lib.init('chart')
      const third = window.lib.init(document.getElementById('chart'), { theme: 'dark' })
      return { same: first === second && second === third, theme: third.getTheme() }
    })
    expect(same).toEqual({ same: true, theme: 'light' })
    expect(watch.warnings.filter((warning) => warning.includes('already holds a chart'))).toHaveLength(1)
  })

  test('a disposed chart refuses changes, and disposing it again, or an old handle, harms nothing', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const old = window.makeChart('chart')
      await window.settled()
      window.lib.dispose(old)
      const thrown: string[] = []
      for (const call of [() => old.setSymbol({ ticker: 'X' }), () => old.setTheme('dark'), () => old.createIndicator('RSI'), () => old.setStyles({}), () => old.on('click', () => undefined), () => old.setVisibleRange({ from: 0, to: 1 })]) {
        try {
          call()
        } catch (error) {
          thrown.push((error as Error).message)
        }
      }
      window.lib.dispose(old)
      const fresh = window.makeChart('chart')
      await window.settled()
      // The old handle's container holds another chart now: it is not that chart's to remove.
      window.lib.dispose(old)
      return { thrown, oldGone: old.isDisposed(), freshAlive: !fresh.isDisposed(), same: old !== fresh, bars: fresh.getDataList().length, resize: old.resize(), image: old.toImage() }
    })
    expect(result.thrown).toEqual(Array(6).fill('This chart was disposed; call init() for a new one.'))
    expect(result).toMatchObject({ oldGone: true, freshAlive: true, same: true, bars: 500, image: '' })
    expect(watch.errors).toEqual([])
  })

  test('a chart leaves its container as it found it', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(() => {
      const box = document.createElement('div')
      box.style.cssText = 'width:400px;height:300px'
      document.body.appendChild(box)
      const chart = window.lib.init(box, { drawings: {} })
      const during = { position: box.style.position, focusable: box.hasAttribute('tabindex') }
      window.lib.dispose(chart)
      return { during, after: { position: box.style.position, focusable: box.hasAttribute('tabindex'), children: box.children.length } }
    })
    expect(result).toEqual({ during: { position: 'relative', focusable: true }, after: { position: '', focusable: false, children: 0 } })
  })

  test('takes an element from a frame of the page', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const frame = document.createElement('iframe')
      frame.style.cssText = 'position:absolute;left:0;top:0;width:500px;height:300px;border:0'
      document.body.appendChild(frame)
      const inner = frame.contentDocument!
      inner.body.innerHTML = '<div id="in" style="width:480px;height:280px"></div>'
      const element = inner.getElementById('in')!
      const chart = window.lib.init(element)
      const made = chart !== null && element.querySelector('canvas') !== null
      window.lib.dispose(element)
      return { made, gone: chart.isDisposed(), left: element.children.length, junk: window.lib.init({ nodeType: 3 }) }
    })
    expect(result).toEqual({ made: true, gone: true, left: 0, junk: null })
    expect(watch.errors).toEqual([])
  })
})

test.describe('loading, as the page hears of it', () => {
  test('dataLoaded says what arrived', async ({ page }) => {
    await openHarness(page)
    const events = await page.evaluate(async () => {
      const chart = window.lib.init('chart')
      const seen: unknown[] = []
      chart.on('dataLoaded', (event: unknown) => seen.push(event))
      window.makeChart('chart', { count: 120 })
      await window.settled()
      return seen
    })
    expect(events).toEqual([{ type: 'init', count: 120, total: 120 }])
  })

  test('a loader that rejects is reported, the chart stays usable, and another loader loads', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.lib.init('chart')
      const errors: Array<{ phase: string; message: string }> = []
      chart.on('error', (event: { phase: string; error: Error }) => errors.push({ phase: event.phase, message: event.error.message }))
      window.makeChart('chart', { loader: { getBars: () => Promise.reject(new Error('offline')) } })
      await window.drawn(3)
      const empty = chart.getDataList().length
      const bars = window.makeBars(50)
      chart.setDataLoader({ getBars: ({ callback }: { callback: (bars: unknown[]) => void }) => callback(bars) })
      await window.drawn(3)
      return { errors, empty, loaded: chart.getDataList().length }
    })
    expect(result).toEqual({ errors: [{ phase: 'init', message: 'offline' }], empty: 0, loaded: 50 })
  })

  test('a page of older bars that fails is not asked for again at once', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const bars = window.makeBars(300)
      let older = 0
      const phases: string[] = []
      const chart = window.lib.init('chart')
      chart.on('error', (event: { phase: string }) => phases.push(event.phase))
      window.makeChart('chart', {
        loader: {
          getBars: ({ type, callback }: { type: string; callback: (bars: unknown[], more: boolean) => void }) => {
            if (type === 'init') return callback(bars, true)
            older += 1
            throw new Error('no older bars today')
          },
        },
      })
      await window.settled()
      // To the oldest bars, then back and forth: every move would ask again.
      for (let step = 0; step < 6; step += 1) {
        chart.scrollToTime(bars[40 + step * 5].timestamp)
        await window.drawn(2)
      }
      return { older, phases }
    })
    expect(result).toEqual({ older: 1, phases: ['backward'] })
  })

  test('a first load that fails is asked for again after a second, and loading says when the chart waits', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const bars = window.makeBars(80)
      let calls = 0
      const loading: string[] = []
      const chart = window.lib.init('chart')
      chart.on('loading', (event: { type: string; loading: boolean }) => loading.push(`${event.type}:${event.loading}`))
      window.makeChart('chart', {
        loader: {
          getBars: ({ callback }: { callback: (bars: unknown[]) => void }) => {
            calls += 1
            if (calls === 1) throw new Error('offline')
            callback(bars)
          },
        },
      })
      await new Promise((resolve) => setTimeout(resolve, 1_300))
      return { calls, loading, held: chart.getDataList().length }
    })
    expect(result).toEqual({ calls: 2, loading: ['init:true', 'init:false', 'init:true', 'init:false'], held: 80 })
  })

  test('a loader that never answers runs out of time: the spinner shows while it waits, and goes', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.lib.init('chart', { loading: { timeout: 600, retry: false } })
      const errors: string[] = []
      chart.on('error', (event: { phase: string; error: Error }) => errors.push(`${event.phase}:${event.error.name}`))
      window.makeChart('chart', { loader: { getBars: () => undefined } })
      const spinner = (): string => getComputedStyle(document.querySelector('#chart .candl-loading')!).display
      await new Promise((resolve) => setTimeout(resolve, 300))
      const waiting = spinner()
      await new Promise((resolve) => setTimeout(resolve, 600))
      return { waiting, after: spinner(), errors }
    })
    expect(result).toEqual({ waiting: 'block', after: 'none', errors: ['init:LoadTimeoutError'] })
  })

  test('reload asks the loader again, and the spinner can be switched off', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      let calls = 0
      const chart = window.lib.init('chart', { loading: { indicator: false } })
      window.makeChart('chart', {
        loader: { getBars: ({ callback }: { callback: (bars: unknown[]) => void }) => { calls += 1; callback(window.makeBars(calls * 10)) } },
      })
      await window.settled()
      chart.reload()
      await window.settled()
      return { calls, held: chart.getDataList().length, spinner: document.querySelector('#chart .candl-loading') }
    })
    expect(result).toEqual({ calls: 2, held: 20, spinner: null })
  })

  test('when a part of the library fails to load, ready() says false and an error event says which', async ({ page }) => {
    await page.route(/drawing-feature/, (route) => route.abort())
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.lib.init('chart')
      const errors: Array<{ phase: string; chunk?: string }> = []
      chart.on('error', (event: { phase: string; chunk?: string }) => errors.push({ phase: event.phase, chunk: event.chunk }))
      window.makeChart('chart')
      chart.setDrawingTool('trend-line')
      return { ready: await chart.ready(), errors }
    })
    expect(result).toEqual({ ready: false, errors: [{ phase: 'chunk', chunk: 'drawings' }] })
  })
})

test.describe('the view and the pointer', () => {
  test('getVisibleRange, setVisibleRange and scrollToTime move the time window, and visibleRangeChange follows', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.lib.init('chart')
      const before = chart.getVisibleRange()
      window.makeChart('chart', { count: 1000 })
      await window.settled()
      const bars = chart.getDataList()
      const seen: Array<{ from: number; to: number }> = []
      const off = chart.on('visibleRangeChange', (range: { from: number; to: number }) => seen.push(range))
      chart.setVisibleRange({ from: bars[200].timestamp, to: bars[400].timestamp })
      await window.drawn()
      const set = chart.getVisibleRange()
      chart.scrollToTime(bars[700].timestamp)
      await window.drawn()
      const scrolled = chart.getVisibleRange()
      off()
      const heard = seen.length
      chart.scrollToTime(bars[500].timestamp)
      await window.drawn()
      let refused = ''
      try {
        chart.setVisibleRange({ from: 5, to: 1 })
      } catch (error) {
        refused = (error as Error).name
      }
      return {
        before,
        minute: 60_000,
        set: [set.from - bars[200].timestamp, set.to - bars[400].timestamp],
        width: [set.to - set.from, scrolled.to - scrolled.from],
        scrolledTo: scrolled.to - bars[700].timestamp,
        heard,
        last: seen[seen.length - 1],
        scrolled,
        after: seen.length,
        refused,
      }
    })
    expect(result.before).toBeNull()
    expect(Math.abs(result.set[0])).toBeLessThanOrEqual(result.minute)
    expect(Math.abs(result.set[1])).toBeLessThanOrEqual(result.minute)
    expect(Math.abs(result.width[0] - result.width[1])).toBeLessThanOrEqual(result.minute)
    expect(Math.abs(result.scrolledTo)).toBeLessThanOrEqual(result.minute)
    expect(result.heard).toBeGreaterThanOrEqual(2)
    expect(result.last).toEqual(result.scrolled)
    expect(result.after).toBe(result.heard)
    expect(result.refused).toBe('TypeError')
  })

  test('a pointer move over a still chart repaints only the overlay, and a drawing under the pointer still lights up', async ({ page }) => {
    await openHarness(page)
    const json = drawingsJson(1, 0, 500, 200)
    await page.evaluate(async (json) => {
      const chart = window.makeChart('chart', { count: 500, options: { drawings: {} } })
      await window.barsLoaded
      await chart.ready()
      chart.importDrawings(json)
      chart.setVisibleRange({ from: window.loaded[300].timestamp, to: window.loaded[499].timestamp })
      await window.settled()
      await window.drawn(2)
    }, json)
    const frame = (): Promise<unknown> => page.evaluate(() => {
      const surface = (window.chart as unknown as { surface: { lastFrame: object | null } }).surface
      const seen = (window as unknown as { paintSeen?: WeakMap<object, number>; next?: number })
      seen.paintSeen ??= new WeakMap()
      if (!surface.lastFrame) return null
      if (!seen.paintSeen.has(surface.lastFrame)) seen.paintSeen.set(surface.lastFrame, (seen.next = (seen.next ?? 0) + 1))
      return seen.paintSeen.get(surface.lastFrame)
    })
    const box = (await page.locator('#chart canvas').first().boundingBox())!
    // Far below the line, where nothing lights up (and clear of the logo at the bottom left).
    await page.mouse.move(box.x + 200, box.y + box.height - 60)
    await page.evaluate(() => window.drawn(2))
    const before = await frame()
    for (let i = 0; i < 10; i += 1) await page.mouse.move(box.x + 200 + i * 8, box.y + box.height - 60)
    await page.evaluate(() => window.drawn(2))
    expect(await frame()).toBe(before)
    const overlayDrawn = await page.evaluate(() => {
      const overlay = document.querySelector('#chart canvas.candl-overlay') as HTMLCanvasElement
      const pixels = overlay.getContext('2d')!.getImageData(0, 0, overlay.width, overlay.height).data
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) return true
      return false
    })
    expect(overlayDrawn).toBe(true)
    // Onto the trend line: the drawings ask for a whole paint, to light it up.
    const onLine = await page.evaluate(() => {
      const chart = window.chart as unknown as { surface: { lastFrame: { timeToX(t: number): number; priceToY(p: number): number } } }
      const drawing = JSON.parse(window.chart.exportDrawings())[0] as { a: { time: number; price: number }; b: { time: number; price: number } }
      const frame = chart.surface.lastFrame
      const t = (drawing.a.time + drawing.b.time) / 2
      const p = (drawing.a.price + drawing.b.price) / 2
      return { x: frame.timeToX(t), y: frame.priceToY(p) }
    })
    await page.mouse.move(box.x + onLine.x, box.y + onLine.y)
    await page.evaluate(() => window.drawn(2))
    expect(await frame()).not.toBe(before)
  })

  test('crosshairMove and click say where the pointer is, and stop when unsubscribed', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      await window.settled()
      const w = window as unknown as { moves: unknown[]; clicks: unknown[]; offMove(): void }
      w.moves = []
      w.clicks = []
      w.offMove = chart.on('crosshairMove', (event: unknown) => w.moves.push(event))
      chart.on('click', (event: unknown) => w.clicks.push(event))
    })
    await page.mouse.move(600, 300)
    await page.mouse.click(600, 300)
    await page.mouse.move(1190, 300)
    const seen = await page.evaluate(() => {
      const w = window as unknown as { moves: Array<Record<string, any> | null>; clicks: Array<Record<string, any>>; offMove(): void }
      const bars = window.chart.getDataList()
      const first = w.moves[0]!
      const overAxis = w.moves[w.moves.length - 1]!
      w.offMove()
      return {
        first: { x: first.x, y: first.y, isBar: bars.some((bar: { timestamp: number }) => bar.timestamp === first.time) && first.bar?.timestamp === first.time, priced: typeof first.price === 'number' },
        click: { x: w.clicks[0].x, y: w.clicks[0].y, time: w.clicks[0].time === first.time, count: w.clicks.length },
        axisPrice: overAxis.price,
        moves: w.moves.length,
      }
    })
    expect(seen.first).toEqual({ x: 600, y: 300, isBar: true, priced: true })
    expect(seen.click).toEqual({ x: 600, y: 300, time: true, count: 1 })
    expect(seen.axisPrice).toBeNull()
    await page.mouse.move(400, 200)
    expect(await page.evaluate(() => (window as unknown as { moves: unknown[] }).moves.length)).toBe(seen.moves)
  })

  test('toImage gives the chart as a picture', async ({ page }) => {
    await openHarness(page)
    const image = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      await window.settled()
      return { png: chart.toImage().slice(0, 22), jpeg: chart.toImage({ type: 'image/jpeg', quality: 0.8 }).slice(0, 23), size: chart.toImage().length }
    })
    expect(image.png).toBe('data:image/png;base64,')
    expect(image.jpeg).toBe('data:image/jpeg;base64,')
    expect(image.size).toBeGreaterThan(5_000)
  })

  test('toImage draws the chart as it is now: off screen, and with a change still waiting for its frame', async ({ page }) => {
    await openHarness(page)
    const image = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      // The logo, its own small download, is on the picture once it has come.
      await chart.ready()
      await window.settled()
      const host = document.getElementById('chart')!
      const light = chart.toImage()
      // A change and its picture in the same task: the frame that would draw it hasn't come.
      chart.setTheme('dark')
      const waiting = chart.toImage()
      await window.settled()
      const dark = chart.toImage()
      // Far below the fold, where the chart isn't painted.
      host.style.transform = 'translateY(20000px)'
      await new Promise((resolve) => setTimeout(resolve, 300))
      chart.setTheme('light')
      const offScreen = chart.toImage()
      host.style.transform = ''
      await new Promise((resolve) => setTimeout(resolve, 300))
      await window.settled()
      return { waitingIsDark: waiting === dark, darkDiffers: dark !== light, offScreenIsLight: offScreen === light, backIsLight: chart.toImage() === light }
    })
    expect(image).toEqual({ waitingIsDark: true, darkDiffers: true, offScreenIsLight: true, backIsLight: true })
  })
})

test.describe('look and indicators', () => {
  test('setTheme and setStyles are read back by getTheme and getStyles, and a bad value changes nothing', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      await window.settled()
      chart.setTheme('dark')
      chart.setStyles({ candle: { type: 'area', bar: { upColor: '#112233' } }, grid: { show: false } })
      const styles = chart.getStyles()
      chart.setStyles({ candle: { bar: { upColor: 'not a colour' } }, constructor: { x: 1 }, nothing: { here: 1 } })
      const kept = chart.getStyles()
      chart.setTheme('light')
      return { theme: chart.getTheme() === 'light', type: styles.candle.type, up: styles.candle.bar.upColor, grid: styles.grid.show, keptUp: kept.candle.bar.upColor, keptType: kept.candle.type }
    })
    expect(result).toEqual({ theme: true, type: 'area', up: '#112233', grid: false, keptUp: '#112233', keptType: 'area' })
    expect(watch.warnings.some((warning) => warning.includes('the chart has no style for') && warning.includes('constructor.x') && warning.includes('nothing.here'))).toBe(true)
    expect(watch.errors).toEqual([])
  })

  test('an indicator can be hidden, changed and removed', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      await window.settled()
      const calls: number[] = []
      const id: string = chart.createCustomIndicator('AVG', (bars: Array<{ close: number }>, params: { length: number }) => {
        calls.push(params.length)
        return bars.map((bar) => bar.close)
      }, { params: { length: 3 }, pane: 'separate' })
      await window.drawn(3)
      const added = chart.getIndicators()
      const hidden = chart.setIndicatorVisible(id, false) && chart.getIndicators()[0].visible === false
      chart.setIndicatorVisible(id, true)
      const updated = chart.updateIndicator(id, { params: { length: 9, bogus: 1 }, pane: 'main', colors: ['#ff0000'] })
      await window.drawn(3)
      const after = chart.getIndicators()[0]
      const styles = (chart as unknown as { instances: Array<{ styles?: Record<string, { color?: string }> }> }).instances[0].styles
      return {
        added: added.map((indicator: { name: string; params: unknown; pane: string }) => [indicator.name, indicator.params, indicator.pane]),
        hidden,
        updated,
        after: [after.params, after.pane, after.visible],
        recomputed: calls.includes(9),
        colour: Object.values(styles ?? {}).map((style) => style.color),
        unknown: [chart.updateIndicator('nope', { params: { length: 1 } }), chart.setIndicatorVisible('nope', false), chart.removeIndicator('nope')],
        removed: chart.removeIndicator(id) && chart.getIndicators().length === 0,
      }
    })
    expect(result).toEqual({
      added: [['AVG', { length: 3 }, 'separate']],
      hidden: true,
      updated: true,
      after: [{ length: 9 }, 'main', true],
      recomputed: true,
      colour: ['#ff0000'],
      unknown: [false, false, false],
      removed: true,
    })
    expect(watch.warnings.some((warning) => warning.includes('AVG has no input "bogus"'))).toBe(true)
  })

  test('an indicator\'s row buttons sit just after its legend row, beside the drawing sidebar too, and following the crosshair reads no layout', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: { toolbar: true }, controls: { indicator: { show: 'always' } } } })
      chart.createIndicator('MA')
      await chart.ready()
      await window.settled()
    })
    const place = (): Promise<{ left: number; top: number; canvasLeft: number; canvasTop: number }> => page.evaluate(() => {
      const group = document.querySelector<HTMLElement>('#chart .candl-row-buttons')!.getBoundingClientRect()
      const canvas = document.querySelector('#chart canvas')!.getBoundingClientRect()
      return { left: group.left, top: group.top, canvasLeft: canvas.left, canvasTop: canvas.top }
    })
    await page.waitForSelector('#chart .candl-row-buttons', { state: 'attached' })
    await page.evaluate(() => window.settled())
    const first = await place()
    // The canvas runs under the floating sidebar; the row's text starts past the panel, and the buttons a little right of it.
    const panelRight = await page.evaluate(() => document.querySelector('#chart .candl-toolbar-panel')!.getBoundingClientRect().right)
    expect(first.canvasLeft).toBe(0)
    expect(first.left).toBeGreaterThan(panelRight + 40)
    expect(first.left).toBeLessThan(first.canvasLeft + 260)
    expect(first.top).toBeGreaterThan(first.canvasTop)
    expect(first.top).toBeLessThan(first.canvasTop + 80)
    // Count the reads of the canvas's place while the crosshair crosses the bars (each bar's value is another text, of another width).
    await page.evaluate(() => {
      const w = window as unknown as { reads: number }
      w.reads = 0
      for (const name of ['offsetTop', 'offsetLeft'] as const) {
        const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)!
        Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { if (this instanceof HTMLCanvasElement) w.reads += 1; return own.get!.call(this) } })
      }
    })
    const lefts = new Set<number>()
    for (let x = 300; x <= 900; x += 40) {
      await page.mouse.move(x, 300)
      await page.evaluate(() => window.drawn())
      lefts.add(Math.round((await place()).left))
    }
    expect(await page.evaluate(() => (window as unknown as { reads: number }).reads)).toBe(0)
    // They still follow the row's text as it grows and shrinks, on the same line.
    const last = await place()
    expect(last.top).toBe(first.top)
    for (const left of lefts) expect(Math.abs(left - first.left)).toBeLessThan(40)
  })

  test('importDrawings refuses a text longer than any saved set, before reading it', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: {} } })
      await window.settled()
      const refused = (json: unknown): string => {
        try {
          chart.importDrawings(json as string)
          return 'taken'
        } catch (error) {
          return (error as Error).name
        }
      }
      return { long: refused(`[${' '.repeat(16_000_000)}]`), atLimit: refused(`[${' '.repeat(16_000_000 - 2)}]`), notText: refused([]), count: chart.getDrawings().length }
    })
    expect(result).toEqual({ long: 'TypeError', atLimit: 'taken', notText: 'TypeError', count: 0 })
  })

  test('a button of your own keeps its picture and loses anything that could run', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const w = window as unknown as { ran: number }
      w.ran = 0
      const icon = '<svg viewBox="0 0 24 24" onload="window.ran++"><script>window.ran++</script><path d="M4 4h16" onclick="window.ran++"/><a href="javascript:window.ran++"><circle r="2"/></a><foreignObject><img src="x" onerror="window.ran++"></foreignObject></svg>'
      const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      element.innerHTML = '<rect width="4" height="4" onmouseover="window.ran++"/>'
      let clicked = 0
      window.makeChart('chart', { options: { controls: { main: { show: 'always', buttons: ['zoomIn', { icon, title: 'Mine', onClick: () => { clicked += 1 } }, { icon: element, title: 'Other', onClick: () => undefined }, { icon: 7, title: 'Bad', onClick: () => undefined }] } } } })
      await window.settled()
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('#chart button[data-custom]')]
      buttons[0].click()
      await window.drawn()
      return { count: buttons.length, first: buttons[0].innerHTML, second: buttons[1].innerHTML, clicked, ran: w.ran }
    })
    expect(result.count).toBe(2)
    expect(result.first).toContain('<path d="M4 4h16">')
    expect(result.first).not.toMatch(/script|onload|onclick|onerror|javascript|foreignObject|<a /i)
    expect(result.second).toContain('<rect width="4" height="4">')
    expect(result.second).not.toContain('onmouseover')
    expect(result).toMatchObject({ clicked: 1, ran: 0 })
    expect(watch.warnings.some((warning) => warning.includes('button of your own needs an icon'))).toBe(true)
  })
})

test.describe('saving and restoring a chart', () => {
  test('getState gives plain JSON, and setState on a fresh chart puts everything back', async ({ page }) => {
    await openHarness(page)
    const json = drawingsJson(3, 1, 500, 200)
    const result = await page.evaluate(async (json) => {
      const chart = window.makeChart('chart', { count: 500, options: { drawings: {} } })
      await window.barsLoaded
      chart.setTheme('dark')
      chart.setStyles({ grid: { show: false } })
      chart.setLegend({ volume: false })
      const ma = chart.createIndicator('MA', { params: { period: 30 } })!
      const rsi = chart.createIndicator('RSI')!
      await chart.ready()
      await window.settled()
      chart.updateIndicator(ma, { colors: { MA: '#ff0000' } })
      chart.setIndicatorVisible(rsi, false)
      chart.importDrawings(json)
      const bars = chart.getDataList()
      chart.setVisibleRange({ from: bars[300].timestamp, to: bars[420].timestamp })
      await window.drawn()
      const saved = JSON.parse(JSON.stringify(chart.getState()))

      window.lib.dispose(chart)
      localStorage.clear()
      const fresh = window.makeChart('chart', { count: 500, options: { drawings: {} } })
      fresh.setState(saved)
      await window.barsLoaded
      await fresh.ready()
      await window.settled()
      await window.drawn()
      const restored = fresh.getState()
      return { saved, restored }
    }, json)
    const { saved, restored } = result
    expect(saved.version).toBe(1)
    expect(restored.theme).toBe('dark')
    expect(restored.styles).toEqual(saved.styles)
    expect(restored.legend.volume).toBe(false)
    expect(restored.indicators).toEqual(saved.indicators)
    expect(saved.indicators).toEqual([
      { name: 'MA', params: expect.objectContaining({ period: 30 }), pane: 'main', visible: true, colors: { MA: '#ff0000' } },
      { name: 'RSI', params: expect.any(Object), pane: 'separate', visible: false },
    ])
    expect(restored.drawings).toHaveLength(4)
    expect(restored.drawings).toEqual(saved.drawings)
    expect(restored.visibleRange).toEqual(saved.visibleRange)
  })

  test('setState can leave parts out, and refuses what getState did not give', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { count: 200 })
      await window.barsLoaded
      const state = chart.getState()
      state.theme = 'dark'
      state.symbol = { ticker: 'OTHER' }
      chart.setState(state, { symbol: false, look: false })
      let refused = ''
      try {
        chart.setState({ version: 2 } as never)
      } catch (error) {
        refused = (error as Error).name
      }
      return { theme: chart.getTheme(), ticker: chart.getSymbol()!.ticker, refused }
    })
    expect(result).toEqual({ theme: 'light', ticker: 'TEST', refused: 'TypeError' })
  })
})


test.describe('the page language', () => {
  test('setLocale renames the buttons of a chart already on the page, and redraws it without errors', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { controls: { main: { show: 'always' } } } })
      chart.createIndicator('RSI')
      await chart.ready()
      await window.settled()
      // The row's buttons come with the RSI's first values, a frame or two after the bars settle.
      while (!document.querySelector('#chart [data-row-button="remove"]')) await new Promise((done) => requestAnimationFrame(done))
      const zoomIn = (): string => document.querySelector('#chart [data-main="zoomIn"]')!.getAttribute('title')!
      const before = zoomIn()
      window.lib.setLocale({ locale: 'de-DE', words: { zoomIn: 'Vergrößern', removeIndicator: 'Indikator <entfernen>' } })
      await window.drawn(2)
      const after = zoomIn()
      const remove = document.querySelector('#chart [data-row-button="remove"]')?.getAttribute('title') ?? null
      const locale = window.lib.getLocale().locale
      window.lib.setLocale({})
      await window.drawn(2)
      return { before, after, remove, locale, back: zoomIn() }
    })
    expect(result).toEqual({ before: 'Zoom in', after: 'Vergrößern', remove: 'Indikator <entfernen>', locale: 'de-DE', back: 'Zoom in' })
    expect(watch.errors).toEqual([])
  })
})
