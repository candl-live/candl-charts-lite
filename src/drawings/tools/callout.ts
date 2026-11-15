import type { SurfaceFrame } from '../../surface/types'
import type { CalloutDrawing } from '../types'
import {
  applyAnnotationPatch,
  BOX_PAD_X,
  BOX_PAD_Y,
  boxAnchor,
  boxAround,
  defaultTextStyle,
  drawBox,
  drawTextLines,
  inRect,
  isFill,
  isTextStyle,
  layoutText,
  MARKER_HIT_RADIUS,
  normalizeAnnotation,
  screenPoint,
  textHook,
  wrapWidthOf,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import { annotationTextRow, annotationTextStyleRow } from './annotation-settings'
import { DEFAULT_WRAP_WIDTH } from './settings-kit'
import { drawSegment, isPoint, pointsDistance, pointSegmentDistance, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'

const MAX_WIDTH = 260
const MAX_LINES = 20
const PLACEHOLDER = 'Callout'
const ARROW_HEAD = 8

/** The bubble, centred on b. Wrapping, it's as wide as the wrap. */
function bubble(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: CalloutDrawing): { box: Rect; layout: TextLayout } {
  const width = wrapWidthOf(drawing, MAX_WIDTH, DEFAULT_WRAP_WIDTH)
  const layout = layoutText(ctx, drawing.text === '' ? PLACEHOLDER : drawing.text, drawing, width, MAX_LINES)
  const at = screenPoint(frame, drawing.b)
  const box = boxAround(layout, 0, 0, drawing.wrap === true ? width : 0)
  box.x = at.x - box.w / 2
  box.y = at.y - box.h / 2
  return { box, layout }
}

/** Where the line from the box's centre towards (x, y) leaves the box. */
export function boxEdgeToward(box: Rect, x: number, y: number): { x: number; y: number } {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = x - cx
  const dy = y - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const scale = Math.min(dx !== 0 ? box.w / 2 / Math.abs(dx) : Infinity, dy !== 0 ? box.h / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * Math.min(1, scale), y: cy + dy * Math.min(1, scale) }
}

/** A text bubble at b with a leader arrow to the point it's about, a. Placed
 *  by a drag (or two presses) from a to b. */
export const calloutTool: DrawingToolModule<CalloutDrawing> = {
  kind: 'callout',
  label: 'Callout',
  icon: '<g opacity="0.6"><path d="M11.5 8.5H17.5"/></g><path d="M6.78 16.96L10.5 12.5"/><rect x="8.5" y="4.5" width="12" height="8" rx="1.5"/><circle cx="5.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'callout', a: point, b: { ...point }, ...defaultTextStyle(base), fillColor: base.lineColor, fillOpacity: 0.14 }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const a = screenPoint(frame, drawing.a)
    const { box, layout } = bubble(ctx, frame, drawing)
    const edge = boxEdgeToward(box, a.x, a.y)
    const length = Math.hypot(a.x - edge.x, a.y - edge.y)
    if (length > ARROW_HEAD) {
      const ux = (a.x - edge.x) / length
      const uy = (a.y - edge.y) / length
      drawSegment(ctx, edge.x, edge.y, a.x - ux * ARROW_HEAD * 0.7, a.y - uy * ARROW_HEAD * 0.7)
      const angle = Math.atan2(uy, ux)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(a.x - ARROW_HEAD * Math.cos(angle - 0.45), a.y - ARROW_HEAD * Math.sin(angle - 0.45))
      ctx.lineTo(a.x - ARROW_HEAD * Math.cos(angle + 0.45), a.y - ARROW_HEAD * Math.sin(angle + 0.45))
      ctx.closePath()
      ctx.fillStyle = drawing.lineColor
      ctx.fill()
    }
    drawBox(ctx, box, 6, { color: frame.colors.bg, opacity: 0.9 }, false)
    drawBox(ctx, box, 6, { color: drawing.fillColor, opacity: drawing.fillOpacity }, true)
    const alpha = ctx.globalAlpha
    if (drawing.text === '') ctx.globalAlpha = alpha * 0.5
    drawTextLines(ctx, layout, box.x + BOX_PAD_X, box.y + BOX_PAD_Y, layout.width, 'left', drawing.textColor)
    ctx.globalAlpha = alpha
  },

  handles(drawing, frame) {
    return [
      { ...screenPoint(frame, drawing.a), role: 'a' },
      { ...screenPoint(frame, drawing.b), role: 'b' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const { box } = bubble(null, frame, drawing)
    if (inRect(x, y, box)) return true
    const a = screenPoint(frame, drawing.a)
    const edge = boxEdgeToward(box, a.x, a.y)
    return pointSegmentDistance(x, y, edge.x, edge.y, a.x, a.y) <= MARKER_HIT_RADIUS
  },

  applyStylePatch: applyAnnotationPatch,

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isTextStyle(value) && isFill(value)
  },

  normalize: (drawing) => normalizeAnnotation(drawing, ['wrap', 'wrapWidth']),

  text: textHook<CalloutDrawing>((drawing, frame) => boxAnchor(bubble(null, frame, drawing).box, drawing, 'left')),

  // The usual Callout: no Style tab. Its border colour is the leader's too.
  settings: {
    style: [],
    text: [
      annotationTextStyleRow<CalloutDrawing>(['color', 'size', 'bold', 'italic'], true),
      annotationTextRow<CalloutDrawing>(),
      { type: 'fill', id: 'background', label: 'Background' },
      { type: 'color', id: 'line', label: 'Border', color: 'lineColor' },
    ],
  },
}
