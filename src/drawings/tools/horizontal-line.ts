import type { HorizontalLineDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { priceText } from './line-stats'
import { textTabRows } from './settings-kit'
import { drawSegment, LINE_HIT_RADIUS } from './shared'
import type { DrawingToolModule } from './types'
import { drawEdgePriceTag } from './line-settings'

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
    if (drawing.priceLabel === true) drawEdgePriceTag(ctx, priceText(drawing.price, context.precision), frame.plotWidth, y, drawing.lineColor)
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

