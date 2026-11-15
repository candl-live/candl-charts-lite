import { describe, expect, it } from 'vitest'
import type { PolylineDrawing } from '../types'
import { POLYLINE_CLOSE_RADIUS, polylineTool } from './polyline'
import {
  callNames,
  clone,
  created,
  expectFillPatch,
  expectPersistence,
  FILL_FIELDS,
  MISS,
  renderCalls,
  roles,
} from './shapes-test-support'
import { frame, pointAt } from './test-support'
import type { DraftContext } from './types'

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)
const context: DraftContext = { frame: surface, hasSize: (drawing) => polylineTool.hasSize(drawing as PolylineDrawing, surface) }

function polyline(points: Array<[number, number]>, closed = false): PolylineDrawing {
  const drawing = created(polylineTool, surface, at(...points[0]))
  drawing.points = points.map(([x, y]) => at(x, y))
  drawing.closed = closed
  return drawing
}

/** A press at (x, y) while drafting: the point follows there, then the press. */
function press(drawing: PolylineDrawing, x: number, y: number) {
  polylineTool.updateDraft(drawing, at(x, y), null)
  return polylineTool.draft?.press(drawing, null, context)
}

describe('polyline', () => {
  it('starts with a point and one following the pointer', () => {
    const drawing = created(polylineTool, surface, at(210, 400))
    expect(drawing).toMatchObject({ kind: 'polyline', points: [at(210, 400), at(210, 400)], closed: false, background: false })
    polylineTool.updateDraft(drawing, at(310, 300), null)
    expect(drawing.points).toEqual([at(210, 400), at(310, 300)])
  })

  it('places a vertex per press, and none for a press on the last one', () => {
    const drawing = created(polylineTool, surface, at(210, 400))
    expect(press(drawing, 212, 400)).toEqual({ stage: null, commit: false })
    expect(drawing.points).toHaveLength(2)
    expect(press(drawing, 310, 300)).toEqual({ stage: null, commit: false })
    expect(press(drawing, 410, 400)).toEqual({ stage: null, commit: false })
    expect(drawing.points).toEqual([at(210, 400), at(310, 300), at(410, 400), at(410, 400)])
    // The second press of a double-click lands on the vertex just placed.
    press(drawing, 410, 400)
    expect(drawing.points).toHaveLength(4)
  })

  it('places its first segment by a drag', () => {
    const drawing = created(polylineTool, surface, at(210, 400))
    polylineTool.updateDraft(drawing, at(310, 300), null)
    expect(polylineTool.draft?.release(drawing, null, true, context)).toBeNull()
    expect(drawing.points).toEqual([at(210, 400), at(310, 300), at(310, 300)])
  })

  it('closes and places on a press at its first point, from three vertices', () => {
    const drawing = created(polylineTool, surface, at(210, 400))
    press(drawing, 310, 300)
    // Two vertices: a press back on the first is just another vertex.
    expect(press(drawing, 210, 400)).toEqual({ stage: null, commit: false })
    const shape = created(polylineTool, surface, at(210, 400))
    press(shape, 310, 300)
    press(shape, 410, 400)
    expect(press(shape, 210 + POLYLINE_CLOSE_RADIUS + 2, 400)).toEqual({ stage: null, commit: false })
    expect(press(shape, 210 + POLYLINE_CLOSE_RADIUS - 2, 402)).toEqual({ stage: null, commit: true })
    expect(shape.closed).toBe(true)
    expect(shape.points).toEqual([at(210, 400), at(310, 300), at(410, 400), at(210 + POLYLINE_CLOSE_RADIUS + 2, 400)])
  })

  it('finishes where it is, dropping the point following the pointer', () => {
    const drawing = created(polylineTool, surface, at(210, 400))
    press(drawing, 310, 300)
    polylineTool.updateDraft(drawing, at(500, 100), null)
    expect(polylineTool.draft?.finish?.(drawing, null, context)).toBe(true)
    expect(drawing.points).toEqual([at(210, 400), at(310, 300)])
    expect(drawing.closed).toBe(false)
    // One point is nothing to keep.
    const dot = created(polylineTool, surface, at(210, 400))
    expect(polylineTool.draft?.finish?.(dot, null, context)).toBe(false)
  })

  it('gates the last segment at 4px', () => {
    const drawing = polyline([[210, 400], [310, 300], [313, 300]])
    expect(polylineTool.hasSize(drawing, surface)).toBe(false)
    drawing.points[2] = at(314, 300)
    expect(polylineTool.hasSize(drawing, surface)).toBe(true)
  })

  it('has a handle per vertex, each moving it', () => {
    const original = polyline([[210, 400], [310, 300], [410, 400]])
    expect(roles(polylineTool, surface, original)).toEqual(['point-0', 'point-1', 'point-2'])
    for (const index of [0, 1, 2]) {
      const drawing = clone(original)
      polylineTool.dragHandle(drawing, original, `point-${index}`, at(500, 100), at(500, 100))
      expect(drawing.points[index]).toEqual(at(500, 100))
      expect(drawing.points.filter((_point, other) => other !== index)).toEqual(original.points.filter((_point, other) => other !== index))
    }
    const drawing = clone(original)
    polylineTool.dragHandle(drawing, original, 'point-7', at(500, 100), at(500, 100))
    polylineTool.dragHandle(drawing, original, 'a', at(500, 100), at(500, 100))
    expect(drawing).toEqual(original)
  })

  it('moves every vertex', () => {
    const original = polyline([[210, 400], [310, 300], [410, 400]])
    const drawing = clone(original)
    polylineTool.move(drawing, original, 3_600_000, 20)
    expect(drawing.points).toEqual(original.points.map((point) => ({ time: point.time + 3_600_000, price: point.price + 20 })))
  })

  it('hits its segments, the closing one only when closed, and its inside while filled', () => {
    const drawing = polyline([[210, 400], [310, 300], [410, 400]])
    expect(polylineTool.hitTest(drawing, surface, 260, 352)).toBe(true)
    expect(polylineTool.hitTest(drawing, surface, 260, 350 + MISS)).toBe(false)
    expect(polylineTool.hitTest(drawing, surface, 310, 400)).toBe(false)
    expect(polylineTool.hitTest(drawing, surface, 310, 370)).toBe(false)
    drawing.closed = true
    expect(polylineTool.hitTest(drawing, surface, 310, 400)).toBe(true)
    drawing.background = true
    expect(polylineTool.hitTest(drawing, surface, 310, 370)).toBe(true)
  })

  it('stores, and patches its fill', () => {
    const drawing = polyline([[210, 400], [310, 300], [410, 400]], true)
    expectPersistence(polylineTool, drawing, ['points', 'closed', ...FILL_FIELDS])
    expect(polylineTool.isPersisted({ ...JSON.parse(JSON.stringify(drawing)), points: [at(210, 400)] })).toBe(false)
    expect(polylineTool.isPersisted({ ...JSON.parse(JSON.stringify(drawing)), points: [at(210, 400), { time: 'x', price: 1 }] })).toBe(false)
    expectFillPatch(polylineTool, drawing)
  })

  it('renders an open path, or a closed and filled one', () => {
    const drawing = polyline([[210, 400], [310, 300], [410, 400]])
    expect(callNames(renderCalls(polylineTool, surface, drawing))).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'stroke'])
    drawing.closed = true
    drawing.background = true
    expect(callNames(renderCalls(polylineTool, surface, drawing))).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'fill', 'stroke'])
  })
})
