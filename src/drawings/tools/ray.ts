import type { RayDrawing } from '../types'
import { drawLineText } from './drawing-text'
import { dragTwoPoint, hitsLine, isTwoPointPersisted, lineSegment, moveTwoPoint, toScreen, twoPointHandles } from './line-shared'
import { dropInvalid, drawLineExtras, LINE_EXTRA_CHECKS, lineStyleRows, TEXT_CHECKS } from './line-settings'
import { textTabRows } from './settings-kit'
import { drawSegment, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

/** A trend line run on past b. The preset is the tool, so no style patch
 *  changes its extend flags. */
export const rayTool: DrawingToolModule<RayDrawing> = {
  kind: 'ray',
  label: 'Ray',
  icon: '<path d="M6.91 17.09L11.09 12.91M13.91 10.09L20.5 3.5"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="12.5" cy="11.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'ray', a: point, b: { ...point }, extendRight: true }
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
