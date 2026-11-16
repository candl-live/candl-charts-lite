import type { TrendLineDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { toScreen } from './line-shared'
import { drawLineEnd, drawLineStats, drawMiddlePoint, drawPriceTag, LINE_STAT_OPTIONS, priceText } from './line-stats'
import { EXTEND_OPTIONS, extendField, TEXT_H_OPTIONS, textTabRows } from './settings-kit'
import {
  applyExtendPatch,
  drawSegment,
  extendedSegment,
  isPoint,
  LINE_HIT_RADIUS,
  pointsDistance,
  pointSegmentDistance,
  shiftPoint,
} from './shared'
import type { DrawingToolModule } from './types'

export const trendLineTool: DrawingToolModule<TrendLineDrawing> = {
  kind: 'trend-line',
  label: 'Trend Line',
  icon: '<path d="M6.91 17.09L17.09 6.91"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'trend-line', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const seg = extendedSegment(
      frame.timeToX(drawing.a.time), frame.priceToY(drawing.a.price),
      frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price),
      drawing.extendLeft === true, drawing.extendRight === true, frame.plotWidth,
    )
    drawSegment(ctx, seg.x1, seg.y1, seg.x2, seg.y2)
    // The Style tab's extras; each is off on a new line.
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    const color = drawing.lineColor
    drawLineEnd(ctx, drawing.leftEnd, b, a, color, drawing.lineWidth)
    drawLineEnd(ctx, drawing.rightEnd, a, b, color, drawing.lineWidth)
    if (drawing.middlePoint === true) drawMiddlePoint(ctx, a, b, color)
    if (drawing.priceLabels === true) {
      drawPriceTag(ctx, priceText(drawing.a.price, context.precision), a.x, a.y, color, a.y > b.y)
      drawPriceTag(ctx, priceText(drawing.b.price, context.precision), b.x, b.y, color, b.y >= a.y)
    }
    const stats = Array.isArray(drawing.stats) ? drawing.stats : []
    if (stats.length > 0 && (drawing.alwaysShowStats === true || context.isSelected() || context.isHovered())) {
      drawLineStats(ctx, frame, drawing.a, drawing.b, context.precision, stats, drawing.statsPosition ?? 'right', color)
    }
    drawLineText(ctx, a.x, a.y, b.x, b.y, drawing)
  },

  // Between its ends, unless it runs on to the plot's edge or carries text (which can be long).
  timeSpan(drawing) {
    if (drawing.extendLeft === true || drawing.extendRight === true) return null
    if (typeof drawing.text === 'string' && drawing.text !== '') return null
    return [drawing.a.time, drawing.b.time]
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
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
    const distance = pointSegmentDistance(x, y, frame.timeToX(drawing.a.time), frame.priceToY(drawing.a.price), frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price))
    return distance <= LINE_HIT_RADIUS
  },

  applyStylePatch(drawing, patch) {
    applyExtendPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: 'rightEnd' } },
      { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
      { type: 'checkbox', id: 'middle-point', label: 'Middle point', value: 'middlePoint' },
      { type: 'checkbox', id: 'price-labels', label: 'Price labels', value: 'priceLabels' },
      { type: 'checklist', id: 'stats', label: 'Stats', value: 'stats', options: LINE_STAT_OPTIONS },
      { type: 'select', id: 'stats-position', label: 'Stats position', value: 'statsPosition', options: TEXT_H_OPTIONS, default: 'right' },
      { type: 'checkbox', id: 'always-show-stats', label: 'Always show stats', value: 'alwaysShowStats' },
    ],
    text: textTabRows(),
  },
}
