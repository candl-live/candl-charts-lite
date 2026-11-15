import type { SurfaceFrame } from '../../surface/types'
import type { RectangleDrawing } from '../types'
import { drawBoxText } from './drawing-text'
import { EXTEND_OPTIONS, extendField, textTabRows } from './settings-kit'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, setLineStyle, shiftPoint } from './shared'
import { applyShapeFillPatch, boxHandles, dragBox, fillShape, isShapeFill, newShapeFill, pathDistance, screenBox } from './shapes-shared'
import type { DrawingToolModule } from './types'

/** The box on screen, run on to the plot's edges where it's extended. */
function extendedBox(drawing: RectangleDrawing, frame: SurfaceFrame) {
  const box = screenBox(frame, drawing.a, drawing.b)
  const left = drawing.extendLeft === true ? 0 : box.x
  const right = drawing.extendRight === true ? frame.plotWidth : box.x + box.width
  return { ...box, x: left, width: right - left }
}

function corners(drawing: RectangleDrawing, frame: SurfaceFrame) {
  const box = extendedBox(drawing, frame)
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ]
}

export const rectangleTool: DrawingToolModule<RectangleDrawing> = {
  kind: 'rectangle',
  label: 'Rectangle',
  icon: '<rect x="4.5" y="6.5" width="15" height="11" rx="1"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'rectangle', a: point, b: { ...point }, ...newShapeFill(true) }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const box = extendedBox(drawing, frame)
    ctx.beginPath()
    ctx.rect(box.x, box.y, box.width, box.height)
    fillShape(ctx, drawing)
    ctx.stroke()
    if (drawing.midline === true) {
      ctx.save()
      ctx.strokeStyle = drawing.midlineColor ?? drawing.lineColor
      ctx.lineWidth = drawing.midlineWidth ?? drawing.lineWidth
      setLineStyle(ctx, drawing.midlineStyle ?? drawing.lineStyle)
      const y = box.y + box.height / 2
      drawSegment(ctx, box.x, y, box.x + box.width, y)
      ctx.restore()
    }
    drawBoxText(ctx, box, drawing)
  },

  // Four corners and four side midpoints.
  handles(drawing, frame) {
    return boxHandles(frame, drawing.a, drawing.b)
  },

  dragHandle(drawing, original, role, point) {
    Object.assign(drawing, dragBox(original, role, point))
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    if (pathDistance(x, y, corners(drawing, frame), true) <= LINE_HIT_RADIUS) return true
    const box = extendedBox(drawing, frame)
    return drawing.background && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isShapeFill(value)
  },

  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Border' },
      { type: 'fill', id: 'background', label: 'Background', toggle: 'background' },
      {
        type: 'line',
        id: 'midline',
        label: 'Middle line',
        toggle: 'midline',
        fields: { color: 'midlineColor', width: 'midlineWidth', style: 'midlineStyle' },
      },
      { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
    ],
    text: textTabRows({ vertical: 'middle', horizontal: 'center' }),
  },
}
