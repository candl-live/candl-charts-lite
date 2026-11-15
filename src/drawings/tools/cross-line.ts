import type { CrossLineDrawing } from '../types'
import { toScreen } from './line-shared'
import { dropInvalid, drawEdgePriceTag, drawEdgeTimeTag, isBoolean } from './line-settings'
import { priceText } from './line-stats'
import { drawSegment, isPoint, LINE_HIT_RADIUS, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'

/** A horizontal and a vertical line through one point, across the whole plot. */
export const crossLineTool: DrawingToolModule<CrossLineDrawing> = {
  kind: 'cross-line',
  label: 'Cross Line',
  icon: '<path d="M4.5 12.5H10.5M14.5 12.5H20.5M12.5 4.5V10.5M12.5 14.5V20.5"/><circle cx="12.5" cy="12.5" r="2"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'cross-line', a: point }
  },

  updateDraft(drawing, point) {
    drawing.a = point
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing, context) {
    const a = toScreen(frame, drawing.a)
    drawSegment(ctx, 0, a.y, frame.plotWidth, a.y)
    drawSegment(ctx, a.x, 0, a.x, frame.plotHeight)
    // The Style tab's labels: off on a new cross.
    if (drawing.priceLabel === true) drawEdgePriceTag(ctx, priceText(drawing.a.price, context.precision), frame.plotWidth, a.y, drawing.lineColor)
    if (drawing.timeLabel === true) drawEdgeTimeTag(ctx, frame, drawing.a.time, a.x, drawing.lineColor)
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
    return Math.abs(x - a.x) <= LINE_HIT_RADIUS || Math.abs(y - a.y) <= LINE_HIT_RADIUS
  },

  isPersisted(value) {
    return isPoint(value.a)
  },

  normalize(drawing) {
    return dropInvalid(drawing, { priceLabel: isBoolean, timeLabel: isBoolean })
  },

  // The usual Crossline: no Text tab.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      { type: 'checkbox', id: 'price-label', label: 'Price label', value: 'priceLabel' },
      { type: 'checkbox', id: 'time-label', label: 'Time label', value: 'timeLabel' },
    ],
  },
}
