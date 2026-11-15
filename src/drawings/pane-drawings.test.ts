import { DEFAULT_CHART_SETTINGS } from '../chart/themes'
import { describe, expect, it } from 'vitest'
import { TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer, type DrawingPaneRegion } from './drawing-layer'
import type { TrendLineDrawing } from './types'

// Drawings on an indicator's pane: placed, picked and dragged in that pane's
// own units (an RSI pane's 0–100, not the instrument's prices), never snapped
// to candles, and kept out of the price chart's way.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
const candles: Candle[] = times.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))

/** The price chart is rows 0–600 (prices 600–0); the RSI pane below it is
 *  rows 600–800, with 100 at its top and 0 at its bottom. */
const RSI: DrawingPaneRegion = {
  id: 'rsi-a',
  top: 600,
  bottom: 800,
  scale: { priceToY: (value) => 800 - value * 2, yToPrice: (y) => (800 - y) / 2 },
}

function frame(): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064, height: 822, plotWidth: 1000, plotTop: 0, plotHeight: 600, contentHeight: 800,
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

function setup(regions: DrawingPaneRegion[] = [RSI]): { layer: DrawingLayer; panes: DrawingPaneRegion[] } {
  const panes = [...regions]
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR, paneRegions: () => panes })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame()
  return { layer, panes }
}

function drawLine(layer: DrawingLayer, from: [number, number], to: [number, number]): TrendLineDrawing {
  layer.setTool('trend-line')
  layer.pointerDown(...from)
  layer.pointerDown(...to)
  return layer.getSelected() as TrendLineDrawing
}

describe('drawings on an indicator pane', () => {
  it('are placed in the pane’s units and remember the pane', () => {
    const { layer } = setup()
    const line = drawLine(layer, [207, 700], [407, 650])
    expect(line.pane).toBe('rsi-a')
    expect(line.a.price).toBe(50)
    expect(line.b.price).toBe(75)
    const onPrice = drawLine(layer, [207, 300], [407, 200])
    expect(onPrice.pane).toBeUndefined()
    expect(onPrice.a.price).toBe(300)
  })

  it('are never pulled to candle prices by the magnet', () => {
    const { layer } = setup()
    layer.setMagnet(true, 3)
    expect(drawLine(layer, [207, 700], [407, 650]).a.price).toBe(50)
    // On the price chart the strong magnet does snap (to the 300–310 candles).
    expect([290, 300, 305, 310]).toContain(drawLine(layer, [207, 280], [407, 200]).a.price)
  })

  it('are picked only in their own pane', () => {
    const { layer } = setup()
    const line = drawLine(layer, [207, 700], [407, 700])
    layer.pointerDown(700, 100)
    expect(layer.getSelected()).toBeNull()
    // Row 100 of the price chart is where the line would be if it were drawn there.
    layer.pointerDown(300, 100)
    expect(layer.getSelected()).toBeNull()
    layer.pointerDown(300, 700)
    expect(layer.getSelected()?.id).toBe(line.id)
  })

  it('drag in the pane’s units and stay inside it', () => {
    const { layer } = setup()
    drawLine(layer, [207, 700], [407, 700])
    layer.pointerDown(300, 700)
    layer.pointerMove(300, 680)
    layer.pointerUp(300, 680)
    const moved = layer.getSelected() as TrendLineDrawing
    expect(moved.a.price).toBe(60)
    expect(moved.b.price).toBe(60)
    // Its end dragged far below the chart stops at the pane's bottom row (one past the divider).
    layer.pointerDown(407, 680)
    layer.pointerMove(407, 950)
    layer.pointerUp(407, 950)
    expect((layer.getSelected() as TrendLineDrawing).b.price).toBe(0)
  })

  it('aren’t there when their pane isn’t (hidden, or another chart without that indicator)', () => {
    const { layer, panes } = setup()
    drawLine(layer, [207, 700], [407, 700])
    layer.pointerDown(700, 100)
    panes.length = 0
    layer.pointerDown(300, 700)
    expect(layer.getSelected()).toBeNull()
  })

  it('go with their indicator, and come back where they were', () => {
    const { layer } = setup()
    const onPane = drawLine(layer, [207, 700], [407, 650])
    drawLine(layer, [207, 300], [407, 200])
    const taken = layer.takeDrawingsOnPane('rsi-a')
    expect(taken.map((entry) => [entry.index, entry.drawing.id])).toEqual([[0, onPane.id]])
    expect(layer.listDrawings().map((drawing) => drawing.pane)).toEqual([undefined])
    layer.putBackDrawings(taken)
    expect(layer.listDrawings().map((drawing) => drawing.id)[0]).toBe(onPane.id)
    // Put back twice: still one copy.
    layer.putBackDrawings(taken)
    expect(layer.listDrawings()).toHaveLength(2)
  })
})

describe('hidden drawings', () => {
  it('can’t be picked on the chart, and are shown again by undo', () => {
    const { layer } = setup()
    const line = drawLine(layer, [207, 300], [407, 300])
    layer.setDrawingsHidden([line.id], true)
    layer.selectIds([])
    layer.pointerDown(300, 300)
    expect(layer.getSelected()).toBeNull()
    layer.undo()
    layer.pointerDown(300, 300)
    expect(layer.getSelected()?.id).toBe(line.id)
  })
})

describe('arranging a pane', () => {
  it('reorders only that pane’s drawings and sets their groups, in one undo step', () => {
    const { layer } = setup()
    const a = drawLine(layer, [207, 300], [407, 300])
    const p = drawLine(layer, [207, 700], [407, 700])
    const b = drawLine(layer, [207, 200], [407, 200])
    const group = { id: 'g', name: 'Group 1' }
    layer.arrangePane(undefined, [{ id: b.id, group }, { id: a.id, group }])
    expect(layer.listDrawings().map((drawing) => [drawing.id, drawing.group?.name])).toEqual([[b.id, 'Group 1'], [p.id, undefined], [a.id, 'Group 1']])
    layer.undo()
    expect(layer.listDrawings().map((drawing) => drawing.id)).toEqual([a.id, p.id, b.id])
  })

  it('ignores an arrangement that isn’t exactly the pane’s drawings', () => {
    const { layer } = setup()
    const a = drawLine(layer, [207, 300], [407, 300])
    drawLine(layer, [207, 200], [407, 200])
    layer.arrangePane(undefined, [{ id: a.id, group: null }])
    expect(layer.listDrawings()).toHaveLength(2)
    expect(layer.listDrawings()[0].id).toBe(a.id)
  })

  it('tells listeners about every change', () => {
    const { layer } = setup()
    let calls = 0
    const off = layer.onChange(() => { calls += 1 })
    const line = drawLine(layer, [207, 300], [407, 300])
    layer.setDrawingsLocked([line.id], true)
    expect(calls).toBeGreaterThanOrEqual(2)
    off()
    const before = calls
    layer.setDrawingsLocked([line.id], false)
    expect(calls).toBe(before)
  })
})
