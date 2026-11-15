import type { SurfaceFrame } from '../../surface/types'
import type { ArrowLineDrawing, LineEnd } from '../types'
import { drawLineText } from './drawing-text'
import { drawLineStats, drawMiddlePoint, drawPriceTag, LINE_STAT_OPTIONS, priceText } from './line-stats'
import { EXTEND_OPTIONS, extendField, TEXT_H_OPTIONS, textTabRows } from './settings-kit'
import { drawSegment, extendedSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, shiftPoint } from './shared'
import { dropInvalid, LINE_EXTRA_CHECKS, pointInPolygon, TEXT_FIELD_CHECKS, toXY, tracePath, type XY } from './shapes-shared'
import type { DrawingToolModule, SettingsField } from './types'

/** Half the arrowhead's opening, in radians (about 24°, as the classic version drew it). */
const HEAD_SPREAD = 0.42

/** The head's length on screen: it grows with the line, as the classic version's did. */
export function arrowHeadSize(lineWidth: number): number {
  return 6 + Math.max(1, lineWidth) * 3
}

/** The shaft (stopping short of the tip, so it doesn't poke through) and the
 *  head's three corners, tip first. Null while a and b coincide on screen. */
export function arrowGeometry(start: XY, tip: XY, lineWidth: number): { shaftEnd: XY; head: [XY, XY, XY] } | null {
  const dx = tip.x - start.x
  const dy = tip.y - start.y
  const length = Math.hypot(dx, dy)
  if (length < 1) return null
  const size = arrowHeadSize(lineWidth)
  const angle = Math.atan2(dy, dx)
  const inset = Math.min(size * 0.7, length)
  return {
    shaftEnd: { x: tip.x - (dx / length) * inset, y: tip.y - (dy / length) * inset },
    head: [
      tip,
      { x: tip.x - size * Math.cos(angle - HEAD_SPREAD), y: tip.y - size * Math.sin(angle - HEAD_SPREAD) },
      { x: tip.x - size * Math.cos(angle + HEAD_SPREAD), y: tip.y - size * Math.sin(angle + HEAD_SPREAD) },
    ],
  }
}

/** How the b end is drawn: an arrow unless set otherwise (it's the Arrow tool). */
export function arrowRightEnd(drawing: ArrowLineDrawing): LineEnd {
  return drawing.rightEnd ?? 'arrow'
}

const RIGHT_END: SettingsField<ArrowLineDrawing, LineEnd> = {
  get: arrowRightEnd,
  set: (drawing, value) => { drawing.rightEnd = value },
}

/**
 * The arrow on screen: the line a→b, run on to the plot's edge where it's
 * extended (left and right on screen, as a trend line's), and a head at each
 * end that has one. The heads stay on a and b; an extension runs on past them.
 */
export function arrowLayout(drawing: ArrowLineDrawing, frame: SurfaceFrame) {
  const start = toXY(frame, drawing.a)
  const tip = toXY(frame, drawing.b)
  const right = arrowRightEnd(drawing) === 'arrow' ? arrowGeometry(start, tip, drawing.lineWidth) : null
  const left = drawing.leftEnd === 'arrow' ? arrowGeometry(tip, start, drawing.lineWidth) : null
  const seg = extendedSegment(start.x, start.y, tip.x, tip.y, drawing.extendLeft === true, drawing.extendRight === true, frame.plotWidth)
  // The extended segment runs left to right on screen; pair its ends with a and b.
  const [leftmost, rightmost] = start.x <= tip.x ? [start, tip] : [tip, start]
  const runs: Array<{ from: XY; to: XY }> = []
  for (const [anchor, x, y] of [[leftmost, seg.x1, seg.y1], [rightmost, seg.x2, seg.y2]] as const) {
    if (Math.hypot(x - anchor.x, y - anchor.y) > 0.5) runs.push({ from: anchor, to: { x, y } })
  }
  return { start, tip, left, right, runs, length: Math.hypot(tip.x - start.x, tip.y - start.y) }
}

// Its kind isn't 'arrow': that's the pointer tool.
export const arrowLineTool: DrawingToolModule<ArrowLineDrawing> = {
  kind: 'arrow-line',
  label: 'Arrow',
  icon: '<path d="M6.91 17.09L19.5 4.5M19.7 4.3L18.58 9.17M19.7 4.3L14.83 5.42"/><circle cx="5.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'arrow-line', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const { start, tip, left, right, runs, length } = arrowLayout(drawing, frame)
    if (length < 1) return
    ctx.lineCap = 'round'
    const from = left?.shaftEnd ?? start
    const to = right?.shaftEnd ?? tip
    drawSegment(ctx, from.x, from.y, to.x, to.y)
    for (const run of runs) drawSegment(ctx, run.from.x, run.from.y, run.to.x, run.to.y)
    if (left || right) ctx.fillStyle = drawing.lineColor
    for (const head of [right, left]) {
      if (!head) continue
      tracePath(ctx, head.head, true)
      ctx.fill()
    }
    // The trend line's extras; each is off on a new arrow.
    const color = drawing.lineColor
    if (drawing.middlePoint === true) drawMiddlePoint(ctx, start, tip, color)
    if (drawing.priceLabels === true) {
      drawPriceTag(ctx, priceText(drawing.a.price, context.precision), start.x, start.y, color, start.y > tip.y)
      drawPriceTag(ctx, priceText(drawing.b.price, context.precision), tip.x, tip.y, color, tip.y >= start.y)
    }
    const stats = Array.isArray(drawing.stats) ? drawing.stats : []
    if (stats.length > 0 && (drawing.alwaysShowStats === true || context.isSelected() || context.isHovered())) {
      drawLineStats(ctx, frame, drawing.a, drawing.b, context.precision, stats, drawing.statsPosition ?? 'right', color)
    }
    drawLineText(ctx, start.x, start.y, tip.x, tip.y, drawing)
  },

  handles(drawing, frame) {
    return [
      { ...toXY(frame, drawing.a), role: 'a' },
      { ...toXY(frame, drawing.b), role: 'b' },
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
    const { start, tip, left, right, runs } = arrowLayout(drawing, frame)
    if (pointSegmentDistance(x, y, start.x, start.y, tip.x, tip.y) <= LINE_HIT_RADIUS) return true
    if (runs.some((run) => pointSegmentDistance(x, y, run.from.x, run.from.y, run.to.x, run.to.y) <= LINE_HIT_RADIUS)) return true
    return [right, left].some((head) => head !== null && pointInPolygon(x, y, head.head))
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  normalize(drawing) {
    return dropInvalid(drawing, { ...LINE_EXTRA_CHECKS, ...TEXT_FIELD_CHECKS })
  },

  // The usual Arrow shares the Trendline dialog: Line (with its ends; the
  // right one an arrow by default), Extend, Middle point, Price labels and
  // Stats, and a Text tab. Toolbar: line colour, text colour, width, style.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: RIGHT_END } },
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
