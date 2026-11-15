import type { FibonacciWedgeDrawing } from '../types'
import { fibonacciRings } from './fibonacci-circle'
import {
  applyFibonacciPatch,
  backgroundRows,
  beginLabels,
  drawLevelLabel,
  drawTrendLine,
  levelsField,
  levelsLineRow,
  oneColorRow,
  showCoeffsRow,
  trendLineRow,
  REFERENCE_LEVELS,
  isPersistedFibonacci,
  levelColor,
  movePoints,
  newFibonacciFields,
  pointHandles,
} from './fibonacci-family'
import { defaultLevelsFor, formatFibRatio } from './fibonacci-shared'
import { dropInvalidFields, isBoolean, TREND_LINE_CHECKS } from './optional-fields'
import { LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance } from './shared'
import type { DrawingToolModule } from './types'

/** Whether `angle` is within a quarter turn of `facing` (the half the arcs open toward). */
export function withinHalf(angle: number, facing: number): boolean {
  let delta = Math.abs(angle - facing) % (Math.PI * 2)
  if (delta > Math.PI) delta = Math.PI * 2 - delta
  return delta <= Math.PI / 2
}

/**
 * Half-circle arcs round a, opening toward b, at the circles' radii (the 100%
 * arc through b), each labelled where it crosses the a→b line.
 */
export const fibonacciWedgeTool: DrawingToolModule<FibonacciWedgeDrawing> = {
  kind: 'fibonacci-wedge',
  label: 'Fibonacci Wedge',
  icon: '<g opacity="0.6"><path d="M15 18.5A9.5 9.5 0 0 0 5.5 9"/><path d="M11 18.5A5.5 5.5 0 0 0 5.5 13"/></g><path d="M7.5 18.5H20.5M5.5 16.5V3.5"/><path d="M20.5 18.5A15 15 0 0 0 5.5 3.5"/><circle cx="5.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'fibonacci-wedge', a: point, b: { ...point }, ...newFibonacciFields('fibonacci-wedge') }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const { cx, cy, rings } = fibonacciRings(drawing, frame)
    const facing = Math.atan2(frame.priceToY(drawing.b.price) - cy, frame.timeToX(drawing.b.time) - cx)
    const start = facing - Math.PI / 2
    const end = facing + Math.PI / 2
    for (let index = 0; index < rings.length - 1 && drawing.fillsHidden !== true; index += 1) {
      const current = rings[index]
      if (current.level.fillOpacity <= 0) continue
      const next = rings[index + 1]
      ctx.globalAlpha = current.level.fillOpacity
      ctx.fillStyle = levelColor(drawing, current.level)
      ctx.beginPath()
      ctx.arc(cx, cy, next.r, start, end)
      ctx.arc(cx, cy, current.r, end, start, true)
      ctx.closePath()
      ctx.fill()
    }
    drawTrendLine(ctx, frame, drawing, [drawing.a, drawing.b])
    if (drawing.linesHidden === true) return
    ctx.globalAlpha = drawing.lineOpacity
    for (const ring of rings) {
      ctx.strokeStyle = levelColor(drawing, ring.level)
      ctx.beginPath()
      ctx.arc(cx, cy, ring.r, start, end)
      ctx.stroke()
    }
    if (drawing.showCoeffs === false) return
    ctx.save()
    beginLabels(ctx, drawing, 'center', 'middle')
    for (const ring of rings) {
      const x = cx + Math.cos(facing) * ring.r
      const y = cy + Math.sin(facing) * ring.r
      drawLevelLabel(ctx, frame, formatFibRatio(ring.level.value), x, y, levelColor(drawing, ring.level))
    }
    ctx.restore()
  },

  handles(drawing, frame) {
    return pointHandles(frame, drawing)
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move: movePoints,

  hitTest(drawing, frame, x, y) {
    const { cx, cy, rings } = fibonacciRings(drawing, frame)
    const bx = frame.timeToX(drawing.b.time)
    const by = frame.priceToY(drawing.b.price)
    if (pointSegmentDistance(x, y, cx, cy, bx, by) <= LINE_HIT_RADIUS) return true
    if (drawing.linesHidden === true || !withinHalf(Math.atan2(y - cy, x - cx), Math.atan2(by - cy, bx - cx))) return false
    const distance = Math.hypot(x - cx, y - cy)
    return rings.some((ring) => Math.abs(distance - ring.r) <= LINE_HIT_RADIUS)
  },

  applyStylePatch: applyFibonacciPatch,

  isPersisted: isPersistedFibonacci,

  normalize(drawing) {
    return dropInvalidFields(drawing, { ...TREND_LINE_CHECKS, showCoeffs: isBoolean })
  },

  // The usual Fib wedge.
  settings: {
    style: [
      levelsLineRow(['color', 'width']),
      trendLineRow(),
      { type: 'levels', id: 'levels', label: 'Levels', value: levelsField('levels', defaultLevelsFor('fibonacci-wedge'), REFERENCE_LEVELS.wedge) },
      oneColorRow(),
      ...backgroundRows<FibonacciWedgeDrawing>(),
      showCoeffsRow(),
    ],
  },
}
