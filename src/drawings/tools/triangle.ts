import type { TriangleDrawing } from '../types'
import { isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import { applyShapeFillPatch, borderAndBackgroundRows, fillShape, isShapeFill, newShapeFill, pathDistance, pointInPolygon, toXY, tracePath } from './shapes-shared'
import type { DrawingToolModule } from './types'
import { threePointDraft } from './three-point'

export const triangleTool: DrawingToolModule<TriangleDrawing> = {
  kind: 'triangle',
  label: 'Triangle',
  icon: '<path d="M12 4.5L20.5 19.5H3.5Z"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'triangle', a: point, b: { ...point }, c: { ...point }, ...newShapeFill(true) }
  },

  // a→b (a drag, or two presses), then a press for c.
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
    tracePath(ctx, [toXY(frame, drawing.a), toXY(frame, drawing.b), toXY(frame, drawing.c)], true)
    fillShape(ctx, drawing)
    ctx.lineJoin = 'round'
    ctx.stroke()
  },

  handles(drawing, frame) {
    return [
      { ...toXY(frame, drawing.a), role: 'a' },
      { ...toXY(frame, drawing.b), role: 'b' },
      { ...toXY(frame, drawing.c), role: 'c' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
    else if (role === 'c') drawing.c = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const points = [toXY(frame, drawing.a), toXY(frame, drawing.b), toXY(frame, drawing.c)]
    return pathDistance(x, y, points, true) <= LINE_HIT_RADIUS || (drawing.background && pointInPolygon(x, y, points))
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isPoint(value.c) && isShapeFill(value)
  },
  // The usual Triangle: Border and Background; its toolbar has the border's colour
  // and width and the background colour.
  settings: { style: borderAndBackgroundRows(['color', 'width']) },
}
