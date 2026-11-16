import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLineStyle, RegressionChannelDrawing, RegressionSource } from '../types'
import {
  drawLabelChip,
  dragTwoPoint,
  fillBand,
  isTwoPointPersisted,
  LABEL_FONT,
  moveTwoPoint,
  pointInPolygon,
  toScreen,
  twoPointHandles,
  type ScreenPoint,
} from './line-shared'
import {
  dropInvalid,
  FILL_CHECKS,
  type FieldCheck,
  inRange,
  isBoolean,
  isColorString,
  isLineStyleValue,
  oneOf,
  onUnlessOff,
  strokeStyled,
  withDefault,
} from './line-settings'
import { drawSegment, LINE_HIT_RADIUS, nearestCandleIndex, pointSegmentDistance } from './shared'
import { candlesKey, DrawingCache } from './smart-shared'
import type { DrawingToolModule, LineRow, SettingsOption } from './types'

const FILL_ALPHA = 0.07
/** The bands sit this many standard deviations either side of the fit (the
 *  Inputs' default). */
export const REGRESSION_DEVIATIONS = 2
/** The band lines' opacity on an untouched channel (a share of the line's). */
const BAND_LINE_ALPHA = 0.6

export interface Regression {
  /** First and last candle fitted (inclusive). */
  from: number
  to: number
  /** Price change per bar. */
  slope: number
  /** The fit's price at `from`. */
  intercept: number
  /** Standard deviation of the prices about the fit. */
  sigma: number
  /** Pearson's correlation coefficient of price against bar number (0 when
   *  either doesn't vary). */
  r: number
}

/** The usual Source input. */
export const REGRESSION_SOURCE_OPTIONS: readonly SettingsOption<RegressionSource>[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'hl2', label: '(H + L)/2' },
  { value: 'hlc3', label: '(H + L + C)/3' },
  { value: 'ohlc4', label: '(O + H + L + C)/4' },
]

/** The price of `candle` a regression on `source` fits. */
export function sourcePrice(candle: Candle, source: RegressionSource): number {
  switch (source) {
    case 'open': return candle.open
    case 'high': return candle.high
    case 'low': return candle.low
    case 'hl2': return (candle.high + candle.low) / 2
    case 'hlc3': return (candle.high + candle.low + candle.close) / 3
    case 'ohlc4': return (candle.open + candle.high + candle.low + candle.close) / 4
    default: return candle.close
  }
}

/** Index of the first candle at or after `time`. */
function lowerBound(candles: readonly Candle[], time: number): number {
  let low = 0
  let high = candles.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (candles[middle].time < time) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * The least-squares line through `source` (closes by default) of the candles
 * between two times (either order), against bar number; null under two bars.
 */
export function computeRegression(
  candles: readonly Candle[],
  timeA: number,
  timeB: number,
  source: RegressionSource = 'close',
): Regression | null {
  if (candles.length < 2) return null
  const from = lowerBound(candles, Math.min(timeA, timeB))
  const to = Math.min(candles.length - 1, lowerBound(candles, Math.max(timeA, timeB) + 1) - 1)
  const n = to - from + 1
  if (n < 2) return null
  let sumX = 0
  let sumY = 0
  let sumXX = 0
  let sumXY = 0
  let sumYY = 0
  for (let index = from; index <= to; index += 1) {
    const k = index - from
    const price = sourcePrice(candles[index], source)
    sumX += k
    sumY += price
    sumXX += k * k
    sumXY += k * price
    sumYY += price * price
  }
  const denominator = n * sumXX - sumX * sumX
  if (Math.abs(denominator) < 1e-12) return null
  const slope = (n * sumXY - sumX * sumY) / denominator
  const intercept = (sumY - slope * sumX) / n
  let squares = 0
  for (let index = from; index <= to; index += 1) {
    const residual = sourcePrice(candles[index], source) - (intercept + slope * (index - from))
    squares += residual * residual
  }
  // r = cov(x, y) / (σx σy), from the same sums.
  const spread = denominator * (n * sumYY - sumY * sumY)
  const r = spread > 1e-9 ? (n * sumXY - sumX * sumY) / Math.sqrt(spread) : 0
  return { from, to, slope, intercept, sigma: Math.sqrt(squares / n), r: Math.max(-1, Math.min(1, r)) }
}

/** The Inputs as set: each band's deviations (null: that band is off) and the source. */
export function regressionInputs(drawing: RegressionChannelDrawing): { upper: number | null; lower: number | null; source: RegressionSource } {
  return {
    upper: drawing.useUpperDeviation === false ? null : drawing.upperDeviation ?? REGRESSION_DEVIATIONS,
    lower: drawing.useLowerDeviation === false ? null : drawing.lowerDeviation ?? REGRESSION_DEVIATIONS,
    source: drawing.source ?? 'close',
  }
}

interface RegressionGeometry {
  regression: Regression
  mid: [ScreenPoint, ScreenPoint]
  /** Null when its Inputs checkbox is off. */
  upper: [ScreenPoint, ScreenPoint] | null
  lower: [ScreenPoint, ScreenPoint] | null
}

const fitCache = new DrawingCache<Regression | null>()

/**
 * The drawing's fit, kept until its ends, its source or the candles it is
 * fitted to change: drawing it, its handles and a hit test all ask, every
 * frame. The newest candle counts only for a fit that reaches it, so a
 * channel over older bars isn't worked out again on every tick.
 */
export function cachedRegression(drawing: RegressionChannelDrawing, candles: readonly Candle[]): Regression | null {
  const source = regressionInputs(drawing).source
  const last = candles[candles.length - 1]
  const reachesLast = last !== undefined && Math.max(drawing.a.time, drawing.b.time) >= last.time
  const data = reachesLast ? candlesKey(candles) : `${candles.length}:${candles[0]?.time}`
  const key = `${drawing.a.time}|${drawing.b.time}|${source}|${data}`
  return fitCache.get(drawing, key, () => computeRegression(candles, drawing.a.time, drawing.b.time, source))
}

function regressionGeometry(drawing: RegressionChannelDrawing, frame: SurfaceFrame, candles: readonly Candle[]): RegressionGeometry | null {
  const inputs = regressionInputs(drawing)
  const regression = cachedRegression(drawing, candles)
  if (!regression) return null
  const { from, to, slope, intercept, sigma } = regression
  const left = frame.timeToX(candles[from].time)
  let right = frame.timeToX(candles[to].time)
  let end = intercept + slope * (to - from)
  const spacing = frame.ts.barSpacing()
  if (drawing.extendLines === true && right < frame.plotWidth && spacing > 0) {
    // On to the plot's right edge at the fit's slope per bar.
    end += slope * ((frame.plotWidth - right) / spacing)
    right = frame.plotWidth
  }
  const line = (offset: number): [ScreenPoint, ScreenPoint] => [
    { x: left, y: frame.priceToY(intercept + offset) },
    { x: right, y: frame.priceToY(end + offset) },
  ]
  return {
    regression,
    mid: line(0),
    upper: inputs.upper === null ? null : line(inputs.upper * sigma),
    lower: inputs.lower === null ? null : line(-inputs.lower * sigma),
  }
}

/** Whether a band line's own style was set (else the legacy faint lines). */
function hasBandStyle(drawing: RegressionChannelDrawing): boolean {
  return [drawing.upColor, drawing.upWidth, drawing.upStyle, drawing.upOpacity, drawing.downColor, drawing.downWidth, drawing.downStyle, drawing.downOpacity]
    .some((value) => value !== undefined)
}

const REGRESSION_CHECKS: Record<string, FieldCheck> = {
  ...FILL_CHECKS,
  upperDeviation: inRange(0, 50),
  lowerDeviation: inRange(0, 50),
  useUpperDeviation: isBoolean,
  useLowerDeviation: isBoolean,
  source: oneOf(REGRESSION_SOURCE_OPTIONS.map((option) => option.value)),
  upColor: isColorString,
  upWidth: inRange(1, 4),
  upStyle: isLineStyleValue,
  upOpacity: inRange(0, 1),
  downColor: isColorString,
  downWidth: inRange(1, 4),
  downStyle: isLineStyleValue,
  downOpacity: inRange(0, 1),
  extendLines: isBoolean,
  pearsonR: isBoolean,
}

type R = RegressionChannelDrawing

/** A band line's row: its own colour, width, style and opacity (absent: the
 *  line colour, 1px, solid, 60%, as always drawn them). */
function bandLineRow(id: string, label: string, prefix: 'up' | 'down'): LineRow<R> {
  return {
    type: 'line', id, label, toolbar: false,
    fields: {
      color: withDefault<R, string>(`${prefix}Color`, (drawing) => drawing.lineColor),
      width: withDefault<R, number>(`${prefix}Width`, () => 1),
      style: withDefault<R, DrawingLineStyle>(`${prefix}Style`, () => 'solid'),
      opacity: withDefault<R, number>(`${prefix}Opacity`, () => BAND_LINE_ALPHA),
    },
  }
}

export const regressionChannelTool: DrawingToolModule<RegressionChannelDrawing> = {
  kind: 'regression-channel',
  label: 'Regression Channel',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="5.5,20.5 18.5,13.5 18.5,3.5 5.5,10.5"/></g><g opacity="0.6"><path d="M5.5 10.5L18.5 3.5M5.5 20.5L18.5 13.5"/></g><path d="M7.26 14.55L16.74 9.45"/><circle cx="5.5" cy="15.5" r="2"/><circle cx="18.5" cy="8.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'regression-channel', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  // Only the times count, so it's sized across.
  hasSize(drawing, frame) {
    return Math.abs(frame.timeToX(drawing.b.time) - frame.timeToX(drawing.a.time)) >= 4
  },

  render(ctx, frame, drawing, context) {
    const geometry = regressionGeometry(drawing, frame, context.candles)
    if (!geometry) {
      // Under two bars between: a faint dashed a→b until there's something to fit.
      const a = toScreen(frame, drawing.a)
      const b = toScreen(frame, drawing.b)
      ctx.save()
      ctx.globalAlpha = drawing.lineOpacity * 0.6
      ctx.setLineDash([4, 4])
      drawSegment(ctx, a.x, a.y, b.x, b.y)
      ctx.restore()
      return
    }
    const { mid, upper, lower, regression } = geometry
    // A band that's off leaves the fill to run from the fit.
    const top = upper ?? mid
    const bottom = lower ?? mid
    if (drawing.background !== false) {
      const band = [top[0], top[1], bottom[1], bottom[0]]
      if (drawing.fillColor === undefined && drawing.fillOpacity === undefined) {
        fillBand(ctx, band, drawing.lineColor, drawing.lineOpacity, FILL_ALPHA)
      } else {
        fillBand(ctx, band, drawing.fillColor ?? drawing.lineColor, 1, drawing.fillOpacity ?? FILL_ALPHA * drawing.lineOpacity)
      }
    }
    if (!hasBandStyle(drawing)) {
      ctx.save()
      ctx.globalAlpha = drawing.lineOpacity * BAND_LINE_ALPHA
      ctx.lineWidth = 1
      if (upper) drawSegment(ctx, upper[0].x, upper[0].y, upper[1].x, upper[1].y)
      if (lower) drawSegment(ctx, lower[0].x, lower[0].y, lower[1].x, lower[1].y)
      ctx.restore()
    } else {
      const bands = [
        [upper, drawing.upColor, drawing.upWidth, drawing.upStyle, drawing.upOpacity],
        [lower, drawing.downColor, drawing.downWidth, drawing.downStyle, drawing.downOpacity],
      ] as const
      for (const [line, color, width, style, opacity] of bands) {
        if (!line) continue
        ctx.save()
        ctx.globalAlpha = drawing.lineOpacity * (opacity ?? BAND_LINE_ALPHA)
        strokeStyled(ctx, line[0], line[1], color ?? drawing.lineColor, width ?? 1, style ?? 'solid')
        ctx.restore()
      }
    }
    drawSegment(ctx, mid[0].x, mid[0].y, mid[1].x, mid[1].y)

    // The slope, per bar, just past the right end of the fit.
    const slope = formatPrice(regression.slope, context.precision)
    const text = `${regression.slope >= 0 ? '+' : ''}${slope}/bar`
    ctx.font = LABEL_FONT
    const half = (ctx.measureText(text).width + 12) / 2
    drawLabelChip(ctx, text, mid[1].x + 6 + half, mid[1].y, drawing.lineColor)

    // Pearson's R under the channel's left end (off on a new channel).
    if (drawing.pearsonR === true) {
      const label = `Pearson's R ${regression.r.toFixed(3)}`
      const chipHalf = (ctx.measureText(label).width + 12) / 2
      const below = Math.max(top[0].y, bottom[0].y, mid[0].y)
      drawLabelChip(ctx, label, bottom[0].x + chipHalf, below + 16, drawing.lineColor)
    }
  },

  // On the fit at a's and b's bars, once there's one; at the points themselves before.
  handles(drawing, frame, data) {
    const candles = data?.candles ?? []
    const regression = cachedRegression(drawing, candles)
    if (!regression) return twoPointHandles(drawing, frame)
    const onFit = (time: number): ScreenPoint => {
      const index = Math.max(regression.from, Math.min(regression.to, nearestCandleIndex(candles, time)))
      return {
        x: frame.timeToX(candles[index].time),
        y: frame.priceToY(regression.intercept + regression.slope * (index - regression.from)),
      }
    }
    return [{ ...onFit(drawing.a.time), role: 'a' }, { ...onFit(drawing.b.time), role: 'b' }]
  },

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  hitTest(drawing, frame, x, y, data) {
    const geometry = regressionGeometry(drawing, frame, data?.candles ?? [])
    if (!geometry) return false
    const { mid } = geometry
    const upper = geometry.upper ?? mid
    const lower = geometry.lower ?? mid
    const near = [mid, upper, lower].some(([p, q]) => pointSegmentDistance(x, y, p.x, p.y, q.x, q.y) <= LINE_HIT_RADIUS)
    return near || pointInPolygon(x, y, [upper[0], upper[1], lower[1], lower[0]])
  },

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, REGRESSION_CHECKS)
  },

  // The usual Regression trend. Its Count input isn't one here: the bars
  // fitted are the ones between the two points.
  settings: {
    inputs: [
      {
        type: 'number', id: 'upper-deviation', label: 'Upper deviation',
        value: withDefault<R, number>('upperDeviation', () => REGRESSION_DEVIATIONS), min: 0, max: 50, step: 0.1, default: REGRESSION_DEVIATIONS,
      },
      {
        type: 'number', id: 'lower-deviation', label: 'Lower deviation',
        value: withDefault<R, number>('lowerDeviation', () => REGRESSION_DEVIATIONS), min: 0, max: 50, step: 0.1, default: REGRESSION_DEVIATIONS,
      },
      { type: 'checkbox', id: 'use-upper-deviation', label: 'Use upper deviation', value: onUnlessOff<R>('useUpperDeviation') },
      { type: 'checkbox', id: 'use-lower-deviation', label: 'Use lower deviation', value: onUnlessOff<R>('useLowerDeviation') },
      { type: 'select', id: 'source', label: 'Source', value: 'source', options: REGRESSION_SOURCE_OPTIONS, default: 'close' },
    ],
    style: [
      { type: 'line', id: 'line', label: 'Base line', toolbar: ['width'] },
      bandLineRow('up-line', 'Up line', 'up'),
      bandLineRow('down-line', 'Down line', 'down'),
      { type: 'checkbox', id: 'extend-lines', label: 'Extend lines', value: 'extendLines' },
      { type: 'checkbox', id: 'pearson-r', label: 'Pearson’s R', value: 'pearsonR' },
      {
        type: 'fill', id: 'background', label: 'Background', toolbar: false,
        toggle: onUnlessOff<R>('background'),
        fields: {
          color: withDefault<R, string>('fillColor', (drawing) => drawing.lineColor),
          opacity: withDefault<R, number>('fillOpacity', (drawing) => FILL_ALPHA * drawing.lineOpacity),
        },
      },
    ],
    // Only the times count: `#n (bar)`.
    coordinates: {
      get: (drawing) => [{ time: drawing.a.time }, { time: drawing.b.time }],
      set: (drawing, index, point) => {
        if (point.time === undefined) return
        if (index === 0) drawing.a = { ...drawing.a, time: point.time }
        else if (index === 1) drawing.b = { ...drawing.b, time: point.time }
      },
    },
  },
}
