import { describe, expect, it } from 'vitest'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import type { CircleDrawing, EllipseDrawing, RectangleDrawing } from '../types'
import { circleGeometry, circleTool } from './circle'
import { ellipseTool } from './ellipse'
import { rectangleTool } from './rectangle'
import { boxEdges } from './shapes-shared'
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

// Rectangle, ellipse and circle: two points each, a box or a centre and edge.

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)

function box<D extends RectangleDrawing | EllipseDrawing>(drawing: D, ax: number, ay: number, bx: number, by: number): D {
  drawing.a = at(ax, ay)
  drawing.b = at(bx, by)
  return drawing
}

describe('rectangle', () => {
  const placed = () => box(created(rectangleTool, surface, at(210, 400)), 210, 400, 410, 200)

  it('starts as a filled point and follows the pointer with b', () => {
    const drawing = created(rectangleTool, surface, at(210, 400))
    expect(drawing).toMatchObject({ kind: 'rectangle', a: at(210, 400), b: at(210, 400), ...DEFAULT_DRAWING_FILL, background: true })
    rectangleTool.updateDraft(drawing, at(410, 200), null)
    expect(drawing.b).toEqual(at(410, 200))
    expect(drawing.a).toEqual(at(210, 400))
  })

  it('has size from 4px', () => {
    const drawing = created(rectangleTool, surface, at(210, 400))
    drawing.b = at(213, 400)
    expect(rectangleTool.hasSize(drawing, surface)).toBe(false)
    drawing.b = at(214, 400)
    expect(rectangleTool.hasSize(drawing, surface)).toBe(true)
  })

  it('has a handle on each corner and side', () => {
    const drawing = placed()
    expect(roles(rectangleTool, surface, drawing)).toEqual(['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left'])
    const handles = rectangleTool.handles(drawing, surface)
    expect(handles[0]).toMatchObject({ x: 210, y: 200 })
    expect(handles[3]).toMatchObject({ x: 410, y: 300 })
    expect(handles[4]).toMatchObject({ x: 410, y: 400 })
  })

  it('drags each side and corner, leaving the others', () => {
    const original = placed()
    const edges = boxEdges(original.a, original.b)
    // Inside the box's span, so no side crosses its opposite.
    const to = at(300, 250)
    const expected: Record<string, Partial<ReturnType<typeof boxEdges>>> = {
      'top-left': { left: to.time, top: to.price },
      top: { top: to.price },
      'top-right': { right: to.time, top: to.price },
      right: { right: to.time },
      'bottom-right': { right: to.time, bottom: to.price },
      bottom: { bottom: to.price },
      'bottom-left': { left: to.time, bottom: to.price },
      left: { left: to.time },
    }
    for (const [role, change] of Object.entries(expected)) {
      const drawing = clone(original)
      rectangleTool.dragHandle(drawing, original, role as never, to, to)
      expect(boxEdges(drawing.a, drawing.b), role).toEqual({ ...edges, ...change })
    }
  })

  it('moves both corners', () => {
    const original = placed()
    const drawing = clone(original)
    rectangleTool.move(drawing, original, 7_200_000, 25)
    expect(drawing.a).toEqual({ time: original.a.time + 7_200_000, price: original.a.price + 25 })
    expect(drawing.b).toEqual({ time: original.b.time + 7_200_000, price: original.b.price + 25 })
  })

  it('hits its outline, and its inside while filled', () => {
    const drawing = placed()
    expect(rectangleTool.hitTest(drawing, surface, 310, 202)).toBe(true)
    expect(rectangleTool.hitTest(drawing, surface, 310, 200 - MISS)).toBe(false)
    expect(rectangleTool.hitTest(drawing, surface, 410 + MISS, 300)).toBe(false)
    expect(rectangleTool.hitTest(drawing, surface, 310, 300)).toBe(true)
    drawing.background = false
    expect(rectangleTool.hitTest(drawing, surface, 310, 300)).toBe(false)
    expect(rectangleTool.hitTest(drawing, surface, 409, 300)).toBe(true)
  })

  it('stores, and patches its fill', () => {
    expectPersistence(rectangleTool, placed(), ['a', 'b', ...FILL_FIELDS])
    expectFillPatch(rectangleTool, placed())
  })

  it('renders a filled rect, unfilled with the background off', () => {
    const drawing = placed()
    const calls = renderCalls(rectangleTool, surface, drawing)
    expect(calls).toContainEqual(['rect', 210, 200, 200, 200])
    expect(callNames(calls)).toEqual(['beginPath', 'rect', 'fill', 'stroke'])
    drawing.background = false
    expect(callNames(renderCalls(rectangleTool, surface, drawing))).toEqual(['beginPath', 'rect', 'stroke'])
  })
})

describe('ellipse', () => {
  const placed = () => box(created(ellipseTool, surface, at(210, 400)), 210, 400, 410, 300)

  it('starts filled and follows the pointer with b', () => {
    const drawing = created(ellipseTool, surface, at(210, 400))
    expect(drawing).toMatchObject({ kind: 'ellipse', a: at(210, 400), b: at(210, 400), background: true })
    ellipseTool.updateDraft(drawing, at(410, 300), null)
    expect(drawing.b).toEqual(at(410, 300))
  })

  it('has size from 4px', () => {
    const drawing = created(ellipseTool, surface, at(210, 400))
    drawing.b = at(212, 397.01)
    expect(ellipseTool.hasSize(drawing, surface)).toBe(false)
    drawing.b = at(213, 396)
    expect(ellipseTool.hasSize(drawing, surface)).toBe(true)
  })

  it('has a handle at each end of its axes, each moving its side', () => {
    const original = placed()
    expect(roles(ellipseTool, surface, original)).toEqual(['top', 'right', 'bottom', 'left'])
    expect(ellipseTool.handles(original, surface).map(({ x, y }) => ({ x, y }))).toEqual([
      { x: 310, y: 300 }, { x: 410, y: 350 }, { x: 310, y: 400 }, { x: 210, y: 350 },
    ])
    for (const role of ['top', 'right', 'bottom', 'left'] as const) {
      const drawing = clone(original)
      const to = at(300, 330)
      ellipseTool.dragHandle(drawing, original, role, to, to)
      const edges = boxEdges(drawing.a, drawing.b)
      if (role === 'top') expect(edges.top).toBe(to.price)
      if (role === 'right') expect(edges.right).toBe(to.time)
      if (role === 'bottom') expect(edges.bottom).toBe(to.price)
      if (role === 'left') expect(edges.left).toBe(to.time)
    }
  })

  it('moves both corners', () => {
    const original = placed()
    const drawing = clone(original)
    ellipseTool.move(drawing, original, -3_600_000, -10)
    expect(drawing.a).toEqual({ time: original.a.time - 3_600_000, price: original.a.price - 10 })
    expect(drawing.b).toEqual({ time: original.b.time - 3_600_000, price: original.b.price - 10 })
  })

  it('hits its outline, and its inside while filled', () => {
    const drawing = placed()
    // Centre (310, 350), radii 100 × 50.
    expect(ellipseTool.hitTest(drawing, surface, 410, 350)).toBe(true)
    expect(ellipseTool.hitTest(drawing, surface, 310, 302)).toBe(true)
    expect(ellipseTool.hitTest(drawing, surface, 410 + MISS, 350)).toBe(false)
    expect(ellipseTool.hitTest(drawing, surface, 310, 300 - MISS)).toBe(false)
    expect(ellipseTool.hitTest(drawing, surface, 310, 350)).toBe(true)
    drawing.background = false
    expect(ellipseTool.hitTest(drawing, surface, 310, 350)).toBe(false)
  })

  it('stores, and patches its fill', () => {
    expectPersistence(ellipseTool, placed(), ['a', 'b', ...FILL_FIELDS])
    expectFillPatch(ellipseTool, placed())
  })

  it('renders an ellipse in its box', () => {
    const calls = renderCalls(ellipseTool, surface, placed())
    expect(calls).toContainEqual(['ellipse', 310, 350, 100, 50, 0, 0, Math.PI * 2])
    expect(callNames(calls)).toEqual(['beginPath', 'ellipse', 'fill', 'stroke'])
  })
})

describe('circle', () => {
  const placed = (): CircleDrawing => {
    const drawing = created(circleTool, surface, at(410, 300))
    drawing.b = at(440, 340)
    return drawing
  }

  it('starts at its centre and follows the pointer with its edge', () => {
    const drawing = created(circleTool, surface, at(410, 300))
    expect(drawing).toMatchObject({ kind: 'circle', a: at(410, 300), b: at(410, 300), background: true })
    circleTool.updateDraft(drawing, at(440, 340), null)
    expect(drawing.b).toEqual(at(440, 340))
  })

  it('has size from a 4px radius', () => {
    const drawing = created(circleTool, surface, at(410, 300))
    drawing.b = at(413, 300)
    expect(circleTool.hasSize(drawing, surface)).toBe(false)
    drawing.b = at(414, 300)
    expect(circleTool.hasSize(drawing, surface)).toBe(true)
  })

  it('measures its radius on screen (a 30-40-50 triangle)', () => {
    const geometry = circleGeometry(placed(), surface)
    expect(geometry.x).toBeCloseTo(410, 6)
    expect(geometry.y).toBeCloseTo(300, 6)
    expect(geometry.radius).toBeCloseTo(50, 6)
  })

  it('has centre and edge handles: the centre carries it, the edge sizes it', () => {
    const original = placed()
    expect(roles(circleTool, surface, original)).toEqual(['a', 'b'])
    const moved = clone(original)
    circleTool.dragHandle(moved, original, 'a', at(510, 200), at(410, 300))
    expect(xy(surface, moved.a)).toEqual({ x: 510, y: 200 })
    expect(xy(surface, moved.b)).toEqual({ x: 540, y: 240 })
    const sized = clone(original)
    circleTool.dragHandle(sized, original, 'b', at(470, 300), at(440, 340))
    expect(sized.a).toEqual(original.a)
    expect(circleGeometry(sized, surface).radius).toBeCloseTo(60, 6)
  })

  it('moves both points', () => {
    const original = placed()
    const drawing = clone(original)
    circleTool.move(drawing, original, 3_600_000, 5)
    expect(drawing.a).toEqual({ time: original.a.time + 3_600_000, price: original.a.price + 5 })
    expect(drawing.b).toEqual({ time: original.b.time + 3_600_000, price: original.b.price + 5 })
  })

  it('hits its ring, and its inside while filled', () => {
    const drawing = placed()
    expect(circleTool.hitTest(drawing, surface, 460, 300)).toBe(true)
    expect(circleTool.hitTest(drawing, surface, 460 + MISS, 300)).toBe(false)
    expect(circleTool.hitTest(drawing, surface, 410, 310)).toBe(true)
    drawing.background = false
    expect(circleTool.hitTest(drawing, surface, 410, 310)).toBe(false)
    expect(circleTool.hitTest(drawing, surface, 410, 251)).toBe(true)
  })

  it('stores, and patches its fill', () => {
    expectPersistence(circleTool, placed(), ['a', 'b', ...FILL_FIELDS])
    expectFillPatch(circleTool, placed())
  })

  it('renders a full circle', () => {
    const calls = renderCalls(circleTool, surface, placed())
    const arc = calls.find((entry) => entry[0] === 'arc') as number[] | undefined
    expect(arc?.slice(1).map((value) => Math.round(value * 1e6) / 1e6)).toEqual([410, 300, 50, 0, Math.round(Math.PI * 2e6) / 1e6])
    expect(callNames(calls)).toEqual(['beginPath', 'arc', 'fill', 'stroke'])
  })
})
