import type { SurfaceFrame } from '../../surface/types'
import type { RotatedRectangleDrawing } from '../types'
import { isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import {
  applyShapeFillPatch,
  borderAndBackgroundRows,
  fillShape,
  isShapeFill,
  newShapeFill,
  pathDistance,
  pointInPolygon,
  toPoint,
  toXY,
  tracePath,
  type XY,
} from './shapes-shared'
import { threePointDraft } from './three-point'
import type { DrawingToolModule } from './types'

/**
 * The rectangle on screen, as the classic version drew it: a→b is one side, and the opposite
 * side runs through c, at c's distance from a→b measured square to it. Its
 * corners go a, b, then b and a pushed across by that width.
 */
export function rotatedRectangleGeometry(drawing: RotatedRectangleDrawing, frame: SurfaceFrame) {
  const a = toXY(frame, drawing.a)
  const b = toXY(frame, drawing.b)
  const c = toXY(frame, drawing.c)
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  // The unit normal to a→b (any, when a and b coincide).
  const normal = length < 1e-6 ? { x: 0, y: 1 } : { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  const width = (c.x - a.x) * normal.x + (c.y - a.y) * normal.y
  const across = (point: XY, by = width): XY => ({ x: point.x + normal.x * by, y: point.y + normal.y * by })
  const corners: [XY, XY, XY, XY] = [a, b, across(b), across(a)]
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return {
    corners,
    normal,
    width,
    centre: across(middle, width / 2),
    /** The width handle: the middle of the far side. */
    far: across(middle),
    /** The turn handle: the middle of the side from b. */
    turn: across(b, width / 2),
  }
}

/** `point` turned by `angle` about `centre`. */
function rotate(point: XY, centre: XY, angle: number): XY {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dx = point.x - centre.x
  const dy = point.y - centre.y
  return { x: centre.x + dx * cos - dy * sin, y: centre.y + dx * sin + dy * cos }
}

export const rotatedRectangleTool: DrawingToolModule<RotatedRectangleDrawing> = {
  kind: 'rotated-rectangle',
  label: 'Rotated Rectangle',
  icon: '<path d="M3.5 12.29L16.5 4.79L20.5 11.71L7.5 19.21Z"/>',
  placement: 'draft',

  // One side (a drag, or two presses), then a press for the width.
  create(base, point) {
    return { ...base, kind: 'rotated-rectangle', a: point, b: { ...point }, c: { ...point }, ...newShapeFill(true) }
  },

  draft: threePointDraft(),

  updateDraft(drawing, point, stage) {
    if (stage === 'third') drawing.c = point
    else {
      drawing.b = point
      drawing.c = { ...point }
    }
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    tracePath(ctx, rotatedRectangleGeometry(drawing, frame).corners, true)
    fillShape(ctx, drawing)
    ctx.lineJoin = 'round'
    ctx.stroke()
  },

  handles(drawing, frame) {
    const geometry = rotatedRectangleGeometry(drawing, frame)
    return [
      { ...geometry.corners[0], role: 'a' },
      { ...geometry.corners[1], role: 'b' },
      { ...geometry.far, role: 'c' },
      { ...geometry.turn, role: 'rotate' },
    ]
  },

  // a or b moves that end of the first side and keeps the width; c sets the
  // width; 'rotate' turns the whole rectangle about its centre.
  dragHandle(drawing, original, role, point, _start, frame) {
    if (role === 'c') {
      drawing.c = point
      return
    }
    if (role !== 'a' && role !== 'b' && role !== 'rotate') return
    if (!frame) {
      if (role === 'a') drawing.a = point
      else if (role === 'b') drawing.b = point
      return
    }
    const geometry = rotatedRectangleGeometry(original, frame)
    if (role === 'rotate') {
      const pointer = toXY(frame, point)
      const angle = Math.atan2(pointer.y - geometry.centre.y, pointer.x - geometry.centre.x)
        - Math.atan2(geometry.turn.y - geometry.centre.y, geometry.turn.x - geometry.centre.x)
      drawing.a = toPoint(frame, rotate(geometry.corners[0], geometry.centre, angle))
      drawing.b = toPoint(frame, rotate(geometry.corners[1], geometry.centre, angle))
      drawing.c = toPoint(frame, rotate(geometry.far, geometry.centre, angle))
      return
    }
    if (role === 'a') drawing.a = point
    else drawing.b = point
    // The far side follows at the same width, square to the moved side.
    const moved = rotatedRectangleGeometry({ ...drawing, c: drawing.a }, frame)
    drawing.c = toPoint(frame, {
      x: (moved.corners[0].x + moved.corners[1].x) / 2 + moved.normal.x * geometry.width,
      y: (moved.corners[0].y + moved.corners[1].y) / 2 + moved.normal.y * geometry.width,
    })
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const { corners } = rotatedRectangleGeometry(drawing, frame)
    return pathDistance(x, y, corners, true) <= LINE_HIT_RADIUS || (drawing.background && pointInPolygon(x, y, corners))
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isPoint(value.c) && isShapeFill(value)
  },
  // The usual Rotated rectangle: Border and Background; its toolbar has the border's colour
  // and width and the background colour.
  settings: { style: borderAndBackgroundRows(['color', 'width']) },
}
