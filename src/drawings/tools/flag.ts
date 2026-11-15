import type { SurfaceFrame } from '../../surface/types'
import type { FlagDrawing } from '../types'
import {
  annotationFont,
  applyTextStylePatch,
  defaultTextStyle,
  drawTextLines,
  hasPoint,
  inRect,
  isTextStyle,
  layoutText,
  MARKER_HIT_RADIUS,
  onePoint,
  screenPoint,
  textHook,
  type Rect,
} from './annotation-shared'
import { annotationTextRow, annotationTextStyleRow } from './annotation-settings'
import { drawSegment } from './shared'
import type { DrawingToolModule } from './types'

const POLE = 24
const FLAG_WIDTH = 15
const FLAG_HEIGHT = 11
const TEXT_GAP = 6
const MAX_WIDTH = 220
const MAX_LINES = 6

/** The flag cloth hanging off the top of the pole. */
function cloth(frame: SurfaceFrame, drawing: FlagDrawing): Rect {
  const at = screenPoint(frame, drawing.point)
  return { x: at.x, y: at.y - POLE, w: FLAG_WIDTH, h: FLAG_HEIGHT }
}

/** Its text's box, beside the cloth. */
function textRect(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: FlagDrawing): { rect: Rect; layout: ReturnType<typeof layoutText> } {
  const flag = cloth(frame, drawing)
  const layout = layoutText(ctx, drawing.text, drawing, MAX_WIDTH, MAX_LINES)
  return { rect: { x: flag.x + flag.w + TEXT_GAP, y: flag.y + flag.h / 2 - layout.lineHeight / 2, w: layout.width, h: layout.height }, layout }
}

/** A flag on a pole standing on a point, with optional text beside it. */
export const flagTool: DrawingToolModule<FlagDrawing> = {
  kind: 'flag',
  label: 'Flag',
  icon: '<path d="M5.5 3.5V20.5"/><path d="M5.5 4.5H18.5L15.5 8.5 18.5 12.5H5.5"/>',
  ...onePoint<FlagDrawing>(),

  create(base, point) {
    return { ...base, kind: 'flag', point, ...defaultTextStyle(base) }
  },

  render(ctx, frame, drawing) {
    const at = screenPoint(frame, drawing.point)
    const flag = cloth(frame, drawing)
    ctx.setLineDash([])
    ctx.lineWidth = Math.max(1.5, drawing.lineWidth)
    ctx.lineCap = 'round'
    drawSegment(ctx, at.x, at.y, at.x, flag.y)
    ctx.beginPath()
    ctx.moveTo(flag.x, flag.y)
    ctx.lineTo(flag.x + flag.w, flag.y + flag.h / 2)
    ctx.lineTo(flag.x, flag.y + flag.h)
    ctx.closePath()
    ctx.fillStyle = drawing.lineColor
    ctx.fill()
    if (drawing.text === '') return
    const { rect, layout } = textRect(ctx, frame, drawing)
    drawTextLines(ctx, layout, rect.x, rect.y, rect.w, 'left', drawing.textColor)
  },

  hitTest(drawing, frame, x, y) {
    const at = screenPoint(frame, drawing.point)
    const flag = cloth(frame, drawing)
    if (Math.abs(x - at.x) <= MARKER_HIT_RADIUS && y >= flag.y - 2 && y <= at.y + 2) return true
    if (inRect(x, y, flag)) return true
    return drawing.text !== '' && inRect(x, y, textRect(null, frame, drawing).rect)
  },

  applyStylePatch: applyTextStylePatch,

  isPersisted(value) {
    return hasPoint(value) && isTextStyle(value)
  },

  text: textHook<FlagDrawing>((drawing, frame) => {
    const { rect } = textRect(null, frame, drawing)
    return { x: rect.x, y: rect.y, font: annotationFont(drawing), color: drawing.textColor, align: 'left', minWidth: 120 }
  }, true),

  // The usual Flag mark: its colour. Its text (an extra) keeps a Text
  // tab, out of the toolbar as the usual flag has none.
  settings: {
    style: [{ type: 'color', id: 'line', label: 'Flag', color: 'lineColor', toolbar: true }],
    text: [
      annotationTextStyleRow<FlagDrawing>(false),
      annotationTextRow<FlagDrawing>(),
    ],
  },
}
