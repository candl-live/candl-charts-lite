import { describe, expect, it } from 'vitest'
import type { ArcDrawing, CurveDrawing, Drawing, DrawingPoint, RotatedRectangleDrawing, TriangleDrawing } from '../types'
import { arcGeometry, arcTool } from './arc'
import { curveGeometry, curveTool } from './curve'
import { rotatedRectangleGeometry, rotatedRectangleTool } from './rotated-rectangle'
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
  xy,
} from './shapes-test-support'
import { frame, pointAt } from './test-support'
import { triangleTool } from './triangle'
import type { DraftContext, DrawingToolModule } from './types'

// Triangle, rotated rectangle, arc and curve: a→b by a drag or two presses,
// then a press for the third point.

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)

type ThreePoint = TriangleDrawing | RotatedRectangleDrawing | ArcDrawing | CurveDrawing

function place<D extends ThreePoint>(tool: DrawingToolModule<D>, a: [number, number], b: [number, number], c: [number, number]): D {
  const drawing = created(tool, surface, at(...a))
  drawing.b = at(...b)
  drawing.c = at(...c)
  return drawing
}

function context<D extends Drawing>(tool: DrawingToolModule<D>): DraftContext {
  return { frame: surface, hasSize: (drawing) => tool.hasSize(drawing as D, surface) }
}

const round = (value: number) => Math.round(value * 1e6) / 1e6

/** The draft: a→b in stage 'second', c in 'third'; press and release move it on. */
function describeDraft<D extends ThreePoint>(tool: DrawingToolModule<D>, cDuringSecond: (a: DrawingPoint, b: DrawingPoint) => DrawingPoint) {
  it('starts at one point and follows the pointer with b, then c', () => {
    const drawing = created(tool, surface, at(210, 400))
    expect(drawing).toMatchObject({ kind: tool.kind, a: at(210, 400), b: at(210, 400), c: at(210, 400) })
    expect(tool.draft?.initialStage).toBe('second')
    tool.updateDraft(drawing, at(410, 400), 'second')
    expect(drawing.b).toEqual(at(410, 400))
    expect(drawing.c).toEqual(cDuringSecond(at(210, 400), at(410, 400)))
    tool.updateDraft(drawing, at(310, 250), 'third')
    expect(drawing.b).toEqual(at(410, 400))
    expect(drawing.c).toEqual(at(310, 250))
    expect(drawing.a).toEqual(at(210, 400))
  })

  it('moves on to c by a press or a drag, and places on the next press', () => {
    const draft = tool.draft
    if (!draft) throw new Error('no draft')
    const drawing = created(tool, surface, at(210, 400))
    drawing.b = at(212, 400)
    expect(draft.press(drawing, 'second', context(tool))).toEqual({ stage: 'second', commit: false })
    expect(draft.release(drawing, 'second', true, context(tool))).toBe('second')
    drawing.b = at(410, 400)
    expect(draft.release(drawing, 'second', false, context(tool))).toBe('second')
    expect(draft.release(drawing, 'second', true, context(tool))).toBe('third')
    expect(draft.press(drawing, 'second', context(tool))).toEqual({ stage: 'third', commit: false })
    expect(draft.release(drawing, 'third', true, context(tool))).toBe('third')
    expect(draft.press(drawing, 'third', context(tool))).toEqual({ stage: 'third', commit: true })
  })

  it('has size once a→b is 4px', () => {
    const drawing = created(tool, surface, at(210, 400))
    drawing.b = at(213, 400)
    expect(tool.hasSize(drawing, surface)).toBe(false)
    drawing.b = at(214, 400)
    expect(tool.hasSize(drawing, surface)).toBe(true)
  })

  it('moves all three points', () => {
    const original = place(tool, [210, 400], [410, 400], [310, 250])
    const drawing = clone(original)
    tool.move(drawing, original, 7_200_000, -15)
    for (const key of ['a', 'b', 'c'] as const) {
      expect(drawing[key]).toEqual({ time: original[key].time + 7_200_000, price: original[key].price - 15 })
    }
  })

  it('stores, and patches its fill', () => {
    const drawing = place(tool, [210, 400], [410, 400], [310, 250])
    expectPersistence(tool, drawing, ['a', 'b', 'c', ...FILL_FIELDS])
    expectFillPatch(tool, drawing)
  })
}

/** Handles a, b, c: each moves its point. */
function describePointHandles<D extends TriangleDrawing | ArcDrawing | CurveDrawing>(tool: DrawingToolModule<D>) {
  it('has a handle on each point, each moving it', () => {
    const original = place(tool, [210, 400], [410, 400], [310, 250])
    expect(roles(tool, surface, original)).toEqual(['a', 'b', 'c'])
    expect(tool.handles(original, surface).map(({ x, y }) => ({ x: round(x), y: round(y) }))).toEqual([
      { x: 210, y: 400 }, { x: 410, y: 400 }, { x: 310, y: 250 },
    ])
    for (const role of ['a', 'b', 'c'] as const) {
      const drawing = clone(original)
      tool.dragHandle(drawing, original, role, at(500, 100), at(500, 100))
      expect(drawing[role]).toEqual(at(500, 100))
      for (const other of (['a', 'b', 'c'] as const).filter((key) => key !== role)) expect(drawing[other]).toEqual(original[other])
    }
  })
}

describe('triangle', () => {
  describeDraft(triangleTool, (_a, b) => b)
  describePointHandles(triangleTool)

  it('hits its sides, and its inside while filled', () => {
    const drawing = place(triangleTool, [210, 400], [410, 400], [310, 250])
    expect(triangleTool.hitTest(drawing, surface, 310, 403)).toBe(true)
    expect(triangleTool.hitTest(drawing, surface, 310, 400 + MISS)).toBe(false)
    expect(triangleTool.hitTest(drawing, surface, 310, 350)).toBe(true)
    drawing.background = false
    expect(triangleTool.hitTest(drawing, surface, 310, 350)).toBe(false)
  })

  it('renders a closed, filled path through its points', () => {
    const calls = renderCalls(triangleTool, surface, place(triangleTool, [210, 400], [410, 400], [310, 250]))
    expect(callNames(calls)).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'fill', 'stroke'])
    expect(calls[3].map((value) => (typeof value === 'number' ? round(value) : value))).toEqual(['lineTo', 310, 250])
  })
})

describe('rotated rectangle', () => {
  describeDraft(rotatedRectangleTool, (_a, b) => b)
  // a→b along y = 300 from x 310 to 410; c 50px above it.
  const placed = () => place(rotatedRectangleTool, [310, 300], [410, 300], [360, 250])
  const corners = (drawing: RotatedRectangleDrawing) => rotatedRectangleGeometry(drawing, surface).corners.map(({ x, y }) => ({ x: round(x), y: round(y) }))

  it('puts its far side through c, square to a→b', () => {
    expect(corners(placed())).toEqual([{ x: 310, y: 300 }, { x: 410, y: 300 }, { x: 410, y: 250 }, { x: 310, y: 250 }])
    // Tilted: a→b at 45°, c 50√2 off it.
    const tilted = place(rotatedRectangleTool, [300, 400], [400, 300], [400, 400])
    expect(corners(tilted)).toEqual([{ x: 300, y: 400 }, { x: 400, y: 300 }, { x: 450, y: 350 }, { x: 350, y: 450 }])
  })

  it('has ends, width and turn handles', () => {
    const drawing = placed()
    expect(roles(rotatedRectangleTool, surface, drawing)).toEqual(['a', 'b', 'c', 'rotate'])
    expect(rotatedRectangleTool.handles(drawing, surface).map(({ x, y }) => ({ x: round(x), y: round(y) }))).toEqual([
      { x: 310, y: 300 }, { x: 410, y: 300 }, { x: 360, y: 250 }, { x: 410, y: 275 },
    ])
  })

  it('moves an end keeping the width, and sets the width from c', () => {
    const original = placed()
    const moved = clone(original)
    rotatedRectangleTool.dragHandle(moved, original, 'b', at(310, 200), at(410, 300), surface)
    // a→b is now vertical, upward; the far side stays 50px off it.
    expect(corners(moved)).toEqual([{ x: 310, y: 300 }, { x: 310, y: 200 }, { x: 260, y: 200 }, { x: 260, y: 300 }])
    const movedA = clone(original)
    rotatedRectangleTool.dragHandle(movedA, original, 'a', at(210, 300), at(310, 300), surface)
    expect(corners(movedA)).toEqual([{ x: 210, y: 300 }, { x: 410, y: 300 }, { x: 410, y: 250 }, { x: 210, y: 250 }])
    const wider = clone(original)
    rotatedRectangleTool.dragHandle(wider, original, 'c', at(360, 220), at(360, 250), surface)
    expect(corners(wider)).toEqual([{ x: 310, y: 300 }, { x: 410, y: 300 }, { x: 410, y: 220 }, { x: 310, y: 220 }])
  })

  it('turns about its centre with the rotate handle', () => {
    const original = placed()
    const turned = clone(original)
    // Centre (360, 275); the handle at (410, 275) dragged straight up from it: −90°.
    rotatedRectangleTool.dragHandle(turned, original, 'rotate', at(360, 175), at(410, 275), surface)
    // a (310, 300) is (−50, 25) from it; turned −90°: (25, 50) → (385, 325).
    expect(corners(turned)).toEqual([{ x: 385, y: 325 }, { x: 385, y: 225 }, { x: 335, y: 225 }, { x: 335, y: 325 }])
    // And the turn handle now sits straight above the centre, under the pointer's line.
    const handle = rotatedRectangleTool.handles(turned, surface).find((entry) => entry.role === 'rotate')
    expect(handle && { x: round(handle.x), y: round(handle.y) }).toEqual({ x: 360, y: 225 })
    // Same size: 100 × 50.
    const [a, b, c] = corners(turned)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(100, 6)
    expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeCloseTo(50, 6)
  })

  it('hits its sides, and its inside while filled', () => {
    const drawing = placed()
    expect(rotatedRectangleTool.hitTest(drawing, surface, 360, 302)).toBe(true)
    expect(rotatedRectangleTool.hitTest(drawing, surface, 360, 300 + MISS)).toBe(false)
    expect(rotatedRectangleTool.hitTest(drawing, surface, 360, 275)).toBe(true)
    drawing.background = false
    expect(rotatedRectangleTool.hitTest(drawing, surface, 360, 275)).toBe(false)
  })

  it('renders its four corners, closed and filled', () => {
    const calls = renderCalls(rotatedRectangleTool, surface, placed())
    expect(callNames(calls)).toEqual(['beginPath', 'moveTo', 'lineTo', 'lineTo', 'lineTo', 'closePath', 'fill', 'stroke'])
  })
})

describe('arc', () => {
  describeDraft(arcTool, (a, b) => ({ time: (a.time + b.time) / 2, price: (a.price + b.price) / 2 }))
  describePointHandles(arcTool)
  // From (300, 300) to (500, 300) over the top through (400, 200).
  const placed = () => place(arcTool, [300, 300], [500, 300], [400, 200])

  it('runs through its three points: the circle about (400, 300) of radius 100', () => {
    const arc = arcGeometry(placed(), surface)
    expect(arc && { x: round(arc.x), y: round(arc.y), radius: round(arc.radius) }).toEqual({ x: 400, y: 300, radius: 100 })
    expect(arc?.from).toBeCloseTo(Math.PI, 9)
    expect(arc?.to).toBeCloseTo(0, 9)
    // Canvas angles turn clockwise on screen: π → 3π/2 (the top) → 2π.
    expect(arc?.anticlockwise).toBe(false)
    // Under instead: the other way round.
    expect(arcGeometry(place(arcTool, [300, 300], [500, 300], [400, 400]), surface)?.anticlockwise).toBe(true)
    // In a line: no arc.
    expect(arcGeometry(place(arcTool, [300, 300], [500, 300], [400, 300]), surface)).toBeNull()
  })

  it('hits the arc only, and the segment under its chord while filled', () => {
    const drawing = placed()
    expect(arcTool.hitTest(drawing, surface, 400, 203)).toBe(true)
    expect(arcTool.hitTest(drawing, surface, 471, 229)).toBe(true)
    expect(arcTool.hitTest(drawing, surface, 400, 200 - MISS)).toBe(false)
    // The lower half of the circle isn't drawn.
    expect(arcTool.hitTest(drawing, surface, 400, 400)).toBe(false)
    expect(arcTool.hitTest(drawing, surface, 400, 260)).toBe(false)
    drawing.background = true
    expect(arcTool.hitTest(drawing, surface, 400, 260)).toBe(true)
  })

  it('starts unfilled, and renders the arc (with the chord fill once on)', () => {
    const drawing = placed()
    expect(drawing.background).toBe(false)
    const calls = renderCalls(arcTool, surface, drawing)
    expect(callNames(calls)).toEqual(['beginPath', 'arc', 'closePath', 'beginPath', 'arc', 'stroke'])
    const arc = calls.find((entry) => entry[0] === 'arc') as unknown[]
    expect(arc.map((value) => (typeof value === 'number' ? round(value) : value))).toEqual(['arc', 400, 300, 100, round(Math.PI), 0, false])
    drawing.background = true
    expect(callNames(renderCalls(arcTool, surface, drawing))).toEqual(['beginPath', 'arc', 'closePath', 'fill', 'beginPath', 'arc', 'stroke'])
    // In a line: a straight segment.
    expect(callNames(renderCalls(arcTool, surface, place(arcTool, [300, 300], [500, 300], [400, 300])))).toEqual(['beginPath', 'moveTo', 'lineTo', 'stroke'])
  })
})

describe('curve', () => {
  describeDraft(curveTool, (a, b) => ({ time: (a.time + b.time) / 2, price: (a.price + b.price) / 2 }))
  describePointHandles(curveTool)
  const placed = () => place(curveTool, [300, 400], [500, 400], [400, 300])

  it('puts its middle on c: control point 2c − (a + b)/2', () => {
    const { control } = curveGeometry(placed(), surface)
    expect({ x: round(control.x), y: round(control.y) }).toEqual({ x: 400, y: 200 })
    const skewed = curveGeometry(place(curveTool, [300, 400], [500, 300], [350, 250]), surface).control
    expect({ x: round(skewed.x), y: round(skewed.y) }).toEqual({ x: 300, y: 150 })
  })

  it('hits the curve, not its chord, and the area under it while filled', () => {
    const drawing = placed()
    expect(curveTool.hitTest(drawing, surface, 400, 302)).toBe(true)
    expect(curveTool.hitTest(drawing, surface, 400, 300 - MISS)).toBe(false)
    expect(curveTool.hitTest(drawing, surface, 400, 400)).toBe(false)
    expect(curveTool.hitTest(drawing, surface, 400, 350)).toBe(false)
    drawing.background = true
    expect(curveTool.hitTest(drawing, surface, 400, 350)).toBe(true)
  })

  it('renders a quadratic through its control point', () => {
    const drawing = placed()
    const calls = renderCalls(curveTool, surface, drawing)
    expect(callNames(calls)).toEqual(['beginPath', 'moveTo', 'quadraticCurveTo', 'stroke'])
    const curve = calls[2].map((value) => (typeof value === 'number' ? round(value) : value))
    expect(curve).toEqual(['quadraticCurveTo', 400, 200, 500, 400])
    drawing.background = true
    expect(callNames(renderCalls(curveTool, surface, drawing))).toContain('fill')
  })

  it('keeps its handle on the curve', () => {
    expect(xy(surface, placed().c)).toEqual({ x: 400, y: 300 })
  })
})
