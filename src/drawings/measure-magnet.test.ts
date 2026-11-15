import { beforeEach, describe, expect, it } from 'vitest'
import { DrawingLayer } from './drawing-layer'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'

// Regression coverage: the measure tool used to hard-code `snap: false` at
// every one of its pointer call sites (pointerDown/pointerMove/pointerUp/
// hover), so it never honoured the magnet — unlike every drawing tool, which
// passes `snap: true` and lets `snapPoint` decide based on magnet state. Each
// call site now passes `snap: true` and defers to the magnet toggle, exactly
// like the drawing tools already did.

const PX_PER_BAR = 20
const BAR_MS = 60_000

// Linear, easily-invertible mapping: price 1000 - y, time (x / pxPerBar) * barMs.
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

// Candles 0-4 sit far from every test's target price so they never win the
// nearest-OHLC search; candle 5 (time 300_000) is the one under test.
const CANDLES: Candle[] = [
  ...Array.from({ length: 5 }, (_, index) => ({ time: index * BAR_MS, open: 1, high: 1, low: 1, close: 1, volume: 0 })),
  { time: 5 * BAR_MS, open: 100, high: 110, low: 90, close: 105, volume: 0 },
]

function makeLayer(): DrawingLayer {
  const layer = new DrawingLayer({ getCandles: () => CANDLES, intervalMs: BAR_MS })
  // `frame` is only ever assigned inside render(), which needs a real canvas
  // context; every pointer method just reads it, so set it directly for a
  // pointer-only test instead of standing up a canvas.
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = makeFrame()
  layer.setTool('measure')
  return layer
}

function measureState(layer: DrawingLayer): { a: { time: number; price: number }; b: { time: number; price: number } } {
  return (layer as unknown as { measure: { a: { time: number; price: number }; b: { time: number; price: number } } }).measure
}

describe('measure tool + magnet', () => {
  let layer: DrawingLayer

  beforeEach(() => {
    layer = makeLayer()
  })

  it('pointerDown snaps to the nearest candle OHLC when the magnet is on (default)', () => {
    // Raw point here is {time: 315_000, price: 115}; candle 5's high (110)
    // at time 300_000 is the nearest OHLC value within the magnet threshold.
    layer.pointerDown(105, 885)
    expect(measureState(layer).a).toEqual({ time: 5 * BAR_MS, price: 110 })
  })

  it('pointerMove keeps snapping the live endpoint while dragging', () => {
    layer.pointerDown(105, 885)
    // Raw point here is {time: 315_000, price: 102}; candle 5's open (100)
    // is now the nearest OHLC value — distinct from the first assertion's
    // high (110), so this isn't just re-checking a hard-coded constant.
    layer.pointerMove(105, 898)
    expect(measureState(layer).b).toEqual({ time: 5 * BAR_MS, price: 100 })
  })

  it('hover keeps the in-progress endpoint snapped, same as pointerMove', () => {
    layer.pointerDown(105, 885)
    layer.hover(105, 898)
    expect(measureState(layer).b).toEqual({ time: 5 * BAR_MS, price: 100 })
  })

  it('pointerUp snaps the final endpoint too', () => {
    layer.pointerDown(105, 885)
    layer.pointerMove(105, 898)
    layer.pointerUp(105, 898)
    expect(measureState(layer).b).toEqual({ time: 5 * BAR_MS, price: 100 })
  })

  it('leaves the price where the pointer is once the magnet is switched off', () => {
    layer.setMagnet(false)
    layer.pointerDown(105, 885)
    // The time still lands on the candle under the pointer, like the crosshair.
    expect(measureState(layer).a).toEqual({ time: 5 * BAR_MS, price: 115 })
  })

  it('Shift+Click quick-measure from the crosshair tool also snaps', () => {
    const shiftLayer = makeLayer()
    shiftLayer.setTool('crosshair')
    shiftLayer.pointerDown(105, 885, 'mouse', true)
    expect(measureState(shiftLayer).a).toEqual({ time: 5 * BAR_MS, price: 110 })
  })
})
