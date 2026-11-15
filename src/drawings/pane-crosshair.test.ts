import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import { describe, expect, it } from 'vitest'
import { TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer } from './drawing-layer'

// The crosshair runs on through the indicator panes under the price chart:
// in a pane its line and tag sit at the pointer and the tag reads the pane's
// own value. Every legend reads the candle under it.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
const candles: Candle[] = times.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))

/** 1000px plot of 50 bar slots (20px each): the price chart over 0–400
 *  (or no price chart, when a pane fills the chart), a pane down to 600. */
function frame(plotHeight = 400): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064, height: 622, plotWidth: 1000, plotTop: 0, plotHeight, contentHeight: 600,
    priceToY: (price: number) => 400 - price,
    yToPrice: (y: number) => 400 - y,
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    ts,
    priceScale: {} as SurfaceFrame['priceScale'],
    settings: DEFAULT_CHART_SETTINGS, time: DEFAULT_TIME_STYLE,
    colors: { crosshair: '#888', crosshairTagBg: '#000', crosshairTagText: '#fff', bg: '#111', up: '#089981', down: '#F23645', text: '#fff', mutedText: '#ccc' } as SurfaceFrame['colors'],
  } as SurfaceFrame
}

/** A 2D context that records texts and line starts and ignores the rest. */
function recordingContext() {
  const texts: Array<{ text: string; x: number; y: number }> = []
  const lines: Array<[number, number]> = []
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key === 'fillText') return (text: string, x: number, y: number) => { texts.push({ text, x, y }) }
      if (key === 'moveTo') return (x: number, y: number) => { lines.push([x, y]) }
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
      return key in target ? target[key] : () => undefined
    },
    set: (target, key, value) => { target[key] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts, lines }
}

/** A layer whose pane spans `top`–600 and reads "v<y>" at y. */
function layerWithPane(top: number, onHoverIndexChange?: (index: number | null) => void): DrawingLayer {
  return new DrawingLayer({
    getCandles: () => candles,
    intervalMs: HOUR,
    paneAt: (y) => (y >= top && y <= 600 ? { top, bottom: 600, value: `v${y}` } : null),
    onHoverIndexChange,
  })
}

/** Renders `layer` on `f` and returns what it drew. */
function paint(layer: DrawingLayer, f: SurfaceFrame) {
  const recording = recordingContext()
  layer.render(recording.ctx, f)
  return recording
}

/** The texts drawn on the price axis, where the crosshair's tag goes. */
const axisTexts = (texts: Array<{ text: string; x: number; y: number }>) => texts.filter((entry) => entry.x === 1006)

describe('crosshair in the indicator panes', () => {
  it('runs through a pane, its tag reading the pane\'s value at the pointer', () => {
    const layer = layerWithPane(400)
    const f = frame()
    paint(layer, f)
    // Nothing to pick in a pane: the pointer falls through to the default cursor.
    expect(layer.hover(207, 500)).toBeNull()
    const { texts, lines } = paint(layer, f)
    expect(axisTexts(texts)).toEqual([{ text: 'v500', x: 1006, y: 500.5 }])
    // The line through every pane on the candle (bar 10's centre is 210), and across this one at the pointer.
    expect(lines).toContainEqual([210.5, 0])
    expect(lines).toContainEqual([0, 500.5])
  })

  it('keeps the tag inside its pane', () => {
    const layer = layerWithPane(400)
    const f = frame()
    paint(layer, f)
    layer.hover(207, 402)
    expect(axisTexts(paint(layer, f).texts)).toEqual([{ text: 'v402', x: 1006, y: 409 }])
  })

  it('shows in a pane that fills the chart, without the OHLC line', () => {
    const layer = layerWithPane(0)
    const f = frame(0)
    paint(layer, f)
    layer.hover(207, 100)
    const { texts } = paint(layer, f)
    expect(axisTexts(texts)).toEqual([{ text: 'v100', x: 1006, y: 100.5 }])
    expect(texts.some((entry) => entry.text.startsWith('O '))).toBe(false)
  })

  it('stays on the price chart while measuring', () => {
    const layer = layerWithPane(400)
    const f = frame()
    paint(layer, f)
    layer.setTool('measure')
    expect(layer.pointerDown(207, 200)).toBe(true)
    layer.pointerMove(307, 500)
    expect(axisTexts(paint(layer, f).texts).map((entry) => entry.text)).not.toContain('v500')
  })

  it('tells the legends which candle it is on, and when it leaves', () => {
    const reported: Array<number | null> = []
    const layer = layerWithPane(400, (index) => reported.push(index))
    const f = frame()
    paint(layer, f)
    layer.hover(207, 500)
    paint(layer, f)
    layer.hover(215, 300)
    paint(layer, f)
    layer.hover(227, 300)
    paint(layer, f)
    layer.leave()
    paint(layer, f)
    expect(reported).toEqual([10, 11, null])
  })
})
