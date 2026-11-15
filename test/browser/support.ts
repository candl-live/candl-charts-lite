import fs from 'node:fs'
import type { Page } from '@playwright/test'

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
  watch.chunks = () => watch.requests.map((url) => url.match(/\/chunks\/([a-z-]+)-[\w-]+\.js$/)?.[1]).filter((name): name is string => !!name)
  await page.addInitScript({ content: INSTRUMENT })
  await page.goto(`/test/browser/pages/harness.html${query}`)
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true)
  return watch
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
    makeChart(id: string, options?: { count?: number; options?: any; ticker?: string; bars?: any[] }): any
    push(bar: unknown): void
    loaded: any[]
    events: { onChange: number; onToolChange: number; unsubscribed: number }
  }
}
