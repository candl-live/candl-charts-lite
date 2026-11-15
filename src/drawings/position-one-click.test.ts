import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import { describe, expect, it } from 'vitest'
import { TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer } from './drawing-layer'
import type { PositionDrawing } from './types'

// A long or short position is placed with one click: the entry where the
// click lands, a box about a fifth of the chart wide, the stop 5% of the
// visible prices away and the target twice as far. It lands selected, so its
// zones can be dragged straight away, and the tool goes back to the crosshair.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
const candles: Candle[] = times.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))

/** 1000px plot of 50 bar slots (20px each); prices 0–600 top to bottom. */
function frame(): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064, height: 622, plotWidth: 1000, plotTop: 0, plotHeight: 600, contentHeight: 600,
    priceToY: (price: number) => 600 - price,
    yToPrice: (y: number) => 600 - y,
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    ts,
    priceScale: {} as SurfaceFrame['priceScale'],
    settings: DEFAULT_CHART_SETTINGS, time: DEFAULT_TIME_STYLE,
    colors: {} as SurfaceFrame['colors'],
  } as SurfaceFrame
}

function place(tool: 'long-position' | 'short-position'): { layer: DrawingLayer; drawing: PositionDrawing } {
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame()
  layer.setMagnet(false)
  layer.setTool(tool)
  layer.pointerDown(207, 250)
  return { layer, drawing: layer.getSelected() as unknown as PositionDrawing }
}

describe('position tools', () => {
  it('place a whole long trade in one click', () => {
    const { layer, drawing } = place('long-position')
    expect(drawing.kind).toBe('long-position')
    expect(drawing.a).toEqual({ time: T0 + 10 * HOUR, price: 350 })
    // 180px wide (18% of the plot): the slot at x 387.
    expect(drawing.b).toEqual({ time: T0 + 19 * HOUR, price: 350 })
    expect(drawing.stop).toBe(320)
    expect(drawing.target).toBe(410)
    expect(layer.getTool()).toBe('crosshair')
  })

  it('mirror the zones for a short', () => {
    const { drawing } = place('short-position')
    expect(drawing.stop).toBe(380)
    expect(drawing.target).toBe(290)
  })
})
