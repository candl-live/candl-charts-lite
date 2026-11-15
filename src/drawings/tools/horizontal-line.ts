import { readableTextOn } from '../../chart/contrast'
import type { HorizontalLineDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { LABEL_FONT } from './line-shared'
import { priceText } from './line-stats'
import { textTabRows } from './settings-kit'
import { drawSegment, LINE_HIT_RADIUS, roundedRect } from './shared'
import type { DrawingToolModule } from './types'

export const horizontalLineTool: DrawingToolModule<HorizontalLineDrawing> = {
  kind: 'horizontal-line',
  label: 'Horizontal Line',
  icon: '<path d="M4.5 12.5H10.5M14.5 12.5H20.5"/><circle cx="12.5" cy="12.5" r="2"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'horizontal-line', price: point.price }
  },

  updateDraft(drawing, point) {
    drawing.price = point.price
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing, context) {
    const y = frame.priceToY(drawing.price)
    drawSegment(ctx, 0, y, frame.plotWidth, y)
    drawLineText(ctx, 0, y, frame.plotWidth, y, drawing)
    if (drawing.priceLabel === true) drawEdgeTag(ctx, priceText(drawing.price, context.precision), frame.plotWidth, y, drawing.lineColor)
  },

  handles(drawing, frame) {
    return [{ x: frame.plotWidth / 2, y: frame.priceToY(drawing.price), role: 'horizontal' }]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'horizontal') drawing.price = point.price
  },

  move(drawing, original, _deltaTime, deltaPrice) {
    drawing.price = original.price + deltaPrice
  },

  hitTest(drawing, frame, _x, y) {
    return Math.abs(frame.priceToY(drawing.price) - y) <= LINE_HIT_RADIUS
  },

  isPersisted(value) {
    return typeof value.price === 'number' && Number.isFinite(value.price)
  },

  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      { type: 'checkbox', id: 'price-label', label: 'Price label', value: 'priceLabel' },
    ],
    text: textTabRows(),
  },
}

/** The price in a tag on the line, flush with the plot's right edge (the
 *  plot is clipped, so the axis itself is out of reach). */
function drawEdgeTag(ctx: CanvasRenderingContext2D, text: string, right: number, y: number, color: string): void {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const width = ctx.measureText(text).width + 10
  const height = 17
  roundedRect(ctx, right - width - 2, y - height / 2, width, height, 3)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = readableTextOn(color)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, right - width / 2 - 2, y + 0.5)
  ctx.restore()
}
