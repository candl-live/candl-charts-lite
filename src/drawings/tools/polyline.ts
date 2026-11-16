import type { PolylineDrawing } from '../types'
import { LINE_HIT_RADIUS, pointsDistance, shiftPoint } from './shared'
import {
  applyShapeFillPatch,
  borderAndBackgroundRows,
  fillShape,
  isPointList,
  pathTimeSpan,
  isShapeFill,
  newShapeFill,
  pathDistance,
  pathLength,
  pointHandleIndex,
  pointInPolygon,
  toXY,
  tracePath,
} from './shapes-shared'
import type { DraftContext, DrawingToolModule, HandleRole } from './types'

/** How close (px) a press must land to the first point to close the shape. */
export const POLYLINE_CLOSE_RADIUS = 8

/** The vertices placed so far: all but the last, which follows the pointer. */
function placed(draft: PolylineDrawing): number {
  return draft.points.length - 1
}

/** Whether the point following the pointer has moved off the last one placed. */
function lastSegmentHasSize(draft: PolylineDrawing, context: DraftContext): boolean {
  return context.hasSize(draft)
}

export const polylineTool: DrawingToolModule<PolylineDrawing> = {
  kind: 'polyline',
  label: 'Polyline',
  icon: '<path d="M5.99 16.56L8.01 8.44M10.24 7.49L13.76 9.51M16.2 12.37L17.8 16.63"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="8.5" cy="6.5" r="2"/><circle cx="15.5" cy="10.5" r="2"/><circle cx="18.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'polyline', points: [point, { ...point }], closed: false, ...newShapeFill(false) }
  },

  // Open-ended: each press places a vertex and starts the next. Pressing the
  // first vertex again closes the shape and places it; a double-click or
  // Enter places it as it stands (finish); Escape drops it.
  draft: {
    initialStage: null,
    press(draft, stage, context) {
      const frame = context.frame
      if (frame && placed(draft) >= 3) {
        const first = toXY(frame, draft.points[0])
        const pressed = toXY(frame, draft.points[draft.points.length - 1])
        if (Math.hypot(pressed.x - first.x, pressed.y - first.y) <= POLYLINE_CLOSE_RADIUS) {
          draft.points.pop()
          draft.closed = true
          return { stage, commit: true }
        }
      }
      if (lastSegmentHasSize(draft, context)) draft.points.push({ ...draft.points[draft.points.length - 1] })
      return { stage, commit: false }
    },
    // A drag from the first press places its first segment, as a trend line's does.
    release(draft, stage, moved, context) {
      if (moved && lastSegmentHasSize(draft, context)) draft.points.push({ ...draft.points[draft.points.length - 1] })
      return stage
    },
    finish(draft, _stage, context) {
      draft.points.pop()
      const frame = context.frame
      return draft.points.length >= 2 && frame !== null && pathLength(frame, draft.points) >= 4
    },
  },

  updateDraft(drawing, point) {
    drawing.points[drawing.points.length - 1] = point
  },

  // Gates the last segment only: the vertices before it are placed.
  hasSize(drawing, frame) {
    const last = drawing.points[drawing.points.length - 1]
    const previous = drawing.points[drawing.points.length - 2]
    return previous !== undefined && pointsDistance(frame, previous, last) >= 4
  },

  render(ctx, frame, drawing) {
    tracePath(ctx, drawing.points.map((point) => toXY(frame, point)), drawing.closed)
    fillShape(ctx, drawing)
    ctx.lineJoin = 'round'
    ctx.stroke()
  },

  timeSpan(drawing) {
    return pathTimeSpan(drawing.points)
  },

  handles(drawing, frame) {
    return drawing.points.map((point, index) => ({ ...toXY(frame, point), role: `point-${index}` as HandleRole }))
  },

  dragHandle(drawing, _original, role, point) {
    const index = pointHandleIndex(role)
    if (index !== null && index < drawing.points.length) drawing.points[index] = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.points = original.points.map((point) => shiftPoint(point, deltaTime, deltaPrice))
  },

  hitTest(drawing, frame, x, y) {
    const points = drawing.points.map((point) => toXY(frame, point))
    return pathDistance(x, y, points, drawing.closed) <= LINE_HIT_RADIUS
      || (drawing.background && pointInPolygon(x, y, points))
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPointList(value.points, 2) && typeof value.closed === 'boolean' && isShapeFill(value)
  },

  // The usual Polyline: Border (with its style, in the toolbar too) and
  // Background. An open polyline's background fills it as if closed.
  settings: { style: borderAndBackgroundRows(['color', 'width', 'style']) },
}
