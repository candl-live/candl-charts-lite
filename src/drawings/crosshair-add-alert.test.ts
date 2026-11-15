import { describe, expect, it, vi } from 'vitest'
import { DrawingLayer } from './drawing-layer'
import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'

// The crosshair's ⊕ sits beside its price tag and adds an alert at the price
// under the pointer. It follows the crosshair up and down, so it owns the
// plot's last 20px column, and shows only with the plain crosshair tool.

const PX_PER_BAR = 20
const BAR_MS = 60_000
/** Middle of the ⊕, which spans plotWidth − 20 to plotWidth − 2. */
const PLUS_X = 989

const frame = {
  width: 1064,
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

const CANDLES: Candle[] = Array.from({ length: 5 }, (_, index) => ({
  time: index * BAR_MS, open: 500, high: 500, low: 500, close: 500, volume: 0,
}))

function makeLayer(withAlerts = true) {
  const onAddAlert = vi.fn()
  const layer = new DrawingLayer({ getCandles: () => CANDLES, intervalMs: BAR_MS, onAddAlert: withAlerts ? onAddAlert : undefined })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame
  return { layer, onAddAlert }
}

describe("the crosshair's ⊕", () => {
  it('adds an alert at the price that was under the press', () => {
    const { layer, onAddAlert } = makeLayer()
    expect(layer.hover(PLUS_X, 400)).toBe('pointer')
    expect(layer.pointerDown(PLUS_X, 400)).toBe(true)
    layer.pointerMove(PLUS_X, 404)
    layer.pointerUp(PLUS_X, 404)
    expect(onAddAlert).toHaveBeenCalledExactlyOnceWith(600)
  })

  it('does nothing when the press slides off it', () => {
    const { layer, onAddAlert } = makeLayer()
    layer.pointerDown(PLUS_X, 400)
    layer.pointerUp(900, 400)
    layer.pointerDown(PLUS_X, 400)
    layer.pointerCancel()
    layer.pointerUp(PLUS_X, 400)
    expect(onAddAlert).not.toHaveBeenCalled()
  })

  it('leaves the rest of the chart to the crosshair', () => {
    const { layer, onAddAlert } = makeLayer()
    expect(layer.hover(960, 400)).toBe('crosshair')
    layer.pointerDown(960, 400)
    layer.pointerUp(960, 400)
    expect(onAddAlert).not.toHaveBeenCalled()
  })

  it('is not there while a drawing tool is active', () => {
    const { layer, onAddAlert } = makeLayer()
    layer.setTool('trend-line')
    expect(layer.hover(PLUS_X, 400)).toBe('crosshair')
    layer.pointerDown(PLUS_X, 400)
    layer.pointerUp(PLUS_X, 400)
    expect(onAddAlert).not.toHaveBeenCalled()
  })

  it('leaves touch presses and Shift+press (measure) alone', () => {
    const { layer, onAddAlert } = makeLayer()
    layer.pointerDown(PLUS_X, 400, 'touch')
    layer.pointerUp(PLUS_X, 400)
    layer.pointerDown(PLUS_X, 400, 'mouse', true)
    layer.pointerUp(PLUS_X, 300)
    expect(onAddAlert).not.toHaveBeenCalled()
  })

  it('is not there when the crosshair is turned off, or nobody handles alerts', () => {
    const { layer } = makeLayer()
    layer.setChartSettings({ ...DEFAULT_CHART_SETTINGS, showCrosshair: false })
    expect(layer.hover(PLUS_X, 400)).toBe('crosshair')
    expect(makeLayer(false).layer.hover(PLUS_X, 400)).toBe('crosshair')
  })
})
