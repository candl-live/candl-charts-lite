import type { SurfaceFrame } from '../../surface/types'
import type { CurveDrawing } from '../types'
import { rayEnd } from './line-shared'
import { drawLineEnd } from './line-stats'
import { EXTEND_OPTIONS, extendField } from './settings-kit'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import {
  applyShapeFillPatch,
  curveControl,
  curvePoints,
  dropInvalid,
  fillShape,
  isBoolean,
  isLineEndValue,
  isShapeFill,
  midPoint,
  newShapeFill,
  pathDistance,
  pointInPolygon,
  toXY,
  type XY,
} from './shapes-shared'
import { threePointDraft } from './three-point'
import type { DrawingToolModule } from './types'

/** The curve on screen: its ends and the quadratic control point that puts
 *  its middle on c. */
export function curveGeometry(drawing: CurveDrawing, frame: Parameters<DrawingToolModule['render']>[1]) {
  const start = toXY(frame, drawing.a)
  const end = toXY(frame, drawing.b)
  return { start, end, control: curveControl(start, end, toXY(frame, drawing.c)) }
}

/** The direction the curve leaves `tip` in: away from the control point (a
 *  quadratic's tangent at an end runs through its control point), or along
 *  the chord when the control point sits on that end. */
function outward(tip: XY, control: XY, other: XY): XY {
  const dx = tip.x - control.x
  const dy = tip.y - control.y
  if (Math.hypot(dx, dy) > 1e-6) return { x: dx, y: dy }
  return { x: tip.x - other.x, y: tip.y - other.y }
}

/** A point behind `tip` along the curve's direction there, to aim its arrowhead from. */
function behind(tip: XY, control: XY, other: XY): XY {
  const direction = outward(tip, control, other)
  return { x: tip.x - direction.x, y: tip.y - direction.y }
}

/**
 * Its extensions on screen: a straight run on from a (Extend left) and from b
 * (Extend right) along the curve's tangent there, to the plot's edge. the default's
 * curve is one quadratic, which past its ends bends back on itself, so it's
 * run on straight, as a line's extension is.
 */
export function curveExtensions(drawing: CurveDrawing, frame: SurfaceFrame): Array<{ from: XY; to: XY }> {
  const { start, end, control } = curveGeometry(drawing, frame)
  const runs: Array<{ from: XY; to: XY }> = []
  const ends: Array<[boolean, XY, XY]> = [[drawing.extendLeft === true, start, end], [drawing.extendRight === true, end, start]]
  for (const [on, tip, other] of ends) {
    if (!on) continue
    const direction = outward(tip, control, other)
    if (Math.hypot(direction.x, direction.y) < 1e-6) continue
    runs.push({ from: tip, to: rayEnd(frame, tip, direction.x, direction.y) })
  }
  return runs
}

export const curveTool: DrawingToolModule<CurveDrawing> = {
  kind: 'curve',
  label: 'Curve',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M6.05 16.58L9.5 4.5"/></g><path d="M6.1 16.6Q9.6 5.2 16.9 11.3"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="12.5" r="2"/><circle cx="9.5" cy="4.5" r="1.2" fill="currentColor" stroke="none"/>',
  placement: 'draft',

  // Its two ends (a drag, or two presses), then a press for its middle.
  create(base, point) {
    return { ...base, kind: 'curve', a: point, b: { ...point }, c: { ...point }, ...newShapeFill(false) }
  },

  draft: threePointDraft(),

  updateDraft(drawing, point, stage) {
    if (stage === 'third') drawing.c = point
    else {
      drawing.b = point
      drawing.c = midPoint(drawing.a, point)
    }
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const { start, end, control } = curveGeometry(drawing, frame)
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
    // The fill is the area between the curve and its chord.
    fillShape(ctx, drawing)
    ctx.lineCap = 'round'
    ctx.stroke()
    // The Style tab's extras; each is off on a new curve.
    for (const run of curveExtensions(drawing, frame)) drawSegment(ctx, run.from.x, run.from.y, run.to.x, run.to.y)
    drawLineEnd(ctx, drawing.leftEnd, behind(start, control, end), start, drawing.lineColor, drawing.lineWidth)
    drawLineEnd(ctx, drawing.rightEnd, behind(end, control, start), end, drawing.lineColor, drawing.lineWidth)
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
    const { start, end, control } = curveGeometry(drawing, frame)
    const points = curvePoints(start, control, end)
    if (pathDistance(x, y, points, false) <= LINE_HIT_RADIUS) return true
    if (curveExtensions(drawing, frame).some((run) => pathDistance(x, y, [run.from, run.to], false) <= LINE_HIT_RADIUS)) return true
    return drawing.background && pointInPolygon(x, y, points)
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isPoint(value.c) && isShapeFill(value)
  },

  normalize(drawing) {
    return dropInvalid(drawing, { extendLeft: isBoolean, extendRight: isBoolean, leftEnd: isLineEndValue, rightEnd: isLineEndValue })
  },

  // The usual Curve: Line (with its ends), Extend and Background. Its
  // toolbar has the line's colour, width and style, and no background colour.
  // Left is the a end (where it was started), right the b end.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: 'rightEnd' } },
      { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
      { type: 'fill', id: 'background', label: 'Background', toggle: 'background', toolbar: false },
    ],
  },
}
