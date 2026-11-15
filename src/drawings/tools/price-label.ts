import { readableTextOn } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { PriceLabelDrawing } from '../types'
import { ANNOTATION_FONT_STACK, hasPoint, inRect, normalizeAnnotation, onePoint, screenPoint, type Rect } from './annotation-shared'
import type { DrawingToolModule } from './types'

const DEFAULT_SIZE = 12
const FONT = `500 ${DEFAULT_SIZE}px ${ANNOTATION_FONT_STACK}`
const PAD_X = 7
const TAG_HEIGHT = 20
/** The tag's pointer: how far its tip reaches left of the tag. */
const POINTER = 7

/** Price text widths as last drawn, by drawing (hit-testing can't measure). */
const tagWidths = new Map<string, number>()

/** Its font: the usual medium weight unless bold, 12px unless set. */
function fontOf(drawing: PriceLabelDrawing): string {
  if (drawing.fontSize === undefined && drawing.bold === undefined && drawing.italic === undefined) return FONT
  const size = drawing.fontSize ?? DEFAULT_SIZE
  return `${drawing.italic === true ? 'italic ' : ''}${drawing.bold === true ? 700 : 500} ${size}px ${ANNOTATION_FONT_STACK}`
}

/** Taller for bigger text (20px at 12px). */
function tagHeight(drawing: PriceLabelDrawing): number {
  return drawing.fontSize === undefined ? TAG_HEIGHT : Math.max(TAG_HEIGHT, Math.round(drawing.fontSize * 1.6))
}

/** The tag, its pointed end on the point. */
function tagRect(frame: SurfaceFrame, drawing: PriceLabelDrawing, textWidth: number): Rect {
  const at = screenPoint(frame, drawing.point)
  const height = tagHeight(drawing)
  return { x: at.x, y: at.y - height / 2, w: POINTER + textWidth + PAD_X * 2, h: height }
}

/** A price-axis style tag pointing at a point, printing its price. */
export const priceLabelTool: DrawingToolModule<PriceLabelDrawing> = {
  kind: 'price-label',
  label: 'Price Label',
  icon: '<g opacity="0.6"><path d="M12.5 12.5H17.5"/></g><path d="M3.5 12.5L8.5 6.5H20.5V18.5H8.5Z"/><circle cx="8.8" cy="12.5" r="1.2" fill="currentColor" stroke="none"/>',
  ...onePoint<PriceLabelDrawing>(),

  create(base, point) {
    return { ...base, kind: 'price-label', point }
  },

  render(ctx, frame, drawing, context) {
    const text = formatPrice(drawing.point.price, context.precision)
    ctx.font = fontOf(drawing)
    const textWidth = Math.ceil(ctx.measureText(text).width)
    if (tagWidths.size > 500) tagWidths.clear()
    tagWidths.set(drawing.id, textWidth)
    const rect = tagRect(frame, drawing, textWidth)
    const body = rect.x + POINTER
    ctx.beginPath()
    ctx.moveTo(rect.x, rect.y + rect.h / 2)
    ctx.lineTo(body, rect.y)
    ctx.lineTo(rect.x + rect.w - 3, rect.y)
    ctx.arcTo(rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + 3, 3)
    ctx.lineTo(rect.x + rect.w, rect.y + rect.h - 3)
    ctx.arcTo(rect.x + rect.w, rect.y + rect.h, rect.x + rect.w - 3, rect.y + rect.h, 3)
    ctx.lineTo(body, rect.y + rect.h)
    ctx.closePath()
    ctx.fillStyle = drawing.lineColor
    const alpha = ctx.globalAlpha
    if (drawing.fillOpacity !== undefined) ctx.globalAlpha = alpha * drawing.fillOpacity
    ctx.fill()
    if (drawing.fillOpacity !== undefined) ctx.globalAlpha = alpha
    // Its border, in the line colour until one is picked (what the dialog shows).
    ctx.strokeStyle = drawing.borderColor ?? drawing.lineColor
    ctx.setLineDash([])
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = drawing.textColor ?? readableTextOn(drawing.lineColor)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, body + PAD_X, rect.y + rect.h / 2 + 0.5)
  },

  hitTest(drawing, frame, x, y) {
    const width = tagWidths.get(drawing.id) ?? formatPrice(drawing.point.price, 2).length * 7
    return inRect(x, y, tagRect(frame, drawing, width))
  },

  isPersisted(value) {
    return hasPoint(value)
  },

  normalize: (drawing) => normalizeAnnotation(drawing, ['textColor', 'fontSize', 'bold', 'italic', 'fillOpacity', 'borderColor']),

  // The usual Price label: one Style tab, its text, background and border.
  settings: {
    style: [
      {
        type: 'textStyle',
        id: 'text-style',
        label: 'Text',
        fields: {
          color: { get: (drawing) => drawing.textColor ?? readableTextOn(drawing.lineColor), set: (drawing, color) => { drawing.textColor = color } },
          size: { get: (drawing) => drawing.fontSize ?? DEFAULT_SIZE, set: (drawing, size) => { drawing.fontSize = size } },
          bold: 'bold',
          italic: 'italic',
        },
        toolbar: ['color', 'size'],
      },
      // The background is the line colour (the stand-in spec's 'line' row).
      {
        type: 'fill',
        id: 'line',
        label: 'Background',
        fields: {
          color: 'lineColor',
          opacity: { get: (drawing) => drawing.fillOpacity ?? 1, set: (drawing, opacity) => { drawing.fillOpacity = opacity } },
        },
      },
      {
        type: 'color',
        id: 'border',
        label: 'Border',
        color: { get: (drawing) => drawing.borderColor ?? drawing.lineColor, set: (drawing, color) => { drawing.borderColor = color } },
      },
    ],
  },
}
