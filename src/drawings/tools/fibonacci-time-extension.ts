import type { SurfaceFrame } from '../../surface/types'
import type { FibonacciTimeExtensionDrawing, TextHAlign, TextVAlign } from '../types'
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
  visibleLevels,
} from './fibonacci-family'
import { defaultLevelsFor, formatFibExtensionLevel } from './fibonacci-shared'
import { dropInvalidFields, isBoolean, isHAlign, isVAlign, TREND_LINE_CHECKS } from './optional-fields'
import { TEXT_H_OPTIONS, TEXT_V_OPTIONS } from './settings-kit'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, setLineStyle } from './shared'
import type { DrawingToolModule, SettingsField } from './types'

/** Where a vertical's label sits (absent: right of the line, at the bottom). */
export function timeExtensionLabelPlacement(drawing: FibonacciTimeExtensionDrawing, frame: SurfaceFrame, x: number) {
  const horizontal = drawing.horzLabelsAlign ?? 'right'
  const vertical = drawing.vertLabelsAlign ?? 'bottom'
  return {
    x: horizontal === 'left' ? x - 3 : horizontal === 'right' ? x + 3 : x,
    y: vertical === 'top' ? 3 : vertical === 'bottom' ? frame.plotHeight - 3 : frame.plotHeight / 2,
    align: (horizontal === 'left' ? 'right' : horizontal === 'right' ? 'left' : 'center') as CanvasTextAlign,
    baseline: (vertical === 'top' ? 'top' : vertical === 'bottom' ? 'bottom' : 'middle') as CanvasTextBaseline,
  }
}

function alignField<K extends 'horzLabelsAlign' | 'vertLabelsAlign'>(key: K): SettingsField<FibonacciTimeExtensionDrawing, string> {
  return {
    get: (drawing) => drawing[key],
    set: (drawing, value) => { (drawing as { [P in K]?: TextHAlign | TextVAlign })[key] = value as TextHAlign & TextVAlign },
  }
}

/** The time of each level's vertical: c plus the level's ratio of the a→b time span. */
export function timeExtensionTimes(drawing: FibonacciTimeExtensionDrawing) {
  const span = drawing.b.time - drawing.a.time
  return visibleLevels(drawing).map((level) => ({ level, time: drawing.c.time + span * (level.value / 100) }))
}

function timeExtensionLines(drawing: FibonacciTimeExtensionDrawing, frame: SurfaceFrame) {
  return timeExtensionTimes(drawing).map((entry) => ({ ...entry, x: frame.timeToX(entry.time) }))
}

/** The second stage of placement: the b→c leg is long enough to keep. */
function hasProjectionLeg(drawing: FibonacciTimeExtensionDrawing, frame: SurfaceFrame | null): boolean {
  return !!frame && pointsDistance(frame, drawing.b, drawing.c) >= 4
}

/**
 * Trend-based Fibonacci time: the a→b swing's duration, projected forward
 * from c at each level's ratio, as full-height verticals with bands between.
 */
export const fibonacciTimeExtensionTool: DrawingToolModule<FibonacciTimeExtensionDrawing> = {
  kind: 'fibonacci-time-extension',
  label: 'Fibonacci Time Extension',
  icon: '<g opacity="0.6"><path d="M13.5 4.5V12.5M13.5 16.5V19.5M17.5 4.5V19.5M20.5 4.5V19.5"/></g><path d="M6.39 16.71L9.61 10.29M11.39 10.29L12.61 12.71"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="10.5" cy="8.5" r="2"/><circle cx="13.5" cy="14.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'fibonacci-time-extension',
      a: point,
      b: { ...point },
      c: { ...point },
      ...newFibonacciFields('fibonacci-time-extension', 0.08),
    }
  },

  // As the extension: the measured move a→b first (a drag, or two presses), then a press for c.
  draft: {
    initialStage: 'trend',
    press(draft, stage, context) {
      if (stage === 'trend') {
        if (!context.hasSize(draft)) return { stage, commit: false }
        draft.c = { ...draft.b }
        return { stage: 'projection', commit: false }
      }
      return { stage, commit: hasProjectionLeg(draft, context.frame) }
    },
    release(draft, stage, moved, context) {
      if (stage === 'trend' && moved && context.hasSize(draft)) {
        draft.c = { ...draft.b }
        return 'projection'
      }
      return stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'projection') drawing.c = point
    else {
      drawing.b = point
      drawing.c = { ...point }
    }
  },

  // While a→b is being drawn there's nothing to project from yet: just that leg.
  renderDraft(ctx, frame, drawing, stage) {
    if (stage !== 'trend') return false
    ctx.save()
    ctx.globalAlpha = drawing.lineOpacity
    ctx.strokeStyle = drawing.lineColor
    ctx.lineWidth = drawing.lineWidth
    setLineStyle(ctx, drawing.lineStyle)
    drawSegment(
      ctx,
      frame.timeToX(drawing.a.time), frame.priceToY(drawing.a.price),
      frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price),
    )
    ctx.restore()
    return true
  },

  hasSize(drawing, frame) {
    // The unit is a duration: a purely vertical a→b has none.
    return Math.abs(frame.timeToX(drawing.b.time) - frame.timeToX(drawing.a.time)) >= 4
  },

  render(ctx, frame, drawing) {
    const lines = timeExtensionLines(drawing, frame)
    for (let index = 0; index < lines.length - 1 && drawing.fillsHidden !== true; index += 1) {
      const current = lines[index]
      if (current.level.fillOpacity <= 0) continue
      const next = lines[index + 1]
      ctx.globalAlpha = current.level.fillOpacity
      ctx.fillStyle = levelColor(drawing, current.level)
      ctx.fillRect(Math.min(current.x, next.x), 0, Math.max(1, Math.abs(next.x - current.x)), frame.plotHeight)
    }
    drawTrendLine(ctx, frame, drawing, [drawing.a, drawing.b, drawing.c])
    if (drawing.linesHidden === true) return
    ctx.globalAlpha = drawing.lineOpacity
    for (const line of lines) {
      if (line.x < -4 || line.x > frame.plotWidth + 4) continue
      ctx.strokeStyle = levelColor(drawing, line.level)
      drawSegment(ctx, line.x, 0, line.x, frame.plotHeight)
    }
    if (drawing.showCoeffs === false) return
    const placement = (x: number) => timeExtensionLabelPlacement(drawing, frame, x)
    ctx.save()
    beginLabels(ctx, drawing, placement(0).align, placement(0).baseline)
    for (const line of lines) {
      if (line.x < -4 || line.x > frame.plotWidth + 4) continue
      const at = placement(line.x)
      drawLevelLabel(ctx, frame, formatFibExtensionLevel(line.level.value), at.x, at.y, levelColor(drawing, line.level))
    }
    ctx.restore()
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
      { x: frame.timeToX(drawing.c.time), y: frame.priceToY(drawing.c.price), role: 'c' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
    else if (role === 'c') drawing.c = point
  },

  move: movePoints,

  hitTest(drawing, frame, x, y) {
    const lineHit = drawing.linesHidden !== true
      && timeExtensionLines(drawing, frame).some((line) => Math.abs(line.x - x) <= LINE_HIT_RADIUS)
    const point = (p: FibonacciTimeExtensionDrawing['a']) => ({ x: frame.timeToX(p.time), y: frame.priceToY(p.price) })
    const a = point(drawing.a)
    const b = point(drawing.b)
    const c = point(drawing.c)
    const constructionHit = Math.min(
      pointSegmentDistance(x, y, a.x, a.y, b.x, b.y),
      pointSegmentDistance(x, y, b.x, b.y, c.x, c.y),
    ) <= LINE_HIT_RADIUS
    return lineHit || constructionHit
  },

  applyStylePatch: applyFibonacciPatch,

  isPersisted(value) {
    return isPersistedFibonacci(value) && isPoint(value.c)
  },

  normalize(drawing) {
    return dropInvalidFields(drawing, { ...TREND_LINE_CHECKS, showCoeffs: isBoolean, horzLabelsAlign: isHAlign, vertLabelsAlign: isVAlign })
  },

  // The usual Trend-based fib time.
  settings: {
    style: [
      levelsLineRow(['color', 'width']),
      trendLineRow(),
      { type: 'levels', id: 'levels', label: 'Levels', value: levelsField('levels', defaultLevelsFor('fibonacci-time-extension'), REFERENCE_LEVELS.timeExtension) },
      oneColorRow(),
      ...backgroundRows<FibonacciTimeExtensionDrawing>(),
      showCoeffsRow(),
      { type: 'select', id: 'labels-horizontal', label: 'Labels', value: alignField('horzLabelsAlign'), options: TEXT_H_OPTIONS, default: 'right' },
      { type: 'select', id: 'labels-vertical', label: 'Labels vertical', value: alignField('vertLabelsAlign'), options: TEXT_V_OPTIONS, default: 'bottom' },
    ],
  },
}
