import fs from 'node:fs'
import { test, type Page } from '@playwright/test'
import { describeCpu, startCpuProfile, stopCpuProfile } from './cpu-profile.mjs'

const INSTRUMENT = fs.readFileSync(new URL('./instrument.js', import.meta.url), 'utf8')

export interface Probe {
  listeners: Record<string, number>
  intervals: number
  timeouts: number
  rafPending: number
  workers: number
  observers: number
  rafRequested: number
  rafRan: number
}

/** What a page did while open: requests, errors, warnings, and the chunks it fetched. */
export interface Watch {
  requests: string[]
  errors: string[]
  warnings: string[]
  chunks: () => string[]
}

/** Open the test page (with the probe loaded first); `query` e.g. '?two'. */
export async function openHarness(page: Page, query = ''): Promise<Watch> {
  const watch: Watch = { requests: [], errors: [], warnings: [], chunks: () => [] }
  page.on('request', (request) => watch.requests.push(request.url()))
  page.on('pageerror', (error) => watch.errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') watch.errors.push(message.text())
    if (message.type() === 'warning') watch.warnings.push(message.text())
  })
  watch.chunks = () => watch.requests.map((url) => url.match(/\/chunks\/([a-z-]+)-[\w-]{8}\.js$/)?.[1]).filter((name): name is string => !!name)
  await page.addInitScript({ content: INSTRUMENT })
  await page.goto(`/test/browser/pages/harness.html${query}`)
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
  return watch
}

/** Wait for `count` animation frames: what was asked for by now has been drawn. */
export const frames = (page: Page, count = 2): Promise<void> => page.evaluate((count) => new Promise<void>((resolve) => {
  const step = (): void => void (count-- > 0 ? requestAnimationFrame(step) : resolve())
  step()
}), count)

/** A part of the page once it has stopped changing: two shots in a row the same. */
export async function steady(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
  let last = await page.screenshot({ clip })
  for (let tries = 0; tries < 40; tries += 1) {
    await frames(page)
    const next = await page.screenshot({ clip })
    if (next.equals(last)) return next
    last = next
  }
  throw new Error('that part of the page kept changing')
}

export const probe = (page: Page): Promise<Probe> => page.evaluate(() => (window as unknown as { __probe: { snapshot(): Probe } }).__probe.snapshot())

/** The page's frame rate while `act` runs for about `ms`. */
export async function frameRate(page: Page, ms: number, act: () => Promise<void>): Promise<{ fps: number; worstMs: number }> {
  const measuring = page.evaluate((ms) => new Promise<{ fps: number; worstMs: number }>((resolve) => {
    let frames = 0
    let worst = 0
    let last = performance.now()
    const start = last
    const tick = (now: number): void => {
      frames++
      worst = Math.max(worst, now - last)
      last = now
      if (now - start < ms) requestAnimationFrame(tick)
      else resolve({ fps: Math.round((frames / (now - start)) * 1000), worstMs: Math.round(worst) })
    }
    requestAnimationFrame(tick)
  }), ms)
  await act()
  return measuring
}

export interface FrameTimes {
  /** How many frames the chart painted. */
  frames: number
  /** The middle frame's painting time, in ms. */
  medianMs: number
  /** 95 in 100 frames painted within this, in ms. */
  p95Ms: number
  worstMs: number
  /** The middle gap between one painted frame and the next, in ms (the display's own step at best). */
  medianGapMs: number
}

const middle = (sorted: number[], share: number): number => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] : 0
const rounded = (ms: number): number => Math.round(ms * 100) / 100

/**
 * How long the page's animation frames took to do their work while `act` ran. Only the chart
 * asks for frames on the test page, so each one is a paint: its own time, not the wait for the display.
 */
export async function frameTimes(page: Page, act: () => Promise<void>): Promise<FrameTimes> {
  // CPU_PROFILE=1 samples the main thread while the frames are timed, and attaches where the time went.
  const session = process.env.CPU_PROFILE ? await page.context().newCDPSession(page) : null
  if (session) await startCpuProfile(session)
  await page.evaluate(() => (window as unknown as { __probe: { startFrames(): void } }).__probe.startFrames())
  await act()
  if (session) {
    const said = describeCpu(await stopCpuProfile(session, test.info().titlePath.slice(1).join(' ')))
    test.info().annotations.push({ type: 'cpu', description: said })
    console.log(`${test.info().title}\n${said}`)
  }
  const taken = await page.evaluate(() => (window as unknown as { __probe: { stopFrames(): Array<[number, number]> } }).__probe.stopFrames())
  const spent = taken.map(([, ms]) => ms).sort((a, b) => a - b)
  const gaps = taken.slice(1).map(([began], index) => began - taken[index][0]).sort((a, b) => a - b)
  return { frames: taken.length, medianMs: rounded(middle(spent, 0.5)), p95Ms: rounded(middle(spent, 0.95)), worstMs: rounded(spent[spent.length - 1] ?? 0), medianGapMs: rounded(middle(gaps, 0.5)) }
}

export interface DrivenFrames {
  /** Frames the chart painted each second. */
  fps: number
  /** The middle frame's whole work (the change and its paint), in ms. */
  medianMs: number
  /** 95 in 100 frames did their work within this, in ms. */
  p95Ms: number
  worstMs: number
}

/**
 * Change the chart on every animation frame for `ms`: the view slides a bar, the crosshair moves
 * (`pointer`), and a live update lands every third frame. Run in a browser whose frames aren't held
 * to the display's rate, the frames painted each second are what the chart can keep up with.
 */
export async function drivenFrames(page: Page, ms: number, show: number, pointer: boolean): Promise<DrivenFrames> {
  const taken = await page.evaluate(({ ms, show, pointer }) => new Promise<{ frames: Array<[number, number, number]>; driven: number; elapsed: number }>((resolve) => {
    const w = window as unknown as { chart: any; push(bar: unknown): void; __probe: { startFrames(): void; stopFrames(): Array<[number, number, number]> } }
    const list = w.chart.getDataList() as Array<Record<string, number>>
    const canvas = document.querySelector('#chart canvas') as HTMLCanvasElement
    const box = canvas.getBoundingClientRect()
    let last = { ...list[list.length - 1] }
    let driven = 0
    let start = 0
    const step = (now: number): void => {
      if (!start) {
        start = now
        w.__probe.startFrames()
      }
      if (now - start >= ms) return resolve({ frames: w.__probe.stopFrames(), driven, elapsed: now - start })
      driven += 1
      const back = Math.abs((driven % 400) - 200)
      const to = list.length - 1 - back
      w.chart.setVisibleRange({ from: list[to - show + 1].timestamp, to: list[to].timestamp })
      if (pointer) {
        const at = { clientX: box.left + 80 + ((driven * 7) % Math.max(1, box.width - 240)), clientY: box.top + 60 + ((driven * 3) % Math.max(1, box.height - 160)), bubbles: true, pointerType: 'mouse' }
        canvas.dispatchEvent(new PointerEvent('pointermove', at))
      }
      if (driven % 3 === 0) {
        const close = last.close + (Math.random() - 0.5) * 0.3
        last = { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) }
        w.push(last)
      }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }), { ms, show, pointer })
  // The callbacks of one frame share its time stamp: the driver's and the chart's paint.
  const perFrame = new Map<number, number>()
  for (const [, spent, stamp] of taken.frames) perFrame.set(stamp, (perFrame.get(stamp) ?? 0) + spent)
  const work = [...perFrame.values()].sort((a, b) => a - b)
  const painted = taken.frames.length - taken.driven
  return { fps: Math.round((painted / taken.elapsed) * 1000), medianMs: rounded(middle(work, 0.5)), p95Ms: rounded(middle(work, 0.95)), worstMs: rounded(work[work.length - 1] ?? 0) }
}

/** Push a live update `hz` times a second until the returned function is called. */
export async function liveFeed(page: Page, hz: number): Promise<() => Promise<void>> {
  await page.evaluate((hz) => {
    const w = window as unknown as { chart: { getDataList(): Array<Record<string, number>> }; push(bar: unknown): void; liveTimer: number }
    const list = w.chart.getDataList()
    let last = { ...list[list.length - 1] }
    w.liveTimer = window.setInterval(() => {
      const close = last.close + (Math.random() - 0.5) * 0.3
      last = { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) }
      w.push(last)
    }, 1000 / hz)
  }, hz)
  return () => page.evaluate(() => window.clearInterval((window as unknown as { liveTimer: number }).liveTimer))
}

/** A trend line as exportDrawings gives it. */
export function trendLineJson(id: string): string {
  const minute = 60_000
  const start = Date.UTC(2026, 0, 1)
  return JSON.stringify([{ id, kind: 'trend-line', name: 'Trend Line 1', lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false, a: { time: start + 100 * minute, price: 100 }, b: { time: start + 200 * minute, price: 104 } }])
}

// What the test page puts on window. Loosely typed: the tests drive the public API, and check it in the assertions.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    lib: any
    chart: any
    makeBars(count: number, start?: number): any[]
    makeChart(id: string, options?: { count?: number; options?: any; ticker?: string; bars?: any[]; loader?: any }): any
    push(bar: unknown): void
    loaded: any[]
    barsLoaded: Promise<void>
    drawn(count?: number): Promise<void>
    settled(): Promise<void>
    events: { onChange: number; onToolChange: number; unsubscribed: number }
    makeWorkspace(options?: any): Promise<any>
    ws: any
    asked: string[]
  }
}

const BAR_MINUTE = 60_000
const BARS_START = Date.UTC(2026, 0, 1)

/** `lines` trend lines and `notes` notes spread over the last `span` of `bars` one-minute bars (the harness's bars), as importDrawings takes them. */
export function drawingsJson(lines: number, notes: number, bars: number, span: number): string {
  const at = (index: number): number => BARS_START + (bars - span + (index % span)) * BAR_MINUTE
  const base = (id: string) => ({ id, lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false })
  const out: unknown[] = []
  for (let i = 0; i < lines; i++) {
    const from = (i * 37) % Math.max(1, span - 60)
    out.push({ ...base(`line-${i}`), kind: 'trend-line', name: `Trend Line ${i + 1}`, a: { time: at(from), price: 80 + (i % 40) }, b: { time: at(from + 50), price: 84 + (i % 40) } })
  }
  for (let i = 0; i < notes; i++) {
    out.push({ ...base(`note-${i}`), kind: 'note', name: `Note ${i + 1}`, point: { time: at((i * 53) % span), price: 85 + (i % 30) }, text: `Note ${i + 1}: a level worth watching`, textColor: '#131722', fontSize: 14, bold: false, italic: false, fillColor: '#fff59d', fillOpacity: 1 })
  }
  return JSON.stringify(out)
}

/** The top bar's time frame menu, opened: the names of the periods it lists (in a workspace, the active chart's). */
export async function timeFrames(page: Page): Promise<string[]> {
  const menu = page.locator('.candl-pop-periods [role="menu"]').filter({ visible: true })
  if (!(await menu.isVisible())) await page.locator('.candl-topbar [data-item="periods"]').filter({ visible: true }).click()
  await menu.waitFor()
  return menu.getByRole('menuitemradio').allTextContents()
}

/** Pick a period from the top bar's time frame menu by its name ('5 minutes'). */
export async function pickTimeFrame(page: Page, name: string): Promise<void> {
  await timeFrames(page)
  await page.getByRole('menu', { name: 'Time frame' }).getByRole('menuitemradio', { name, exact: true }).click()
}
