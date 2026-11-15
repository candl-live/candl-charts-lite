import type { SurfaceFrame } from '../../surface/types'
import type { CommentDrawing } from '../types'
import {
  applyAnnotationPatch,
  BOX_PAD_X,
  BOX_PAD_Y,
  boxAnchor,
  boxAround,
  defaultTextStyle,
  drawTextLines,
  hasPoint,
  inRect,
  isFill,
  isTextStyle,
  layoutText,
  onePoint,
  screenPoint,
  textHook,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import { annotationTextRow, annotationTextStyleRow } from './annotation-settings'
import type { DrawingToolModule } from './types'

const COLLAPSED_WIDTH = 180
const EXPANDED_WIDTH = 260
const MAX_LINES = 20
const PLACEHOLDER = 'Comment'
const TAIL_WIDTH = 10
/** How far the bubble sits above the point its tail reaches. */
const TAIL_DROP = 12

/** The bubble above the point: one line (ellipsized) collapsed, all of it expanded. */
function commentBubble(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: CommentDrawing, expanded: boolean): { box: Rect; layout: TextLayout } {
  const text = drawing.text === '' ? PLACEHOLDER : drawing.text
  const layout = expanded
    ? layoutText(ctx, text, drawing, EXPANDED_WIDTH, MAX_LINES)
    : layoutText(ctx, text, drawing, COLLAPSED_WIDTH, 1)
  const at = screenPoint(frame, drawing.point)
  const box = boxAround(layout, 0, 0)
  box.x = at.x - Math.min(box.w / 2, 18)
  box.y = at.y - TAIL_DROP - box.h
  return { box, layout }
}

/** A speech bubble whose tail points at a point. It shows its first line and
 *  opens to the whole comment while hovered or selected. */
export const commentTool: DrawingToolModule<CommentDrawing> = {
  kind: 'comment',
  label: 'Comment',
  icon: '<path d="M6.5 5.5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H11l-3.5 3.5v-3.5h-1a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"/>',
  ...onePoint<CommentDrawing>(),

  create(base, point) {
    return { ...base, kind: 'comment', point, ...defaultTextStyle(base), fillColor: base.lineColor, fillOpacity: 0.14 }
  },

  render(ctx, frame, drawing, context) {
    const at = screenPoint(frame, drawing.point)
    const { box, layout } = commentBubble(ctx, frame, drawing, context.isHovered() || context.isSelected())
    const tailX = Math.max(box.x + 8, Math.min(at.x, box.x + box.w - 8 - TAIL_WIDTH))
    const bottom = box.y + box.h
    // Body and tail as one outline.
    const outline = (): void => {
      const r = Math.min(7, box.h / 2)
      ctx.beginPath()
      ctx.moveTo(box.x + r, box.y)
      ctx.arcTo(box.x + box.w, box.y, box.x + box.w, bottom, r)
      ctx.arcTo(box.x + box.w, bottom, box.x, bottom, r)
      ctx.lineTo(tailX + TAIL_WIDTH, bottom)
      ctx.lineTo(at.x, at.y)
      ctx.lineTo(tailX, bottom)
      ctx.arcTo(box.x, bottom, box.x, box.y, r)
      ctx.arcTo(box.x, box.y, box.x + box.w, box.y, r)
      ctx.closePath()
    }
    const alpha = ctx.globalAlpha
    outline()
    ctx.fillStyle = frame.colors.bg
    ctx.globalAlpha = alpha * 0.9
    ctx.fill()
    ctx.fillStyle = drawing.fillColor
    ctx.globalAlpha = alpha * drawing.fillOpacity
    ctx.fill()
    ctx.globalAlpha = alpha
    ctx.setLineDash([])
    ctx.lineWidth = 1
    ctx.stroke()
    if (drawing.text === '') ctx.globalAlpha = alpha * 0.5
    drawTextLines(ctx, layout, box.x + BOX_PAD_X, box.y + BOX_PAD_Y, layout.width, 'left', drawing.textColor)
    ctx.globalAlpha = alpha
  },

  /** The collapsed bubble and its tail. */
  hitTest(drawing, frame, x, y) {
    const at = screenPoint(frame, drawing.point)
    const { box } = commentBubble(null, frame, drawing, false)
    if (inRect(x, y, box)) return true
    return Math.abs(x - at.x) <= TAIL_WIDTH && y >= box.y + box.h - 2 && y <= at.y + 2
  },

  applyStylePatch: applyAnnotationPatch,

  isPersisted(value) {
    return hasPoint(value) && isTextStyle(value) && isFill(value)
  },

  // It's edited open (a drawing being edited is selected).
  text: textHook<CommentDrawing>((drawing, frame) => boxAnchor(commentBubble(null, frame, drawing, true).box, drawing, 'left')),

  // The usual Comment: no Style tab; text colour and size, background,
  // border and the text (bold and italic too, as every text tool here has).
  settings: {
    style: [],
    text: [
      annotationTextStyleRow<CommentDrawing>(['color', 'size', 'bold', 'italic']),
      annotationTextRow<CommentDrawing>(),
      { type: 'fill', id: 'background', label: 'Background' },
      { type: 'color', id: 'line', label: 'Border', color: 'lineColor' },
    ],
  },
}
