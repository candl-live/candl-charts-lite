import type { VerticalLineDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { dropInvalid, drawEdgeTimeTag, isBoolean, TEXT_CHECKS } from './line-settings'
import { textTabRows } from './settings-kit'
import { drawSegment, LINE_HIT_RADIUS } from './shared'
import type { DrawingToolModule } from './types'

export const verticalLineTool: DrawingToolModule<VerticalLineDrawing> = {
  kind: 'vertical-line',
  label: 'Vertical Line',
  icon: '<path d="M12.5 4.5V10.5M12.5 14.5V20.5"/><circle cx="12.5" cy="12.5" r="2"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'vertical-line', time: point.time }
  },

  updateDraft(drawing, point) {
    drawing.time = point.time
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing) {
    const x = frame.timeToX(drawing.time)
    drawSegment(ctx, x, 0, x, frame.plotHeight)
    // The Style and Text tabs' extras: off on a new line. Text reads upwards.
    drawLineText(ctx, x, frame.plotHeight, x, 0, drawing)
    if (drawing.timeLabel === true) drawEdgeTimeTag(ctx, frame, drawing.time, x, drawing.lineColor)
  },

  handles(drawing, frame) {
    return [{ x: frame.timeToX(drawing.time), y: frame.plotHeight / 2, role: 'vertical' }]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'vertical') drawing.time = point.time
  },

  move(drawing, original, deltaTime) {
    drawing.time = original.time + deltaTime
  },

  hitTest(drawing, frame, x) {
    return Math.abs(frame.timeToX(drawing.time) - x) <= LINE_HIT_RADIUS
  },

  isPersisted(value) {
    return typeof value.time === 'number' && Number.isFinite(value.time)
  },

  normalize(drawing) {
    return dropInvalid(drawing, { timeLabel: isBoolean }, TEXT_CHECKS)
  },

  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      { type: 'checkbox', id: 'time-label', label: 'Time label', value: 'timeLabel' },
    ],
    text: textTabRows(),
  },
}
