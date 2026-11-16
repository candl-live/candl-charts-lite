import { readableTextOn } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { ForecastDrawing, ForecastLabelColors } from '../types'
import { dropInvalidFields, isColorString, isRecordOf } from './optional-fields'
import { drawTag, type TagStyle } from './patterns-shared'
import { barsBetween, moveAB } from './projection-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, setLineStyle } from './shared'
import { lowerBound } from './smart-math'
import type { DrawingToolModule, SettingsField, SettingsRow } from './types'

/** Which of the usual labels a colour belongs to. */
export type ForecastLabel = 'source' | 'target' | 'success' | 'failure'
type LabelPart = keyof ForecastLabelColors

/** The usual outcome colours; the source and target labels follow the line colour. */
export const FORECAST_SUCCESS_BACKGROUND = '#4caf50'
export const FORECAST_FAILURE_BACKGROUND = '#f23645'

/** A label's colour: its own, else its default (backgrounds and borders: the
 *  line colour, or the outcome's colour; text: whichever reads on the background). */
export function forecastLabelColor(drawing: ForecastDrawing, label: ForecastLabel, part: LabelPart): string {
  const own = drawing[label]?.[part]
  if (own !== undefined) return own
  const background = drawing[label]?.background
    ?? (label === 'success' ? FORECAST_SUCCESS_BACKGROUND : label === 'failure' ? FORECAST_FAILURE_BACKGROUND : drawing.lineColor)
  return part === 'text' ? readableTextOn(background) : background
}

/** A label's pill style: its border in the border's colour (the background's until set). */
export function forecastTagStyle(drawing: ForecastDrawing, label: ForecastLabel): TagStyle {
  const style: TagStyle = { fill: forecastLabelColor(drawing, label, 'background'), border: forecastLabelColor(drawing, label, 'border') }
  if (drawing[label]?.text !== undefined) style.text = drawing[label]?.text
  return style
}

/**
 * Whether the forecast came true, from the candles after a: 'success' once a
 * candle reaches b's price by b's time, 'failure' once b's time has passed
 * without one, 'pending' until then.
 */
export function forecastStatus(drawing: ForecastDrawing, candles: readonly Candle[]): 'success' | 'failure' | 'pending' {
  if (drawing.b.time <= drawing.a.time || candles.length === 0) return 'pending'
  const up = drawing.b.price >= drawing.a.price
  // From the first candle after a: found by halving, not by walking the history.
  let start = lowerBound(candles, drawing.a.time)
  while (start < candles.length && candles[start].time <= drawing.a.time) start += 1
  for (let index = start; index < candles.length; index += 1) {
    const candle = candles[index]
    if (candle.time > drawing.b.time) break
    if (up ? candle.high >= drawing.b.price : candle.low <= drawing.b.price) return 'success'
  }
  return candles[candles.length - 1].time >= drawing.b.time ? 'failure' : 'pending'
}

function labelField(label: ForecastLabel, part: LabelPart): SettingsField<ForecastDrawing, string> {
  return {
    get: (drawing) => forecastLabelColor(drawing, label, part),
    set: (drawing, value) => { drawing[label] = { ...drawing[label], [part]: value } },
  }
}

function labelRows(label: ForecastLabel, name: string, parts: readonly LabelPart[]): SettingsRow<ForecastDrawing>[] {
  const names: Record<LabelPart, string> = { text: 'text', background: 'background', border: 'border' }
  return [
    { type: 'group', label: name },
    ...parts.map((part): SettingsRow<ForecastDrawing> => ({
      type: 'color', id: `${label}-${part}`, label: `${name} ${names[part]}`, color: labelField(label, part),
    })),
  ]
}

const LABEL_CHECK = isRecordOf({ text: isColorString, background: isColorString, border: isColorString })

/** The cone's mouth reaches this share of the move either side of b. */
const CONE_SPREAD = 0.25

/** The outcome cone: apex at a, mouth across b's time at b ± a quarter of the move. */
export function forecastCone(drawing: ForecastDrawing, frame: SurfaceFrame) {
  const spread = Math.abs(drawing.b.price - drawing.a.price) * CONE_SPREAD
  const bx = frame.timeToX(drawing.b.time)
  return {
    apex: { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price) },
    target: { x: bx, y: frame.priceToY(drawing.b.price) },
    upper: { x: bx, y: frame.priceToY(drawing.b.price + spread) },
    lower: { x: bx, y: frame.priceToY(drawing.b.price - spread) },
  }
}

/** "+12.50% · 8 bars": the move a→b as a percentage of a, and its length in bars. */
export function forecastLabel(drawing: ForecastDrawing, intervalMs: number): string {
  const bars = `${barsBetween(drawing.a.time, drawing.b.time, intervalMs)} bars`
  if (Math.abs(drawing.a.price) < 1e-12) return bars
  const percent = ((drawing.b.price - drawing.a.price) / Math.abs(drawing.a.price)) * 100
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}% · ${bars}`
}

function inTriangle(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  const side = (p: { x: number; y: number }, q: { x: number; y: number }) => (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x)
  const d1 = side(a, b)
  const d2 = side(b, c)
  const d3 = side(c, a)
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
}

/** A projected move: a dashed line a→b inside a translucent cone of outcomes, labelled with the move. */
export const forecastTool: DrawingToolModule<ForecastDrawing> = {
  kind: 'forecast',
  label: 'Forecast',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M6.91 17.09L19 5"/></g><path d="M20.3 3.7L19.61 8.05M20.3 3.7L15.95 4.39"/><circle cx="5.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'forecast', a: point, b: { ...point }, lineStyle: 'dashed' }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const cone = forecastCone(drawing, frame)
    ctx.save()
    ctx.globalAlpha = drawing.lineOpacity * 0.12
    ctx.fillStyle = drawing.lineColor
    ctx.beginPath()
    ctx.moveTo(cone.apex.x, cone.apex.y)
    ctx.lineTo(cone.upper.x, cone.upper.y)
    ctx.lineTo(cone.lower.x, cone.lower.y)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = drawing.lineOpacity * 0.45
    ctx.lineWidth = 1
    ctx.setLineDash([2, 3])
    drawSegment(ctx, cone.apex.x, cone.apex.y, cone.upper.x, cone.upper.y)
    drawSegment(ctx, cone.apex.x, cone.apex.y, cone.lower.x, cone.lower.y)
    ctx.restore()

    ctx.save()
    setLineStyle(ctx, drawing.lineStyle)
    drawSegment(ctx, cone.apex.x, cone.apex.y, cone.target.x, cone.target.y)
    ctx.restore()
    const above = cone.target.y <= cone.apex.y
    // Source: a's price, on the side away from the move.
    drawTag(ctx, formatPrice(drawing.a.price, context.precision), cone.apex.x, cone.apex.y + (above ? 14 : -14), forecastTagStyle(drawing, 'source'))
    drawTag(ctx, forecastLabel(drawing, frame.ts.intervalMs), cone.target.x, cone.target.y + (above ? -14 : 14), forecastTagStyle(drawing, 'target'))
    const status = forecastStatus(drawing, context.candles)
    if (status !== 'pending') {
      drawTag(ctx, status === 'success' ? 'Success' : 'Failure', cone.target.x, cone.target.y + (above ? -34 : 34), forecastTagStyle(drawing, status))
    }
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move: moveAB,

  hitTest(drawing, frame, x, y) {
    const cone = forecastCone(drawing, frame)
    return pointSegmentDistance(x, y, cone.apex.x, cone.apex.y, cone.target.x, cone.target.y) <= LINE_HIT_RADIUS
      || inTriangle(x, y, cone.apex, cone.upper, cone.lower)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  normalize(drawing) {
    return dropInvalidFields(drawing, { source: LABEL_CHECK, target: LABEL_CHECK, success: LABEL_CHECK, failure: LABEL_CHECK })
  },

  // The usual Position forecast.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line', toolbar: ['color', 'width'] },
      ...labelRows('source', 'Source', ['text', 'background', 'border']),
      ...labelRows('target', 'Target', ['text', 'background', 'border']),
      ...labelRows('success', 'Success', ['text', 'background']),
      ...labelRows('failure', 'Failure', ['text', 'background']),
    ],
  },
}
