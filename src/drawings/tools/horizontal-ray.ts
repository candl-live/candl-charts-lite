import type { HorizontalRayDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { toScreen } from './line-shared'
import { dropInvalid, drawEdgePriceTag, isBoolean, TEXT_CHECKS } from './line-settings'
import { priceText } from './line-stats'
import { textTabRows } from './settings-kit'
import { drawSegment, isPoint, LINE_HIT_RADIUS, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'

export const horizontalRayTool: DrawingToolModule<HorizontalRayDrawing> = {
  kind: 'horizontal-ray',
  label: 'Horizontal Ray',
  icon: '<path d="M8.5 12.5H20.5"/><circle cx="6.5" cy="12.5" r="2"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'horizontal-ray', a: point }
  },

  updateDraft(drawing, point) {
    drawing.a = point
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing, context) {
    const a = toScreen(frame, drawing.a)
    if (a.x < frame.plotWidth) drawSegment(ctx, a.x, a.y, frame.plotWidth, a.y)
    // The Style and Text tabs' extras: each is off on a new ray.
    if (a.x >= frame.plotWidth) return
    drawLineText(ctx, a.x, a.y, frame.plotWidth, a.y, drawing)
    if (drawing.priceLabel === true) drawEdgePriceTag(ctx, priceText(drawing.a.price, context.precision), frame.plotWidth, a.y, drawing.lineColor)
  },

  handles(drawing, frame) {
    return [{ ...toScreen(frame, drawing.a), role: 'a' }]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const a = toScreen(frame, drawing.a)
    return Math.abs(y - a.y) <= LINE_HIT_RADIUS && x >= a.x - LINE_HIT_RADIUS
  },

  isPersisted(value) {
    return isPoint(value.a)
  },

  normalize(drawing) {
    return dropInvalid(drawing, { priceLabel: isBoolean }, TEXT_CHECKS)
  },

  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      { type: 'checkbox', id: 'price-label', label: 'Price label', value: 'priceLabel' },
    ],
    text: textTabRows(),
  },
}
