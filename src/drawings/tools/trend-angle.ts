import type { TrendAngleDrawing } from '../types'
import {
  drawLabelChip,
  dragTwoPoint,
  hitsLine,
  isTwoPointPersisted,
  lineSegment,
  moveTwoPoint,
  screenAngle,
  toScreen,
  twoPointHandles,
} from './line-shared'
import { dropInvalid, drawLineExtras, LINE_EXTRA_CHECKS, lineStyleRows, TREND_ANGLE_STAT_OPTIONS } from './line-settings'
import { drawSegment, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

/** The arc's radius: under half the line, between 16 and 34px. */
export function trendAngleRadius(length: number): number {
  return Math.min(34, Math.max(16, length * 0.45))
}

export const trendAngleTool: DrawingToolModule<TrendAngleDrawing> = {
  kind: 'trend-angle',
  label: 'Trend Angle',
  icon: '<g opacity="0.6"><path d="M7.5 18.5H20.5"/><path d="M13.5 18.5A8 8 0 0 0 11.16 12.84"/></g><path d="M6.91 17.09L16.09 7.91"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="17.5" cy="6.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'trend-angle', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    const seg = lineSegment(drawing, frame)
    drawSegment(ctx, seg.x1, seg.y1, seg.x2, seg.y2)

    // A dashed horizontal from a, towards b's side, and the arc from it to the line.
    const direction = b.x >= a.x ? 1 : -1
    const radius = trendAngleRadius(Math.hypot(b.x - a.x, b.y - a.y))
    const lineAngle = Math.atan2(b.y - a.y, b.x - a.x)
    const baseAngle = direction > 0 ? 0 : Math.PI
    // The short way round from the horizontal to the line (negative: anticlockwise on the canvas).
    const sweep = Math.atan2(Math.sin(lineAngle - baseAngle), Math.cos(lineAngle - baseAngle))
    ctx.save()
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    drawSegment(ctx, a.x, a.y, a.x + direction * radius, a.y)
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(a.x, a.y, radius, baseAngle, lineAngle, sweep < 0)
    ctx.stroke()
    ctx.restore()

    // The angle just outside the arc, on its bisector.
    const middle = baseAngle + sweep / 2
    drawLabelChip(
      ctx,
      `${screenAngle(a, b).toFixed(0)}°`,
      a.x + Math.cos(middle) * (radius + 14),
      a.y + Math.sin(middle) * (radius + 14),
      drawing.lineColor,
    )
    // The Style tab's extras: each is off on a new line.
    drawLineExtras(ctx, frame, drawing, context)
  },

  handles: twoPointHandles,

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  hitTest: hitsLine,

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, LINE_EXTRA_CHECKS)
  },

  // The usual Trend angle: no line ends, no Text tab, four stats.
  settings: {
    style: lineStyleRows<TrendAngleDrawing>({ ends: false, statOptions: TREND_ANGLE_STAT_OPTIONS }),
  },
}
