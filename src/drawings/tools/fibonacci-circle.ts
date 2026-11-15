import type { SurfaceFrame } from '../../surface/types'
import type { FibonacciCircleDrawing, FibonacciWedgeDrawing } from '../types'
import {
  applyFibonacciPatch,
  backgroundRows,
  beginLabels,
  coefficientText,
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
  visibleLevels,
} from './fibonacci-family'
import { defaultLevelsFor } from './fibonacci-shared'
import { dropInvalidFields, isBoolean, TREND_LINE_CHECKS } from './optional-fields'
import { LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance } from './shared'
import type { DrawingToolModule } from './types'

/**
 * The rings round a: the 100% ring passes through b, the rest are the level's
 * fraction of that radius. Radii are measured on screen, so the rings stay
 * round however the chart is scaled. A 0% ring would be a dot and is skipped.
 * The wedge's arcs are the same radii.
 */
export function fibonacciRings(drawing: FibonacciCircleDrawing | FibonacciWedgeDrawing, frame: SurfaceFrame) {
  const radius = pointsDistance(frame, drawing.a, drawing.b)
  return {
    cx: frame.timeToX(drawing.a.time),
    cy: frame.priceToY(drawing.a.price),
    radius,
    rings: visibleLevels(drawing)
      .filter((level) => level.value > 0)
      .map((level) => ({ level, r: radius * (level.value / 100) })),
  }
}

export const fibonacciCircleTool: DrawingToolModule<FibonacciCircleDrawing> = {
  kind: 'fibonacci-circle',
  label: 'Fibonacci Circle',
  icon: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'fibonacci-circle', a: point, b: { ...point }, ...newFibonacciFields('fibonacci-circle') }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const { cx, cy, rings } = fibonacciRings(drawing, frame)
    // Each ring's band runs out to the next ring.
    for (let index = 0; index < rings.length - 1 && drawing.fillsHidden !== true; index += 1) {
      const current = rings[index]
      if (current.level.fillOpacity <= 0) continue
      const next = rings[index + 1]
      ctx.globalAlpha = current.level.fillOpacity
      ctx.fillStyle = levelColor(drawing, current.level)
      ctx.beginPath()
      ctx.arc(cx, cy, next.r, 0, Math.PI * 2)
      ctx.arc(cx, cy, current.r, 0, Math.PI * 2, true)
      ctx.fill()
    }
    drawTrendLine(ctx, frame, drawing, [drawing.a, drawing.b])
    if (drawing.linesHidden === true) return
    ctx.globalAlpha = drawing.lineOpacity
    for (const ring of rings) {
      ctx.strokeStyle = levelColor(drawing, ring.level)
      ctx.beginPath()
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (drawing.showCoeffs === false) return
    ctx.save()
    beginLabels(ctx, drawing, 'center', 'bottom')
    for (const ring of rings) {
      drawLevelLabel(ctx, frame, coefficientText(ring.level.value, drawing.coeffsAsPercents === true), cx, cy - ring.r - 2, levelColor(drawing, ring.level))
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
    const distance = Math.hypot(x - cx, y - cy)
    const ringHit = drawing.linesHidden !== true && rings.some((ring) => Math.abs(distance - ring.r) <= LINE_HIT_RADIUS)
    return ringHit || pointSegmentDistance(x, y, cx, cy, frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price)) <= LINE_HIT_RADIUS
  },

  applyStylePatch: applyFibonacciPatch,

  isPersisted: isPersistedFibonacci,

  normalize(drawing) {
    return dropInvalidFields(drawing, { ...TREND_LINE_CHECKS, showCoeffs: isBoolean, coeffsAsPercents: isBoolean })
  },

  // The usual Fib circles.
  settings: {
    style: [
      levelsLineRow(['color', 'width']),
      trendLineRow(),
      { type: 'levels', id: 'levels', label: 'Levels', value: levelsField('levels', defaultLevelsFor('fibonacci-circle'), REFERENCE_LEVELS.circle) },
      oneColorRow(),
      ...backgroundRows<FibonacciCircleDrawing>(),
      showCoeffsRow(),
      { type: 'checkbox', id: 'coeffs-as-percents', label: 'Coeffs as percents', value: 'coeffsAsPercents' },
    ],
  },
}
