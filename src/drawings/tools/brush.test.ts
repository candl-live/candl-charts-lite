import { describe, expect, it } from 'vitest'
import type { BrushDrawing } from '../types'
import { BRUSH_MAX_POINTS, brushTool } from './brush'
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

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)

function stroke(points: Array<[number, number]>): BrushDrawing {
  const drawing = created(brushTool, surface, at(...points[0]))
  drawing.points = points.map(([x, y]) => at(x, y))
  return drawing
}

describe('brush', () => {
  it('is drawn while held', () => {
    expect(brushTool.placement).toBe('stroke')
    expect(brushTool.draft).toBeUndefined()
  })

  it('starts as one point and appends each one it is passed, up to its cap', () => {
    const drawing = created(brushTool, surface, at(210, 400))
    expect(drawing).toMatchObject({ kind: 'brush', points: [at(210, 400)], background: false })
    brushTool.updateDraft(drawing, at(215, 398), null)
    brushTool.updateDraft(drawing, at(220, 396), null)
    expect(drawing.points).toEqual([at(210, 400), at(215, 398), at(220, 396)])
    for (let index = 0; index < BRUSH_MAX_POINTS + 10; index += 1) brushTool.updateDraft(drawing, at(230 + index, 300), null)
    expect(drawing.points).toHaveLength(BRUSH_MAX_POINTS)
    // Past the cap the end still follows.
    expect(drawing.points[BRUSH_MAX_POINTS - 1]).toEqual(at(230 + BRUSH_MAX_POINTS + 9, 300))
  })

  it('has size once its path is 4px long', () => {
    expect(brushTool.hasSize(stroke([[210, 400]]), surface)).toBe(false)
    expect(brushTool.hasSize(stroke([[210, 400], [212, 400], [213, 400]]), surface)).toBe(false)
    expect(brushTool.hasSize(stroke([[210, 400], [212, 400], [214, 400]]), surface)).toBe(true)
  })

  it('has a handle at each end, each moving it', () => {
    const original = stroke([[210, 400], [260, 350], [310, 400]])
    expect(roles(brushTool, surface, original)).toEqual(['point-0', 'point-2'])
    const first = clone(original)
    brushTool.dragHandle(first, original, 'point-0', at(200, 500), at(210, 400))
    expect(first.points).toEqual([at(200, 500), at(260, 350), at(310, 400)])
    const last = clone(original)
    brushTool.dragHandle(last, original, 'point-2', at(330, 380), at(310, 400))
    expect(last.points).toEqual([at(210, 400), at(260, 350), at(330, 380)])
  })

  it('moves every point', () => {
    const original = stroke([[210, 400], [260, 350], [310, 400]])
    const drawing = clone(original)
    brushTool.move(drawing, original, -3_600_000, 5)
    expect(drawing.points).toEqual(original.points.map((point) => ({ time: point.time - 3_600_000, price: point.price + 5 })))
  })

  it('hits its stroke, and the area it encloses while filled', () => {
    const drawing = stroke([[210, 400], [260, 350], [310, 400]])
    expect(brushTool.hitTest(drawing, surface, 235, 377)).toBe(true)
    expect(brushTool.hitTest(drawing, surface, 235, 375 - MISS)).toBe(false)
    expect(brushTool.hitTest(drawing, surface, 260, 390)).toBe(false)
    drawing.background = true
    expect(brushTool.hitTest(drawing, surface, 260, 390)).toBe(true)
  })

  it('stores, and patches its fill', () => {
    const drawing = stroke([[210, 400], [260, 350], [310, 400]])
    expectPersistence(brushTool, drawing, ['points', ...FILL_FIELDS])
    expect(brushTool.isPersisted({ ...JSON.parse(JSON.stringify(drawing)), points: [at(210, 400)] })).toBe(false)
    expectFillPatch(brushTool, drawing)
  })

  it('renders a round-capped path, filled once its background is on', () => {
    const drawing = stroke([[210, 400], [260, 350], [310, 400]])
    expect(callNames(renderCalls(brushTool, surface, drawing))).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'stroke'])
    drawing.background = true
    expect(callNames(renderCalls(brushTool, surface, drawing))).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'fill', 'stroke'])
  })
})
