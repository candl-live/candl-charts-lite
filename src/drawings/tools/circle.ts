import type { CircleDrawing } from '../types'
import { isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import { drawBoxText } from './drawing-text'
import {
  applyShapeFillPatch,
  borderAndBackgroundRows,
  dropInvalid,
  fillShape,
  isShapeFill,
  newShapeFill,
  shapeTextRows,
  TEXT_FIELD_CHECKS,
  toXY,
} from './shapes-shared'
import type { DrawingToolModule } from './types'

/** Centre and radius on screen: round at any zoom, as the classic version drew it. */
export function circleGeometry(drawing: CircleDrawing, frame: Parameters<DrawingToolModule['render']>[1]) {
  const centre = toXY(frame, drawing.a)
  const edge = toXY(frame, drawing.b)
  return { ...centre, radius: Math.hypot(edge.x - centre.x, edge.y - centre.y) }
}

export const circleTool: DrawingToolModule<CircleDrawing> = {
  kind: 'circle',
  label: 'Circle',
  icon: '<circle cx="12" cy="12" r="8.5"/>',
  placement: 'draft',

  // The centre, then a point on the circle.
  create(base, point) {
    return { ...base, kind: 'circle', a: point, b: { ...point }, ...newShapeFill(true) }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const { x, y, radius } = circleGeometry(drawing, frame)
    ctx.beginPath()
    ctx.arc(x, y, Math.max(radius, 0.5), 0, Math.PI * 2)
    fillShape(ctx, drawing)
    ctx.stroke()
    // Its text, about the centre (none until some is typed).
    drawBoxText(ctx, { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 }, drawing)
  },

  handles(drawing, frame) {
    return [
      { ...toXY(frame, drawing.a), role: 'a' },
      { ...toXY(frame, drawing.b), role: 'b' },
    ]
  },

  // The centre carries the circle with it; the edge point sets the radius.
  dragHandle(drawing, original, role, point) {
    if (role === 'a') {
      drawing.a = point
      drawing.b = shiftPoint(original.b, point.time - original.a.time, point.price - original.a.price)
    } else if (role === 'b') drawing.b = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const { x: cx, y: cy, radius } = circleGeometry(drawing, frame)
    const distance = Math.hypot(x - cx, y - cy)
    return Math.abs(distance - radius) <= LINE_HIT_RADIUS || (drawing.background && distance <= radius)
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isShapeFill(value)
  },

  normalize(drawing) {
    return dropInvalid(drawing, TEXT_FIELD_CHECKS)
  },

  // The usual Circle: as the ellipse.
  settings: {
    style: borderAndBackgroundRows(['color', 'width']),
    text: shapeTextRows(),
  },
}
