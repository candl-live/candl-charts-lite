import { describe, expect, it } from 'vitest'
import type { GannBoxDrawing, GannFanDrawing } from '../types'
import { GANN_BOX_RATIOS, gannBoxGeometry, gannBoxTool } from './gann-box'
import { gannFanLevelRays, gannFanTool } from './gann-fan'
import { screenAngle } from './line-shared'
import {
  bar,
  drag,
  expectPersistence,
  fills,
  handleAt,
  made,
  placeThroughLayer,
  printed,
  renderTrace,
  rolesOf,
  strokedSegments,
} from './line-tools-test-kit'
import { LINE_HIT_RADIUS } from './shared'
import { frame, HOUR, pointAt } from './test-support'
import type { DrawingToolModule } from './types'

// The Gann tools. Bar i sits at x = 20i + 10 and price p at y = 600 - p.

const f = frame()
const R2 = LINE_HIT_RADIUS * 2

const TWO_POINT = [gannFanTool, gannBoxTool] as Array<DrawingToolModule<GannFanDrawing | GannBoxDrawing>>

describe.each(TWO_POINT)('$label: two-point basics', (tool) => {
  const drawing = made(tool, f, bar(5, 300), { b: bar(10, 400) })

  it('creates at the press and follows the pointer with b', () => {
    const draft = made(tool, f, bar(5, 300))
    expect(draft).toMatchObject({ kind: tool.kind, a: bar(5, 300), b: bar(5, 300) })
    tool.updateDraft(draft, bar(10, 400), null)
    expect(draft).toMatchObject({ a: bar(5, 300), b: bar(10, 400) })
  })

  it('has size from 4px', () => {
    expect(tool.hasSize({ ...drawing, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
  })

  it('has handles a and b, each dragging its point; move shifts both', () => {
    const handles = tool.handles(drawing, f)
    expect(rolesOf(handles)).toEqual(['a', 'b'])
    expect(handleAt(handles, 'a')).toEqual({ x: 110, y: 300 })
    expect(handleAt(handles, 'b')).toEqual({ x: 210, y: 200 })
    for (const role of ['a', 'b'] as const) {
      const dragged = structuredClone(drawing)
      tool.dragHandle(dragged, drawing, role, bar(20, 100), bar(0, 0))
      expect(dragged).toEqual({ ...drawing, [role]: bar(20, 100) })
    }
    const moved = structuredClone(drawing)
    tool.move(moved, drawing, HOUR, 5)
    expect(moved).toMatchObject({ a: bar(6, 305), b: bar(11, 405) })
  })

  it('stores a and b', () => {
    expectPersistence(tool, drawing, ['a', 'b'])
  })

  it('is placed by a drag through the layer', () => {
    expect(placeThroughLayer(tool.kind, drag([110, 300], [210, 200]))).toMatchObject({ a: bar(5, 300), b: bar(10, 400) })
  })
})

describe('Gann Fan', () => {
  // a = (110, 300) and b = (210, 200): the 1×1 runs at 45°.
  const fan: GannFanDrawing = made(gannFanTool, f, bar(5, 300), { b: bar(10, 400) })
  const A = { x: 110, y: 300 }

  it('scales each angle’s rise from the 1×1: n×1 is n times steeper, 1×n n times shallower', () => {
    // An untouched fan's angles: its table's defaults, flattest first.
    const rays = gannFanLevelRays(fan, A, { x: 210, y: 200 })
    expect(rays.map((ray) => ray.level.label)).toEqual(['1×8', '1×4', '1×2', '1×1', '2×1', '4×1', '8×1'])
    expect(rays.map((ray) => [ray.dx, ray.dy])).toEqual([[100, -12.5], [100, -25], [100, -50], [100, -100], [100, -200], [100, -400], [100, -800]])
    const degrees = rays.map((ray) => Math.round(screenAngle(A, { x: A.x + ray.dx, y: A.y + ray.dy }) * 100) / 100)
    // atan ⅛, ¼, ½, 1, 2, 4, 8.
    expect(degrees).toEqual([7.13, 14.04, 26.57, 45, 63.43, 75.96, 82.87])
  })

  it('draws every angle from a to the plot edge, the 1×1 in its own colour, each labelled', () => {
    const trace = renderTrace(gannFanTool, f, fan)
    const segments = strokedSegments(trace)
    expect(segments).toHaveLength(7)
    for (const [x1, y1] of segments) expect([x1, y1]).toEqual([110, 300])
    // Each runs on to where it leaves the plot (the steepest two are off the
    // top before their unit run ends, so they stop there), on its own slope.
    expect(segments.map(([, , x2, y2]) => [x2, y2])).toEqual([
      [1000, 188.75], [1000, 77.5], [710, 0], [410, 0], [260, 0], [210, -100], [210, -500],
    ])
    expect(trace).toContainEqual(['=', 'strokeStyle', fan.lineColor])
    expect(printed(trace)).toEqual(['1×8', '1×4', '1×2', '1×1', '2×1', '4×1', '8×1'])
  })

  it('is hit on any angle, not behind a nor 2× the radius between two', () => {
    expect(gannFanTool.hitTest(fan, f, 210, 200)).toBe(true) // 1×1
    expect(gannFanTool.hitTest(fan, f, 510, 250)).toBe(true) // 1×8: 400 across, 50 up
    expect(gannFanTool.hitTest(fan, f, 60, 350)).toBe(false)
    // Between the 1×4 (y 200 at x 510) and 1×8 (y 250): 25px from each.
    expect(gannFanTool.hitTest(fan, f, 510, 225)).toBe(false)
    expect(R2).toBeLessThan(25 * Math.cos(Math.atan(0.25)))
  })
})

describe('Gann Box', () => {
  // a = (110, 300), b = (510, 100): 400 wide, 200 high.
  const box: GannBoxDrawing = made(gannBoxTool, f, bar(5, 300), { b: bar(25, 500) })

  it('divides the box at the Gann ratios on both axes', () => {
    expect(GANN_BOX_RATIOS).toEqual([0.25, 0.382, 0.5, 0.618, 0.75])
    const geometry = gannBoxGeometry(box, f)
    expect(geometry).toMatchObject({ left: 110, right: 510, top: 100, bottom: 300 })
    expect(geometry.xs.map((x) => Math.round(x * 100) / 100)).toEqual([210, 262.8, 310, 357.2, 410])
    expect(geometry.ys.map((y) => Math.round(y * 100) / 100)).toEqual([150, 176.4, 200, 223.6, 250])
    // Either corner order gives the same box.
    expect(gannBoxGeometry({ ...box, a: box.b, b: box.a }, f)).toEqual(geometry)
  })

  it('draws its level tables as the dialog shows them: price bands, every level, both diagonals', () => {
    const trace = renderTrace(gannBoxTool, f, box)
    // Six bands between the seven price levels (time bands start off).
    expect(fills(trace)).toBe(6)
    const round = (values: number[]) => values.map((value) => Math.round(value * 100) / 100)
    const segments = strokedSegments(trace).map(round)
    expect(segments).toHaveLength(16)
    // The price levels, the box's edges included, from a (y 300) up to b (y 100)…
    expect(segments.slice(0, 7)).toEqual([100, 150, 176.4, 200, 223.6, 250, 300].map((y) => [110, y, 510, y]))
    // …the time levels, from a (x 110) across to b (x 510)…
    expect(segments.slice(7, 14)).toEqual([110, 210, 262.8, 310, 357.2, 410, 510].map((x) => [x, 100, x, 300]))
    // …and both diagonals.
    expect(segments.slice(14)).toEqual([[110, 100, 510, 300], [110, 300, 510, 100]])
    // Unset, it draws what its rows read: writing those values changes nothing.
    expect(renderTrace(gannBoxTool, f, { ...box, angles: true, priceBackground: true, timeBackground: false })).toEqual(trace)
  })

  it('is hit inside or just off its outline, not 2× the radius outside', () => {
    expect(gannBoxTool.hitTest(box, f, 300, 200)).toBe(true)
    expect(gannBoxTool.hitTest(box, f, 104, 200)).toBe(true)
    expect(gannBoxTool.hitTest(box, f, 110 - R2, 200)).toBe(false)
    expect(gannBoxTool.hitTest(box, f, 300, 300 + R2)).toBe(false)
  })
})
