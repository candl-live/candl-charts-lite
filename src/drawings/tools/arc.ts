import type { ArcDrawing } from '../types'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import {
  applyShapeFillPatch,
  borderAndBackgroundRows,
  arcPoints,
  arcThrough,
  fillShape,
  isShapeFill,
  newShapeFill,
  pathDistance,
  pointInPolygon,
  toXY,
} from './shapes-shared'
import { threePointDraft } from './three-point'
import type { DrawingToolModule } from './types'

/** The arc a → b through c on screen; null while the three are in a line
 *  (it's drawn as the straight a → b then). */
export function arcGeometry(drawing: ArcDrawing, frame: Parameters<DrawingToolModule['render']>[1]) {
  return arcThrough(toXY(frame, drawing.a), toXY(frame, drawing.b), toXY(frame, drawing.c))
}

export const arcTool: DrawingToolModule<ArcDrawing> = {
  kind: 'arc',
  label: 'Arc',
  icon: '<path d="M5.65 16.51A13 13 0 0 1 16.51 5.65"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  placement: 'draft',

  // Its two ends (a drag, or two presses), then a press for how far it bows.
  create(base, point) {
    return { ...base, kind: 'arc', a: point, b: { ...point }, c: { ...point }, ...newShapeFill(false) }
  },

  draft: threePointDraft(),

  updateDraft(drawing, point, stage) {
    if (stage === 'third') drawing.c = point
    else {
      drawing.b = point
      drawing.c = { time: (drawing.a.time + point.time) / 2, price: (drawing.a.price + point.price) / 2 }
    }
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const arc = arcGeometry(drawing, frame)
    if (!arc) {
      const a = toXY(frame, drawing.a)
      const b = toXY(frame, drawing.b)
      drawSegment(ctx, a.x, a.y, b.x, b.y)
      return
    }
    ctx.beginPath()
    ctx.arc(arc.x, arc.y, arc.radius, arc.from, arc.to, arc.anticlockwise)
    // The fill is the segment between the arc and its chord.
    ctx.closePath()
    fillShape(ctx, drawing)
    ctx.beginPath()
    ctx.arc(arc.x, arc.y, arc.radius, arc.from, arc.to, arc.anticlockwise)
    ctx.lineCap = 'round'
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
    const arc = arcGeometry(drawing, frame)
    const points = arc ? arcPoints(arc) : [toXY(frame, drawing.a), toXY(frame, drawing.b)]
    return pathDistance(x, y, points, false) <= LINE_HIT_RADIUS
      || (drawing.background && arc !== null && pointInPolygon(x, y, points))
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isPoint(value.c) && isShapeFill(value)
  },
  // The usual Arc: Border and Background; its toolbar has the border's colour
  // and width and the background colour.
  settings: { style: borderAndBackgroundRows(['color', 'width']) },
}
