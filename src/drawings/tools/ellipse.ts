import type { EllipseDrawing } from '../types'
import { isPoint, LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import { drawBoxText } from './drawing-text'
import {
  applyShapeFillPatch,
  borderAndBackgroundRows,
  boxHandles,
  dragBox,
  dropInvalid,
  fillShape,
  isShapeFill,
  newShapeFill,
  screenBox,
  shapeTextRows,
  TEXT_FIELD_CHECKS,
} from './shapes-shared'
import type { DrawingToolModule } from './types'

/** The ellipse in the box a↔b on screen: centre and radii. */
function ellipseGeometry(drawing: EllipseDrawing, frame: Parameters<DrawingToolModule['render']>[1]) {
  const box = screenBox(frame, drawing.a, drawing.b)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, rx: Math.max(box.width / 2, 0.5), ry: Math.max(box.height / 2, 0.5) }
}

export const ellipseTool: DrawingToolModule<EllipseDrawing> = {
  kind: 'ellipse',
  label: 'Ellipse',
  icon: '<ellipse cx="12" cy="12" rx="8.5" ry="5.5"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'ellipse', a: point, b: { ...point }, ...newShapeFill(true) }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const { x, y, rx, ry } = ellipseGeometry(drawing, frame)
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    fillShape(ctx, drawing)
    ctx.stroke()
    // Its text, in the middle (none until some is typed).
    drawBoxText(ctx, { x: x - rx, y: y - ry, width: rx * 2, height: ry * 2 }, drawing)
  },

  // The ends of its axes: the box's side midpoints.
  handles(drawing, frame) {
    return boxHandles(frame, drawing.a, drawing.b, true)
  },

  dragHandle(drawing, original, role, point) {
    Object.assign(drawing, dragBox(original, role, point))
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const { x: cx, y: cy, rx, ry } = ellipseGeometry(drawing, frame)
    // Normalised radius: 1 on the outline. Its distance from 1 over its
    // gradient is the distance to the outline in px (closely, near it).
    const dx = x - cx
    const dy = y - cy
    const r = Math.hypot(dx / rx, dy / ry)
    const gradient = Math.hypot(dx / (rx * rx), dy / (ry * ry)) / (r || 1)
    if (gradient > 0 && Math.abs(r - 1) / gradient <= LINE_HIT_RADIUS) return true
    return drawing.background && r <= 1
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

  // The usual Ellipse: Border and Background, and a Text tab whose text
  // sits in the middle. Toolbar: border colour and width, background and
  // text colours.
  settings: {
    style: borderAndBackgroundRows(['color', 'width']),
    text: shapeTextRows(),
  },
}
