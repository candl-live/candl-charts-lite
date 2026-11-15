import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import type { Drawing, DisjointChannelDrawing, FlatChannelDrawing, RegressionChannelDrawing } from '../types'
import { bandPolygon, disjointChannelTool } from './disjoint-channel'
import { flatChannelTool } from './flat-channel'
import {
  bar,
  drag,
  expectPersistence,
  fills,
  handleAt,
  made,
  placeThroughLayer,
  presses,
  printed,
  renderTrace,
  rolesOf,
  strokedSegments,
} from './line-tools-test-kit'
import { computeRegression, regressionChannelTool, REGRESSION_DEVIATIONS } from './regression-channel'
import { LINE_HIT_RADIUS } from './shared'
import { candles, frame, HOUR, newLayer, pointAt, recordingContext, type Trace } from './test-support'
import type { DraftContext, DrawingToolModule } from './types'

// The classic channels. Bar i sits at x = 20i + 10 and price p at y = 600 - p.

const f = frame()
const R2 = LINE_HIT_RADIUS * 2

function draftContext<D extends Drawing>(tool: DrawingToolModule<D>): DraftContext {
  return { frame: f, hasSize: (drawing) => tool.hasSize(drawing as D, f) }
}

describe('Disjoint Channel', () => {
  const tool = disjointChannelTool
  // Edges (110, 300)→(210, 250) and (110, 350)→(210, 320).
  const channel: DisjointChannelDrawing = made(tool, f, bar(5, 300), {
    b: bar(10, 350), c: bar(5, 250), d: bar(10, 280),
  })

  it('creates all four points at the press', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(drawing).toMatchObject({ kind: 'disjoint-channel', a: bar(5, 300), b: bar(5, 300), c: bar(5, 300), d: bar(5, 300) })
  })

  it('places the first edge, then the second edge start (parallel preview), then its end', () => {
    const drawing = made(tool, f, bar(5, 300))
    tool.updateDraft(drawing, bar(10, 350), 'first')
    expect(drawing).toMatchObject({ b: bar(10, 350), c: bar(10, 350), d: bar(10, 350) })
    tool.updateDraft(drawing, bar(5, 250), 'second-start')
    expect(drawing).toMatchObject({ c: bar(5, 250), d: bar(10, 300) })
    tool.updateDraft(drawing, bar(10, 280), 'second-end')
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 350), c: bar(5, 250), d: bar(10, 280) })
  })

  it('steps through its stages on presses and commits once the second edge has length', () => {
    const draft = tool.draft!
    const context = draftContext(tool)
    expect(draft.initialStage).toBe('first')
    expect(draft.press(made(tool, f, bar(5, 300)), 'first', context)).toEqual({ stage: 'first', commit: false })
    expect(draft.press(channel, 'first', context)).toEqual({ stage: 'second-start', commit: false })
    expect(draft.release(channel, 'first', true, context)).toBe('second-start')
    expect(draft.release(channel, 'first', false, context)).toBe('first')
    expect(draft.press(channel, 'second-start', context)).toEqual({ stage: 'second-end', commit: false })
    expect(draft.press(channel, 'second-end', context)).toEqual({ stage: 'second-end', commit: true })
    expect(draft.press({ ...channel, d: channel.c }, 'second-end', context)).toEqual({ stage: 'second-end', commit: false })
  })

  it('draws only the first edge while it is being drawn', () => {
    const trace: Trace = []
    expect(tool.renderDraft!(recordingContext(trace), f, channel, 'first')).toBe(true)
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 250]])
    expect(tool.renderDraft!(recordingContext([]), f, channel, 'second-end')).toBe(false)
  })

  it('has size from 4px of first edge', () => {
    expect(tool.hasSize({ ...channel, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...channel, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
  })

  it('orders its band left to right so it never crosses itself', () => {
    const p = { x: 0, y: 0 }
    const q = { x: 10, y: 0 }
    const r = { x: 0, y: 10 }
    const s = { x: 10, y: 10 }
    expect(bandPolygon(p, q, r, s)).toEqual([p, q, s, r])
    expect(bandPolygon(q, p, s, r)).toEqual([p, q, s, r])
  })

  it('fills between the edges and strokes both', () => {
    const trace = renderTrace(tool, f, channel)
    expect(fills(trace)).toBe(1)
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 250], [110, 350, 210, 320]])
  })

  it('has a handle at each end of each edge, each dragging its point', () => {
    const handles = tool.handles(channel, f)
    expect(rolesOf(handles)).toEqual(['top-start', 'top-end', 'bottom-start', 'bottom-end'])
    expect(handles.map(({ x, y }) => [x, y])).toEqual([[110, 300], [210, 250], [110, 350], [210, 320]])
    for (const [role, key] of [['top-start', 'a'], ['top-end', 'b'], ['bottom-start', 'c'], ['bottom-end', 'd']] as const) {
      const dragged = structuredClone(channel)
      tool.dragHandle(dragged, channel, role, bar(20, 100), bar(0, 0))
      expect(dragged[key]).toEqual(bar(20, 100))
      expect({ ...dragged, [key]: channel[key] }).toEqual(channel)
    }
  })

  it('moves all four points', () => {
    const moved = structuredClone(channel)
    tool.move(moved, channel, HOUR, 10)
    expect(moved).toMatchObject({ a: bar(6, 310), b: bar(11, 360), c: bar(6, 260), d: bar(11, 290) })
  })

  it('is hit on an edge or inside, not 2× the radius below it', () => {
    expect(tool.hitTest(channel, f, 160, 275)).toBe(true)
    expect(tool.hitTest(channel, f, 160, 305)).toBe(true)
    expect(tool.hitTest(channel, f, 160, 335 + R2)).toBe(false)
  })

  it('stores four points', () => {
    expectPersistence(tool, channel, ['a', 'b', 'c', 'd'])
  })

  it('is placed through the layer: a drag, then two presses', () => {
    const drawing = placeThroughLayer('disjoint-channel', [...drag([110, 300], [210, 250]), ...presses([110, 350], [210, 320])])
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 350), c: bar(5, 250), d: bar(10, 280) })
  })
})

describe('Flat Channel', () => {
  const tool = flatChannelTool
  // Baseline (110, 300)→(210, 250), flat edge at y = 400.
  const channel: FlatChannelDrawing = made(tool, f, bar(5, 300), { b: bar(10, 350), flatPrice: 200 })

  it('creates the baseline and flat price at the press; b, then the flat price, follow the pointer', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(drawing).toMatchObject({ kind: 'flat-channel', a: bar(5, 300), b: bar(5, 300), flatPrice: 300 })
    tool.updateDraft(drawing, bar(10, 350), 'baseline')
    expect(drawing).toMatchObject({ b: bar(10, 350), flatPrice: 350 })
    tool.updateDraft(drawing, bar(7, 200), 'flat')
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 350), flatPrice: 200 })
  })

  it('moves on to the flat edge, and commits once it stands 4px clear of the baseline', () => {
    const draft = tool.draft!
    const context = draftContext(tool)
    expect(draft.press(channel, 'baseline', context)).toEqual({ stage: 'flat', commit: false })
    expect(draft.release(channel, 'baseline', true, context)).toBe('flat')
    expect(draft.press(channel, 'flat', context)).toEqual({ stage: 'flat', commit: true })
    const tight = { ...channel, b: bar(10, 301), flatPrice: 303.9 }
    expect(draft.press(tight, 'flat', context).commit).toBe(false)
    expect(draft.press({ ...tight, flatPrice: 304.1 }, 'flat', context).commit).toBe(true)
  })

  it('has size from 4px of baseline', () => {
    expect(tool.hasSize({ ...channel, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...channel, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
  })

  it('fills between and strokes the baseline and the flat edge', () => {
    const trace = renderTrace(tool, f, channel)
    expect(fills(trace)).toBe(1)
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 250], [110, 400, 210, 400]])
  })

  it('has handles a, b and the flat edge at its middle', () => {
    const handles = tool.handles(channel, f)
    expect(rolesOf(handles)).toEqual(['a', 'b', 'horizontal'])
    expect(handleAt(handles, 'horizontal')).toEqual({ x: 160, y: 400 })
    const draggedA = structuredClone(channel)
    tool.dragHandle(draggedA, channel, 'a', bar(3, 320), bar(5, 300))
    expect(draggedA).toEqual({ ...channel, a: bar(3, 320) })
    const draggedB = structuredClone(channel)
    tool.dragHandle(draggedB, channel, 'b', bar(12, 330), bar(10, 350))
    expect(draggedB).toEqual({ ...channel, b: bar(12, 330) })
    const draggedFlat = structuredClone(channel)
    tool.dragHandle(draggedFlat, channel, 'horizontal', bar(30, 150), bar(7, 200))
    expect(draggedFlat).toEqual({ ...channel, flatPrice: 150 })
  })

  it('moves the baseline and the flat price', () => {
    const moved = structuredClone(channel)
    tool.move(moved, channel, -HOUR, 25)
    expect(moved).toMatchObject({ a: bar(4, 325), b: bar(9, 375), flatPrice: 225 })
  })

  it('is hit on an edge or inside, not 2× the radius past the flat edge', () => {
    expect(tool.hitTest(channel, f, 160, 400)).toBe(true)
    expect(tool.hitTest(channel, f, 160, 330)).toBe(true)
    expect(tool.hitTest(channel, f, 160, 400 + R2)).toBe(false)
  })

  it('stores the baseline and a finite flat price', () => {
    expectPersistence(tool, channel, ['a', 'b', 'flatPrice'])
    expect(tool.isPersisted({ ...channel, flatPrice: Number.NaN })).toBe(false)
  })

  it('is placed through the layer: a drag, then a press', () => {
    const drawing = placeThroughLayer('flat-channel', [...drag([110, 300], [210, 250]), ...presses([160, 400])])
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 350), flatPrice: 200 })
  })
})

describe('Regression Channel', () => {
  const tool = regressionChannelTool
  // Closes 310, 330, 320 on bars 5–7: by hand, Σk = 3, Σc = 960, Σk² = 5,
  // Σkc = 970, so slope = (3·970 − 3·960)/(3·5 − 9) = 5 a bar and the
  // intercept (960 − 15)/3 = 315. The fit 315, 320, 325 leaves −5, 10, −5:
  // σ = √(150/3) = √50.
  const fitted: Candle[] = candles.map((candle, index) => (
    index >= 5 && index <= 7 ? { ...candle, close: [310, 330, 320][index - 5] } : candle
  ))
  const channel: RegressionChannelDrawing = made(tool, f, bar(5, 300), { b: bar(7, 280) })
  const sigma = Math.sqrt(50)
  const band = REGRESSION_DEVIATIONS * sigma

  it('fits the closes between a and b, either way round, by least squares', () => {
    const regression = computeRegression(fitted, channel.a.time, channel.b.time)!
    expect(regression.from).toBe(5)
    expect(regression.to).toBe(7)
    expect(regression.slope).toBeCloseTo(5)
    expect(regression.intercept).toBeCloseTo(315)
    expect(regression.sigma).toBeCloseTo(sigma)
    expect(computeRegression(fitted, channel.b.time, channel.a.time)).toEqual(regression)
    // Bars inside the range only: half a bar either side picks the same three.
    expect(computeRegression(fitted, channel.a.time - HOUR / 2, channel.b.time + HOUR / 2)).toEqual(regression)
    // A straight run has no spread.
    const straight = candles.map((candle, index) => ({ ...candle, close: 100 + 2 * index }))
    expect(computeRegression(straight, bar(0, 0).time, bar(9, 0).time)).toMatchObject({ slope: 2, intercept: 100, sigma: 0 })
  })

  it('has nothing to fit under two bars', () => {
    expect(computeRegression(fitted, channel.a.time, channel.a.time)).toBeNull()
    expect(computeRegression([], channel.a.time, channel.b.time)).toBeNull()
  })

  it('creates at the press and follows the pointer with b', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(drawing).toMatchObject({ kind: 'regression-channel', a: bar(5, 300), b: bar(5, 300) })
    tool.updateDraft(drawing, bar(7, 280), null)
    expect(drawing.b).toEqual(bar(7, 280))
  })

  it('has size from 4px across (only the times count)', () => {
    expect(tool.hasSize({ ...channel, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...channel, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
    expect(tool.hasSize({ ...channel, b: { ...channel.a, price: 100 } }, f)).toBe(false)
  })

  it('draws the band, its ±2σ edges, the fit and the slope', () => {
    const trace = renderTrace(tool, f, channel, { candles: fitted })
    expect(fills(trace)).toBe(2) // the band and the slope chip
    const [upper, lower, mid] = strokedSegments(trace)
    // The fit runs from 315 at bar 5 (x 110) to 325 at bar 7 (x 150).
    expect(mid).toEqual([110, 285, 150, 275])
    expect(upper[1]).toBeCloseTo(285 - band, 1)
    expect(upper[3]).toBeCloseTo(275 - band, 1)
    expect(lower[1]).toBeCloseTo(285 + band, 1)
    expect(lower[3]).toBeCloseTo(275 + band, 1)
    expect(printed(trace)).toEqual(['+5.00/bar'])
  })

  it('draws a faint dashed a→b while there is nothing to fit', () => {
    const trace = renderTrace(tool, f, { ...channel, b: { ...channel.a, price: 250 } }, { candles: fitted })
    expect(trace).toContainEqual(['setLineDash', [4, 4]])
    expect(strokedSegments(trace)).toEqual([[110, 300, 110, 350]])
  })

  it('puts handles a and b on the fit, or at the points without candles', () => {
    const handles = tool.handles(channel, f, { candles: fitted })
    expect(rolesOf(handles)).toEqual(['a', 'b'])
    expect(handleAt(handles, 'a')).toEqual({ x: 110, y: 285 })
    expect(handleAt(handles, 'b')).toEqual({ x: 150, y: 275 })
    expect(handleAt(tool.handles(channel, f), 'a')).toEqual({ x: 110, y: 300 })
    const dragged = structuredClone(channel)
    tool.dragHandle(dragged, channel, 'b', bar(9, 0), bar(7, 280))
    expect(dragged).toEqual({ ...channel, b: bar(9, 0) })
    tool.dragHandle(dragged, channel, 'a', bar(4, 0), bar(5, 300))
    expect(dragged).toEqual({ ...channel, a: bar(4, 0), b: bar(9, 0) })
  })

  it('moves both points', () => {
    const moved = structuredClone(channel)
    tool.move(moved, channel, 2 * HOUR, 0)
    expect(moved).toMatchObject({ a: bar(7, 300), b: bar(9, 280) })
  })

  it('is hit on its lines or inside the band, not 2× the radius outside it', () => {
    const data = { candles: fitted }
    expect(tool.hitTest(channel, f, 130, 280, data)).toBe(true)
    expect(tool.hitTest(channel, f, 130, 280 - band + 4, data)).toBe(true)
    expect(tool.hitTest(channel, f, 130, 280 - band - R2, data)).toBe(false)
    expect(tool.hitTest(channel, f, 150 + R2, 275, data)).toBe(false)
    expect(tool.hitTest(channel, f, 130, 280)).toBe(false)
  })

  it('stores a and b', () => {
    expectPersistence(tool, channel, ['a', 'b'])
  })

  it('is placed by a drag through the layer, and the layer hit-tests it on the candles', () => {
    const drawing = placeThroughLayer('regression-channel', drag([110, 300], [310, 250])) as RegressionChannelDrawing
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(15, 350) })
    const regression = computeRegression(candles, drawing.a.time, drawing.b.time)!
    const { layer } = newLayer()
    layer.setTool('regression-channel')
    for (const [action, x, y] of drag([110, 300], [310, 250])) {
      if (action === 'down') layer.pointerDown(x, y)
      else if (action === 'move') layer.pointerMove(x, y)
      else layer.pointerUp(x, y)
    }
    layer.setTool('arrow')
    layer.selectIds([])
    // On the fit at bar 10, far from where a and b were pressed.
    const y = 600 - (regression.intercept + regression.slope * 5)
    const idle = layer.hover(900, 50)
    expect(layer.hover(210, y)).not.toBe(idle)
    expect(layer.hover(210, y - 2 * regression.sigma - 40)).toBe(idle)
  })
})
