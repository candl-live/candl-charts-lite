import type { SurfaceFrame } from '../../surface/types'
import type { BrushDrawing } from '../types'
import { drawLineEnd } from './line-stats'
import { LINE_HIT_RADIUS, shiftPoint } from './shared'
import {
  applyShapeFillPatch,
  dropInvalid,
  fillShape,
  isLineEndValue,
  isPointList,
  pathTimeSpan,
  isShapeFill,
  newShapeFill,
  pathDistance,
  pathLength,
  pointBackFrom,
  pointHandleIndex,
  pointInPolygon,
  toXY,
  tracePath,
  type XY,
} from './shapes-shared'
import type { DrawingToolModule, HandleRole } from './types'

/** The most points one stroke keeps; past it the end just follows. */
export const BRUSH_MAX_POINTS = 400

/** The most smoothing a stroke takes. */
export const BRUSH_MAX_SMOOTH = 20

/** The stroke's smoothing, 0 to BRUSH_MAX_SMOOTH (absent or bad: 0). */
function smoothingOf(drawing: BrushDrawing): number {
  const smooth = drawing.smooth
  return typeof smooth === 'number' && Number.isFinite(smooth) ? Math.max(0, Math.min(BRUSH_MAX_SMOOTH, Math.round(smooth))) : 0
}

/**
 * The stroke smoothed: each point moved to the average of the points up to
 * `radius` either side of it (fewer near the ends, whose own points stay put,
 * so it still starts and ends where it was drawn). 0: the points as they are.
 */
export function smoothStroke(points: readonly XY[], radius: number): XY[] {
  if (radius <= 0 || points.length < 3) return points.slice()
  const last = points.length - 1
  return points.map((point, index) => {
    if (index === 0 || index === last) return { ...point }
    // A window that stays inside the stroke and centred on the point.
    const reach = Math.min(radius, index, last - index)
    let x = 0
    let y = 0
    for (let offset = -reach; offset <= reach; offset += 1) {
      x += points[index + offset].x
      y += points[index + offset].y
    }
    const count = reach * 2 + 1
    return { x: x / count, y: y / count }
  })
}

/** The stroke on screen, smoothed as the drawing asks. */
export function brushPath(drawing: BrushDrawing, frame: SurfaceFrame): XY[] {
  return smoothStroke(drawing.points.map((point) => toXY(frame, point)), smoothingOf(drawing))
}

export const brushTool: DrawingToolModule<BrushDrawing> = {
  kind: 'brush',
  label: 'Brush',
  icon: '<path d="M20.5 3.5L13.9 10.1"/><path d="M12 8.9L15.1 12 13.4 13.7 10.3 10.6Z"/><path d="M10.3 10.6C7.6 12.2 7.6 15.9 4.5 19.5 9 19.4 12.7 17.5 13.4 13.7"/>',
  // Drawn while the pointer is held; the layer thins the points it passes.
  placement: 'stroke',

  create(base, point) {
    return { ...base, kind: 'brush', points: [point], ...newShapeFill(false) }
  },

  updateDraft(drawing, point) {
    if (drawing.points.length < BRUSH_MAX_POINTS) drawing.points.push(point)
    else drawing.points[drawing.points.length - 1] = point
  },

  // A click without travel would leave a dot nothing could pick again.
  hasSize(drawing, frame) {
    return drawing.points.length >= 2 && pathLength(frame, drawing.points) >= 4
  },

  render(ctx, frame, drawing) {
    const points = brushPath(drawing, frame)
    tracePath(ctx, points, false)
    fillShape(ctx, drawing)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
    // Arrowheads, aimed along the stroke's last stretch at each end.
    if (drawing.leftEnd === 'arrow' || drawing.rightEnd === 'arrow') {
      const reach = 6 + drawing.lineWidth * 2
      const first = pointBackFrom(points, true, reach)
      const last = pointBackFrom(points, false, reach)
      if (first) drawLineEnd(ctx, drawing.leftEnd, first, points[0], drawing.lineColor, drawing.lineWidth)
      if (last) drawLineEnd(ctx, drawing.rightEnd, last, points[points.length - 1], drawing.lineColor, drawing.lineWidth)
    }
  },

  // Its two ends only: a handle per point would bury the stroke.
  timeSpan(drawing) {
    return pathTimeSpan(drawing.points)
  },

  handles(drawing, frame) {
    const last = drawing.points.length - 1
    return [0, last].map((index) => ({ ...toXY(frame, drawing.points[index]), role: `point-${index}` as HandleRole }))
  },

  dragHandle(drawing, _original, role, point) {
    const index = pointHandleIndex(role)
    if (index !== null && index < drawing.points.length) drawing.points[index] = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.points = original.points.map((point) => shiftPoint(point, deltaTime, deltaPrice))
  },

  hitTest(drawing, frame, x, y) {
    const points = brushPath(drawing, frame)
    return pathDistance(x, y, points, false) <= LINE_HIT_RADIUS
      || (drawing.background && pointInPolygon(x, y, points))
  },

  applyStylePatch(drawing, patch) {
    applyShapeFillPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPointList(value.points, 2, BRUSH_MAX_POINTS) && isShapeFill(value)
  },

  normalize(drawing) {
    return dropInvalid(drawing, {
      leftEnd: isLineEndValue,
      rightEnd: isLineEndValue,
      smooth: (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= BRUSH_MAX_SMOOTH,
    })
  },

  // The usual Brush: Line (with its ends and smoothing) and Background;
  // tabs Style and Visibility (no Coordinates: a stroke is hundreds of
  // points). Its toolbar has the line's colour and width only.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: 'rightEnd' }, toolbar: ['color', 'width'] },
      { type: 'number', id: 'smooth', label: 'Smoothing', value: 'smooth', min: 0, max: BRUSH_MAX_SMOOTH, step: 1, default: 0 },
      { type: 'fill', id: 'background', label: 'Background', toggle: 'background', toolbar: false },
    ],
    coordinates: false,
  },
}
