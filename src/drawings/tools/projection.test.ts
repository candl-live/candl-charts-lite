import { describe, expect, it } from 'vitest'
import type { BarsPatternDrawing, DrawingPoint, ForecastDrawing, GhostFeedDrawing } from '../types'
import { barsPatternGhosts, barsPatternTool } from './bars-pattern'
import { forecastCone, forecastLabel, forecastTool } from './forecast'
import { ghostFeedCandles, ghostFeedTool } from './ghost-feed'
import { callsOf, drag, expectPersistence, expectPlacedAndStored, placeThroughLayer, renderCalls, rounded, textsOf } from './port-test-support'
import { candles, frame, HOUR, newBase, pointAt, T0 } from './test-support'
import type { DrawingToolModule } from './types'

const f = frame()
const at = (x: number, y: number): DrawingPoint => pointAt(f, x, y)
const create = { intervalMs: HOUR, frame: f, x: 0 }

type TwoPoint = ForecastDrawing | BarsPatternDrawing | GhostFeedDrawing

/** The behaviour every two-point projection tool shares. */
function sharedBehaviour<D extends TwoPoint>(tool: DrawingToolModule<D>, placed: () => D, minSize: { below: [number, number]; above: [number, number] }): void {
  it('creates a draft whose b follows the pointer', () => {
    const drawing = tool.create(newBase(), at(110, 400), create)
    expect(drawing).toMatchObject({ kind: tool.kind, a: at(110, 400), b: at(110, 400) })
    tool.updateDraft(drawing, at(310, 300), null)
    expect(drawing.b).toEqual(at(310, 300))
  })

  it('has a size from 4px', () => {
    const drawing = tool.create(newBase(), at(300, 300), create)
    expect(tool.hasSize({ ...drawing, b: at(...minSize.below) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(...minSize.above) }, f)).toBe(true)
  })

  it('handles a and b drag their points; move translates both', () => {
    const drawing = placed()
    expect(tool.handles(drawing, f).map((handle) => handle.role)).toEqual(['a', 'b'])
    tool.dragHandle(drawing, placed(), 'a', at(10, 10), at(0, 0))
    tool.dragHandle(drawing, placed(), 'b', at(20, 20), at(0, 0))
    expect([drawing.a, drawing.b]).toEqual([at(10, 10), at(20, 20)])
    tool.move(drawing, placed(), 3 * HOUR, 4)
    expect([drawing.a, drawing.b]).toEqual([placed().a, placed().b].map((point) => ({ time: point.time + 3 * HOUR, price: point.price + 4 })))
  })

  it('persists with both points only', () => {
    expectPersistence(tool, placed(), { a: { time: 1 }, b: 'b' })
  })
}

describe('forecast', () => {
  const tool = forecastTool
  // a: price 200; b: price 300, ten bars on.
  const placed = (): ForecastDrawing => ({ ...tool.create(newBase(), at(110, 400), create), b: at(310, 300) })

  sharedBehaviour(tool, placed, { below: [303.9, 300], above: [304.1, 300] })

  it('the cone opens from a to b ± a quarter of the move, labelled with the move', () => {
    expect(rounded(forecastCone(placed(), f))).toEqual({
      apex: { x: 110, y: 400 }, target: { x: 310, y: 300 }, upper: { x: 310, y: 275 }, lower: { x: 310, y: 325 },
    })
    expect(forecastLabel(placed(), HOUR)).toBe('+50.00% · 10 bars')
    expect(forecastLabel({ ...placed(), b: at(210, 500) }, HOUR)).toBe('-50.00% · 5 bars')
  })

  it('hit-tests the cone and its line, not 16px past the cone\'s edge', () => {
    expect(tool.hitTest(placed(), f, 300, 300)).toBe(true)
    expect(tool.hitTest(placed(), f, 200, 355)).toBe(true) // on the line a→b
    expect(tool.hitTest(placed(), f, 300, 328.75 + 16)).toBe(false)
  })

  it('renders the cone, the dashed line and the labels', () => {
    const trace = renderCalls(tool, f, placed())
    // Source (a's price), target (the move), and the outcome the candles show.
    expect(textsOf(trace)).toEqual(['200.00', '+50.00% · 10 bars', 'Success'])
    expect(rounded(callsOf(trace, 'lineTo'))).toEqual(expect.arrayContaining([[310, 275], [310, 325], [310, 300]]))
    // Dashed: the line's style, which a new forecast starts with.
    expect(callsOf(trace, 'setLineDash')).toContainEqual([[8, 6]])
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('forecast', drag(110, 400, 310, 300))
    expectPlacedAndStored(layer, drawing, 'forecast')
  })
})

describe('bars-pattern', () => {
  const tool = barsPatternTool
  // Bars 5 to 7 of the mock candles.
  const placed = (): BarsPatternDrawing => ({ ...tool.create(newBase(), at(110, 320), create), b: at(150, 280) })

  sharedBehaviour(tool, placed, { below: [303.9, 100], above: [304.1, 300] })

  it('copies the source bars after the last candle, the first open on the last close', () => {
    const ghosts = barsPatternGhosts(placed(), candles, HOUR)
    const last = candles[candles.length - 1]
    const shift = last.close - candles[5].open
    expect(ghosts).toEqual(candles.slice(5, 8).map((candle, index) => ({
      time: last.time + (index + 1) * HOUR,
      open: candle.open + shift, high: candle.high + shift, low: candle.low + shift, close: candle.close + shift,
      volume: candle.volume,
    })))
    // By hand: bar 5 opens 290, closes 296; the last candle (bar 39) closes 300.
    expect(ghosts[0]).toMatchObject({ time: T0 + 40 * HOUR, open: 300, close: 306, high: 313, low: 295 })
    // Points the other way round pick the same bars; no candles, or none in range, copy nothing.
    expect(barsPatternGhosts({ ...placed(), a: placed().b, b: placed().a }, candles, HOUR)).toEqual(ghosts)
    expect(barsPatternGhosts(placed(), [], HOUR)).toEqual([])
    expect(barsPatternGhosts({ ...placed(), a: at(900, 1), b: at(950, 1) }, candles, HOUR)).toEqual([])
  })

  it('paints the copy with the chart\'s candle painter, in the line colour', () => {
    const trace = renderCalls(tool, f, placed())
    // Ghost 0 sits at bar 40 (x 810): its wick 313→295 and its 15px body 306→300.
    expect(callsOf(trace, 'fillRect')).toEqual(expect.arrayContaining([[810, 287, 1, 18], [803, 294, 15, 6]]))
    expect(callsOf(trace, 'fillRect')).toHaveLength(6)
    expect(trace).toContainEqual(['=', 'fillStyle', placed().lineColor])
    expect(textsOf(trace)).toEqual(['3 bars'])
    expect(rounded(callsOf(trace, 'strokeRect'))).toEqual([[110, 280, 40, 40]])
  })

  it('hit-tests its source box and, given the candles, its copy; not 16px clear of both', () => {
    const drawing = placed()
    expect(tool.hitTest(drawing, f, 130, 300)).toBe(true)
    expect(tool.hitTest(drawing, f, 130, 336)).toBe(false)
    // Without the candles there's no copy to pick.
    expect(tool.hitTest(drawing, f, 830, 300)).toBe(false)
    expect(tool.hitTest(drawing, f, 830, 300, { candles })).toBe(true)
    expect(tool.hitTest(drawing, f, 900, 300, { candles })).toBe(false)
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('bars-pattern', drag(110, 320, 150, 280))
    expectPlacedAndStored(layer, drawing, 'bars-pattern')
  })
})

describe('ghost-feed', () => {
  const tool = ghostFeedTool
  // Price 200 to 300 over five bars.
  const placed = (): GhostFeedDrawing => ({ ...tool.create(newBase(), at(110, 400), create), b: at(210, 300) })

  sharedBehaviour(tool, placed, { below: [303.9, 300], above: [304.1, 300] })

  it('walks one candle per bar from a to b, each opening on the last close', () => {
    const ghosts = ghostFeedCandles(placed(), HOUR)
    expect(ghosts.map((ghost) => (ghost.time - placed().a.time) / HOUR)).toEqual([1, 2, 3, 4, 5])
    expect(rounded(ghosts.map((ghost) => [ghost.open, ghost.close]))).toEqual([[200, 220], [220, 240], [240, 260], [260, 280], [280, 300]])
    // Wicks: 0.8 × (0.6 × the 20 step + 100 / 5 / 4) past the body.
    expect(rounded(ghosts[0])).toMatchObject({ high: 233.6, low: 186.4 })
    // Leftward feeds walk back in time; a huge span is capped.
    expect(ghostFeedCandles({ ...placed(), b: at(10, 300) }, HOUR).map((ghost) => (ghost.time - placed().a.time) / HOUR)).toEqual([-1, -2, -3, -4, -5])
    expect(ghostFeedCandles({ ...placed(), b: { time: placed().a.time + 5000 * HOUR, price: 1 } }, HOUR)).toHaveLength(1000)
  })

  it('hit-tests its box, not 16px outside it', () => {
    expect(tool.hitTest(placed(), f, 160, 350)).toBe(true)
    expect(tool.hitTest(placed(), f, 226, 350)).toBe(false)
  })

  it('paints its candles with the chart\'s candle painter and labels its length', () => {
    const trace = renderCalls(tool, f, placed())
    expect(callsOf(trace, 'fillRect')).toHaveLength(10)
    expect(textsOf(trace)).toEqual(['5 bars'])
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('ghost-feed', drag(110, 400, 210, 300))
    expectPlacedAndStored(layer, drawing, 'ghost-feed')
  })
})
