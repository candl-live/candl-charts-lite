import type { ExtendedLineDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { dragTwoPoint, hitsLine, isTwoPointPersisted, lineSegment, moveTwoPoint, toScreen, twoPointHandles } from './line-shared'
import { dropInvalid, drawLineExtras, LINE_EXTRA_CHECKS, lineStyleRows, TEXT_CHECKS } from './line-settings'
import { textTabRows } from './settings-kit'
import { drawSegment, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

/** A trend line run on to both edges of the plot (the preset is the tool). */
export const extendedLineTool: DrawingToolModule<ExtendedLineDrawing> = {
  kind: 'extended-line',
  label: 'Extended Line',
  icon: '<path d="M3.5 20.5L7.09 16.91M9.91 14.09L14.09 9.91M16.91 7.09L20.5 3.5"/><circle cx="8.5" cy="15.5" r="2"/><circle cx="15.5" cy="8.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'extended-line', a: point, b: { ...point }, extendLeft: true, extendRight: true }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const seg = lineSegment(drawing, frame)
    drawSegment(ctx, seg.x1, seg.y1, seg.x2, seg.y2)
    // The Style and Text tabs' extras: each is off on a new line.
    drawLineExtras(ctx, frame, drawing, context)
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    drawLineText(ctx, a.x, a.y, b.x, b.y, drawing)
  },

  handles: twoPointHandles,

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  hitTest: hitsLine,

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, LINE_EXTRA_CHECKS, TEXT_CHECKS)
  },

  // The usual trend-line dialog (Ray defaults to extending right,
  // Extended line both: create() sets the flags the Extend select reads).
  settings: {
    style: lineStyleRows(),
    text: textTabRows(),
  },
}
