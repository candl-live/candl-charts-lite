import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import { describe, expect, it } from 'vitest'
import { formatFullTime, TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer } from './drawing-layer'

// A selected position marks its span on the time axis as is usual: it does: a
// pale blue band between its start and end, and a blue tag with the time at
// each end. Nothing is marked once it's deselected.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
const candles: Candle[] = times.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))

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
    colors: { crosshair: '#888', crosshairTagBg: '#000', crosshairTagText: '#fff', bg: '#000', up: '#089981', down: '#F23645', text: '#fff', mutedText: '#ccc' } as SurfaceFrame['colors'],
  } as SurfaceFrame
}

/** Records fills on the time axis (y at or below the content), with their colour. */
function recordingContext() {
  const state: Record<string | symbol, unknown> = {}
  const axis: string[] = []
  let pathTop = 0
  const ctx = new Proxy(state, {
    get: (target, key) => {
      if (key === 'fillRect') return (_x: number, y: number) => { if (y > 600) axis.push(`band ${String(target.fillStyle)}`) }
      if (key === 'moveTo' || key === 'rect' || key === 'arcTo') return (_x: number, y: number) => { pathTop = y }
      if (key === 'beginPath') return () => { pathTop = 0 }
      if (key === 'fill') return () => { if (pathTop > 600) axis.push(`tag ${String(target.fillStyle)}`) }
      if (key === 'fillText') return (text: string, _x: number, y: number) => { if (y > 600) axis.push(`text ${String(target.fillStyle)} ${text}`) }
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
      return key in target ? target[key] : () => undefined
    },
    set: (target, key, value) => { target[key] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, axis }
}

function placed() {
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame()
  layer.setMagnet(false)
  layer.setTool('long-position')
  layer.pointerDown(207, 250)
  return layer
}

describe('a selected position on the time axis', () => {
  it('shows a blue band with a tag at its start and end', () => {
    const layer = placed()
    const { ctx, axis } = recordingContext()
    layer.render(ctx, frame())
    const start = formatFullTime(T0 + 10 * HOUR, HOUR, DEFAULT_TIME_STYLE)
    const end = formatFullTime(T0 + 19 * HOUR, HOUR, DEFAULT_TIME_STYLE)
    expect(axis).toEqual([
      'band rgba(41, 98, 255, 0.25)',
      'tag #2962FF', `text #ffffff ${start}`,
      'tag #2962FF', `text #ffffff ${end}`,
    ])
  })

  it('marks nothing once deselected', () => {
    const layer = placed()
    layer.selectIds([])
    const { ctx, axis } = recordingContext()
    layer.render(ctx, frame())
    expect(axis).toEqual([])
  })
})
