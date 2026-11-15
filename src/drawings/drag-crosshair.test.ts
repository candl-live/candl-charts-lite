import { beforeEach, describe, expect, it } from 'vitest'
import { DrawingLayer } from './drawing-layer'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'

// Regression coverage: dragging a selected drawing's body used to freeze the
// crosshair at wherever the pointer last was *before* the drag started —
// `pointerMove`/`pointerUp`'s drag branches updated the drawing's position
// but never touched `hoverPos` (the field the canvas crosshair/legend read
// from), unlike every other pointer path (measure, draft) which does. Each
// drag branch now sets `hoverPos` too, so the crosshair tracks the cursor
// while a drawing is being moved.

const PX_PER_BAR = 20
const BAR_MS = 60_000

function makeFrame(): SurfaceFrame {
  return {
    width: 1000,
    height: 1000,
    plotWidth: 1000,
    plotTop: 0, plotHeight: 1000,
    contentHeight: 1000,
    priceToY: (price: number) => 1000 - price,
    yToPrice: (y: number) => 1000 - y,
    timeToX: (time: number) => (time / BAR_MS) * PX_PER_BAR,
    xToTime: (x: number) => (x / PX_PER_BAR) * BAR_MS,
    ts: {
      xToIndex: (x: number) => x / PX_PER_BAR,
      centerX: (index: number) => index * PX_PER_BAR,
      indexToTime: (index: number) => index * BAR_MS,
      count: 0,
      intervalMs: BAR_MS,
    } as unknown as SurfaceFrame['ts'],
    priceScale: {} as SurfaceFrame['priceScale'],
    colors: {} as SurfaceFrame['colors'],
  } as SurfaceFrame
}

const CANDLES: Candle[] = Array.from({ length: 5 }, (_, index) => ({
  time: index * BAR_MS, open: 500, high: 500, low: 500, close: 500, volume: 0,
}))

function makeLayerWithTrendLine(): DrawingLayer {
  const layer = new DrawingLayer({ getCandles: () => CANDLES, intervalMs: BAR_MS })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = makeFrame()
  layer.setTool('trend-line')
  // Two clicks (no drag) commit a trend line from (100,800) to (300,800);
  // commitDrawing() resets the tool to 'crosshair' and selects the drawing.
  layer.pointerDown(100, 800)
  layer.pointerDown(300, 800)
  return layer
}

function hoverPos(layer: DrawingLayer): { x: number; y: number } | null {
  return (layer as unknown as { hoverPos: { x: number; y: number } | null }).hoverPos
}

describe('crosshair position while dragging a drawing', () => {
  let layer: DrawingLayer

  beforeEach(() => {
    layer = makeLayerWithTrendLine()
  })

  it('pointerMove during a body drag moves the crosshair with the cursor', () => {
    // Grab the line's body (midpoint) and drag it elsewhere.
    layer.pointerDown(200, 800)
    layer.pointerMove(250, 850)
    expect(hoverPos(layer)).toEqual({ x: 250, y: 850 })

    // Further movement keeps tracking, not stuck at the drag's start point.
    layer.pointerMove(400, 300)
    expect(hoverPos(layer)).toEqual({ x: 400, y: 300 })
  })

  it('pointerUp at the end of a drag also updates the crosshair position', () => {
    layer.pointerDown(200, 800)
    layer.pointerMove(280, 750)
    layer.pointerUp(320, 700)
    expect(hoverPos(layer)).toEqual({ x: 320, y: 700 })
  })

  it('dragging a handle (not just the body) also keeps the crosshair live', () => {
    // (100,800) is drawing `a`'s handle.
    layer.pointerDown(100, 800)
    layer.pointerMove(150, 600)
    expect(hoverPos(layer)).toEqual({ x: 150, y: 600 })
  })
})
