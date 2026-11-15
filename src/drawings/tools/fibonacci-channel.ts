import { formatPrice } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { FibonacciChannelDrawing, TextHAlign, TextVAlign } from '../types'
import {
  applyFibonacciPatch,
  backgroundRows,
  beginLabels,
  coefficientText,
  fibLabelFont,
  LABEL_SIZE_OPTIONS,
  levelsField,
  levelsLineRow,
  oneColorRow,
  showCoeffsRow,
  REFERENCE_LEVELS,
  drawLevelLabel,
  isPersistedFibonacci,
  levelColor,
  movePoints,
  newFibonacciFields,
  visibleLevels,
} from './fibonacci-family'
import { defaultLevelsFor } from './fibonacci-shared'
import { dropInvalidFields, type FieldCheck, inRange, isBoolean, isHAlign, isVAlign } from './optional-fields'
import { EXTEND_OPTIONS, extendField, TEXT_H_OPTIONS, TEXT_V_OPTIONS } from './settings-kit'
import {
  applyExtendPatch,
  drawSegment,
  extendedSegment,
  LINE_HIT_RADIUS,
  pointsDistance,
  pointSegmentDistance,
  priceOnLineAtTime,
} from './shared'
import type { DrawingToolModule, SettingsField } from './types'

/**
 * Every level line: the a→b baseline (extended as asked) carried up or down
 * by the level's fraction of the channel width, in price. `price` is the
 * line's price at the right end of the a–b span, where its label sits.
 */
export function fibonacciChannelLines(drawing: FibonacciChannelDrawing, frame: SurfaceFrame) {
  const ax = frame.timeToX(drawing.a.time)
  const bx = frame.timeToX(drawing.b.time)
  const base = extendedSegment(
    ax, frame.priceToY(drawing.a.price), bx, frame.priceToY(drawing.b.price),
    drawing.extendLeft === true, drawing.extendRight === true, frame.plotWidth,
  )
  const leftTime = frame.xToTime(base.x1)
  const rightTime = frame.xToTime(base.x2)
  const labelTime = bx >= ax ? drawing.b.time : drawing.a.time
  return visibleLevels(drawing).map((level) => {
    const offset = drawing.offsetPrice * (level.value / 100)
    const price = priceOnLineAtTime(drawing.a, drawing.b, labelTime) + offset
    return {
      level,
      price,
      x1: base.x1,
      y1: frame.priceToY(priceOnLineAtTime(drawing.a, drawing.b, leftTime) + offset),
      x2: base.x2,
      y2: frame.priceToY(priceOnLineAtTime(drawing.a, drawing.b, rightTime) + offset),
      labelX: Math.max(ax, bx),
      labelY: frame.priceToY(price),
    }
  })
}

/** Where a level's label sits: along its line at the a–b span's left end,
 *  middle or right end (absent: right, beyond b), and above, on or below it
 *  (absent: above). */
export function channelLabelPlacement(
  drawing: FibonacciChannelDrawing, frame: SurfaceFrame, offset: number,
): { x: number; y: number; align: CanvasTextAlign; baseline: CanvasTextBaseline; price: number } {
  const horizontal = drawing.horzLabelsAlign ?? 'right'
  const vertical = drawing.vertLabelsAlign ?? 'top'
  const ax = frame.timeToX(drawing.a.time)
  const bx = frame.timeToX(drawing.b.time)
  const [leftTime, rightTime] = bx >= ax ? [drawing.a.time, drawing.b.time] : [drawing.b.time, drawing.a.time]
  const time = horizontal === 'left' ? leftTime : horizontal === 'right' ? rightTime : (leftTime + rightTime) / 2
  const price = priceOnLineAtTime(drawing.a, drawing.b, time) + offset
  const lineY = frame.priceToY(price)
  const x = horizontal === 'left' ? Math.min(ax, bx) - 4 : horizontal === 'right' ? Math.max(ax, bx) + 4 : (ax + bx) / 2
  const y = vertical === 'top' ? lineY - 3 : vertical === 'bottom' ? lineY + 3 : lineY
  return {
    x, y, price,
    align: horizontal === 'left' ? 'right' : horizontal === 'right' ? 'left' : 'center',
    baseline: vertical === 'top' ? 'bottom' : vertical === 'bottom' ? 'top' : 'middle',
  }
}

/** A level's label text: its coefficient (as a value or percent) and its price, as shown. */
export function channelLabelText(drawing: FibonacciChannelDrawing, value: number, price: string): string {
  const parts: string[] = []
  if (drawing.showCoeffs !== false) parts.push(coefficientText(value, drawing.coeffsAsPercents === true))
  if (drawing.showPrices !== false) parts.push(price)
  return parts.join('  ')
}

/** The 100% line's midpoint: the handle that sets the channel's width. */
function widthHandle(drawing: FibonacciChannelDrawing, frame: SurfaceFrame) {
  const time = (drawing.a.time + drawing.b.time) / 2
  return { x: frame.timeToX(time), y: frame.priceToY((drawing.a.price + drawing.b.price) / 2 + drawing.offsetPrice) }
}

function pointInPolygon(x: number, y: number, points: readonly { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]
    const b = points[j]
    if (((a.y > y) !== (b.y > y)) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1) + a.x) inside = !inside
  }
  return inside
}

export const fibonacciChannelTool: DrawingToolModule<FibonacciChannelDrawing> = {
  kind: 'fibonacci-channel',
  label: 'Fibonacci Channel',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="5.5,14.7 18.5,9.7 18.5,7.3 5.5,12.3"/></g><path d="M5.5 14.7L18.5 9.7M5.5 12.3L18.5 7.3M5.5 8.5L18.5 3.5M7.37 17.78L16.63 14.22"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="13.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'fibonacci-channel',
      a: point,
      b: { ...point },
      offsetPrice: 0,
      ...newFibonacciFields('fibonacci-channel'),
    }
  },

  // As the parallel channel: the baseline first (a drag, or two presses), then a press for the width.
  draft: {
    initialStage: 'baseline',
    press(draft, stage, context) {
      if (stage === 'baseline') return { stage: context.hasSize(draft) ? 'width' : stage, commit: false }
      const frame = context.frame
      const wide = !!frame && Math.abs(
        frame.priceToY(draft.a.price + draft.offsetPrice) - frame.priceToY(draft.a.price),
      ) >= 4
      return { stage, commit: wide && context.hasSize(draft) }
    },
    release(draft, stage, moved, context) {
      return stage === 'baseline' && moved && context.hasSize(draft) ? 'width' : stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'width') drawing.offsetPrice = point.price - priceOnLineAtTime(drawing.a, drawing.b, point.time)
    else drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const lines = fibonacciChannelLines(drawing, frame)
    for (let index = 0; index < lines.length - 1 && drawing.fillsHidden !== true; index += 1) {
      const current = lines[index]
      if (current.level.fillOpacity <= 0) continue
      const next = lines[index + 1]
      ctx.globalAlpha = current.level.fillOpacity
      ctx.fillStyle = levelColor(drawing, current.level)
      ctx.beginPath()
      ctx.moveTo(current.x1, current.y1)
      ctx.lineTo(current.x2, current.y2)
      ctx.lineTo(next.x2, next.y2)
      ctx.lineTo(next.x1, next.y1)
      ctx.closePath()
      ctx.fill()
    }
    if (drawing.linesHidden === true) return
    ctx.globalAlpha = drawing.lineOpacity
    for (const line of lines) {
      ctx.strokeStyle = levelColor(drawing, line.level)
      drawSegment(ctx, line.x1, line.y1, line.x2, line.y2)
    }
    if (drawing.showCoeffs === false && drawing.showPrices === false) return
    const size = drawing.labelFontSize ?? 11
    const placements = lines.map((line) => channelLabelPlacement(drawing, frame, drawing.offsetPrice * (line.level.value / 100)))
    ctx.save()
    beginLabels(ctx, drawing, placements[0]?.align ?? 'left', placements[0]?.baseline ?? 'bottom', fibLabelFont(size))
    lines.forEach((line, index) => {
      const at = placements[index]
      const text = channelLabelText(drawing, line.level.value, formatPrice(at.price, context.precision))
      drawLevelLabel(ctx, frame, text, at.x, at.y, levelColor(drawing, line.level))
    })
    ctx.restore()
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
      { ...widthHandle(drawing, frame), role: 'c' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
    else if (role === 'c') drawing.offsetPrice = point.price - (drawing.a.price + drawing.b.price) / 2
  },

  move: movePoints,

  hitTest(drawing, frame, x, y) {
    const lines = fibonacciChannelLines(drawing, frame)
    if (lines.some((line) => pointSegmentDistance(x, y, line.x1, line.y1, line.x2, line.y2) <= LINE_HIT_RADIUS)) return true
    if (lines.length < 2) return false
    const first = lines[0]
    const last = lines[lines.length - 1]
    return pointInPolygon(x, y, [
      { x: first.x1, y: first.y1 }, { x: first.x2, y: first.y2 }, { x: last.x2, y: last.y2 }, { x: last.x1, y: last.y1 },
    ])
  },

  applyStylePatch(drawing, patch) {
    applyFibonacciPatch(drawing, patch)
    applyExtendPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPersistedFibonacci(value)
      && typeof value.offsetPrice === 'number'
      && Number.isFinite(value.offsetPrice)
  },

  normalize(drawing) {
    return dropInvalidFields(drawing, CHANNEL_CHECKS)
  },

  // The usual Fib channel.
  settings: {
    style: [
      levelsLineRow(['color']),
      { type: 'levels', id: 'levels', label: 'Levels', value: levelsField('levels', defaultLevelsFor('fibonacci-channel'), REFERENCE_LEVELS.channel) },
      { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
      oneColorRow(),
      ...backgroundRows<FibonacciChannelDrawing>(),
      { type: 'checkbox', id: 'show-prices', label: 'Prices', value: defaultOn('showPrices') },
      showCoeffsRow(),
      {
        type: 'select',
        id: 'coeffs-as-percents',
        label: 'Levels as',
        value: { get: (drawing) => drawing.coeffsAsPercents === true ? 'percents' : 'values', set: (drawing, value) => { drawing.coeffsAsPercents = value === 'percents' } },
        options: [{ value: 'values', label: 'Values' }, { value: 'percents', label: 'Percents' }],
      },
      { type: 'select', id: 'labels-horizontal', label: 'Labels', value: alignField('horzLabelsAlign'), options: TEXT_H_OPTIONS, default: 'right' },
      { type: 'select', id: 'labels-vertical', label: 'Labels vertical', value: alignField('vertLabelsAlign'), options: TEXT_V_OPTIONS, default: 'top' },
      { type: 'select', id: 'font-size', label: 'Font size', value: 'labelFontSize', options: LABEL_SIZE_OPTIONS, default: 11 },
    ],
    coordinates: {
      // a, b, and the 100% line's price at the middle of the span (its width).
      get: (drawing) => [
        { ...drawing.a },
        { ...drawing.b },
        { price: (drawing.a.price + drawing.b.price) / 2 + drawing.offsetPrice },
      ],
      set: (drawing, index, point) => {
        if (index === 2) {
          if (point.price !== undefined) drawing.offsetPrice = point.price - (drawing.a.price + drawing.b.price) / 2
          return
        }
        const key = index === 0 ? 'a' : 'b'
        drawing[key] = { time: point.time ?? drawing[key].time, price: point.price ?? drawing[key].price }
      },
    },
  },
}

const CHANNEL_CHECKS: Record<string, FieldCheck> = {
  showPrices: isBoolean,
  showCoeffs: isBoolean,
  coeffsAsPercents: isBoolean,
  horzLabelsAlign: isHAlign,
  vertLabelsAlign: isVAlign,
  labelFontSize: inRange(6, 72),
}

function defaultOn(key: 'showPrices'): SettingsField<FibonacciChannelDrawing, boolean> {
  return { get: (drawing) => drawing[key] !== false, set: (drawing, on) => { drawing[key] = on } }
}

function alignField<K extends 'horzLabelsAlign' | 'vertLabelsAlign'>(key: K): SettingsField<FibonacciChannelDrawing, string> {
  return {
    get: (drawing) => drawing[key],
    set: (drawing, value) => { (drawing as { [P in K]?: TextHAlign | TextVAlign })[key] = value as TextHAlign & TextVAlign },
  }
}
