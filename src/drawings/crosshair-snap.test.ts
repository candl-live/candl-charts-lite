import { describe, expect, it } from 'vitest'
import { formatFullTime, TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer, slotAt } from './drawing-layer'

// The crosshair sits on the candle under the pointer and its time tag shows
// when that candle opened, in every timeframe, instead of sliding between
// candles. Drawing points land on the same candle.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30, 0, 0, 0)
const hourly = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)

/** A real time scale: 1000px plot, 50 bar slots → 20px per bar. */
function frameFor(times: number[]): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064,
    height: 600,
    plotWidth: 1000,
    plotTop: 0, plotHeight: 600,
    contentHeight: 600,
    priceToY: (price: number) => 600 - price,
    yToPrice: (y: number) => 600 - y,
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    ts,
    priceScale: {} as SurfaceFrame['priceScale'],
    settings: DEFAULT_CHART_SETTINGS, time: DEFAULT_TIME_STYLE,
    colors: { crosshair: '#888', crosshairTagBg: '#000', crosshairTagText: '#fff', bg: '#111', up: '#089981', down: '#F23645', text: '#fff', mutedText: '#ccc' } as SurfaceFrame['colors'],
  } as SurfaceFrame
}

/** A 2D context that records text and line positions and ignores the rest. */
function recordingContext() {
  const texts: string[] = []
  const lines: Array<[number, number]> = []
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key === 'fillText') return (text: string) => { texts.push(text) }
      if (key === 'moveTo') return (x: number, y: number) => { lines.push([x, y]) }
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
      return key in target ? target[key] : () => undefined
    },
    set: (target, key, value) => { target[key] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts, lines }
}

describe('crosshair snapping', () => {
  it('reports the open time and centre of the candle under the pointer', () => {
    const frame = frameFor(hourly)
    // Bar 10 spans x 200–220; anywhere inside it is bar 10.
    for (const x of [200, 207, 219.9]) expect(slotAt(frame, x)).toEqual({ time: T0 + 10 * HOUR, x: 210 })
    expect(slotAt(frame, 220).time).toBe(T0 + 11 * HOUR)
  })

  it('keeps stepping by the bar interval past the newest candle', () => {
    const frame = frameFor(hourly)
    expect(slotAt(frame, 45 * 20 + 3)).toEqual({ time: T0 + 45 * HOUR, x: 910 })
  })

  it('steps by calendar month past the data on a monthly chart', () => {
    const months = Array.from({ length: 10 }, (_, month) => Date.UTC(2026, month, 1))
    const frame = frameFor(months)
    expect(slotAt(frame, 11 * 20 + 5).time).toBe(Date.UTC(2026, 11, 1))
    expect(slotAt(frame, 3 * 20 + 5).time).toBe(Date.UTC(2026, 3, 1))
    // Scrolled two slots before the first candle (Jan 2026).
    ;(frame.ts as TimeScale).view = { start: -2, end: 48 }
    expect(slotAt(frame, 5).time).toBe(Date.UTC(2025, 10, 1))
  })

  it('draws the line on the candle and its time tag at the open time', () => {
    const frame = frameFor(hourly)
    const candles: Candle[] = hourly.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))
    const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR })
    layer.setChartSettings({ ...DEFAULT_CHART_SETTINGS })
    const first = recordingContext()
    layer.render(first.ctx, frame)
    layer.hover(207, 250)
    const { ctx, texts, lines } = recordingContext()
    layer.render(ctx, frame)
    expect(texts).toContain(formatFullTime(T0 + 10 * HOUR, frame.ts.intervalMs, frame.time))
    expect(lines).toContainEqual([210.5, 0])
  })

  it('lands a drawn point on the candle the crosshair shows', () => {
    const frame = frameFor(hourly)
    const candles: Candle[] = hourly.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))
    const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR })
    layer.render(recordingContext().ctx, frame)
    layer.setMagnet(false)
    layer.setTool('vertical-line')
    layer.pointerDown(207, 250)
    const drawn = layer.getSelected() as unknown as { time?: number; a?: { time: number } }
    expect(drawn.time ?? drawn.a?.time).toBe(T0 + 10 * HOUR)
  })
})
