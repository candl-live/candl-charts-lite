import { readableTextOn } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint, LineEnd, LineStat, TextHAlign } from '../types'
import { barsBetween, LABEL_FONT, screenAngle, toScreen, type ScreenPoint } from './line-shared'
import { formatMeasureDuration } from './measure-shared'
import { roundedRect } from './shared'
import type { SettingsOption } from './types'

// The extras a line tool's Style tab can turn on: its stats box (price range,
// percent change, pips, bars, date range, distance, angle), price tags at its
// ends, a dot at its middle and arrowheads. Shared so every line tool's
// settings read the same.

export const LINE_STAT_OPTIONS: readonly SettingsOption<LineStat>[] = [
  { value: 'price-range', label: 'Price range' },
  { value: 'percent-change', label: 'Percent change' },
  { value: 'pips', label: 'Change in pips' },
  { value: 'bars', label: 'Bars range' },
  { value: 'date-range', label: 'Date/time range' },
  { value: 'distance', label: 'Distance' },
  { value: 'angle', label: 'Angle' },
]

const STAT_ORDER = LINE_STAT_OPTIONS.map((option) => option.value)

function signed(value: number, text: string): string {
  return value >= 0 ? `+${text}` : text
}

/** The stats box's lines for a→b: the price readings, then the time ones, then distance and angle. */
export function lineStatsLines(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint, precision: number, stats: readonly LineStat[]): string[] {
  const on = new Set(stats.filter((stat) => STAT_ORDER.includes(stat)))
  const delta = b.price - a.price
  const price: string[] = []
  if (on.has('price-range')) price.push(signed(delta, formatPrice(delta, precision)))
  if (on.has('percent-change') && a.price !== 0) {
    const percent = (delta / Math.abs(a.price)) * 100
    price.push(`(${signed(percent, percent.toFixed(2))}%)`)
  }
  if (on.has('pips')) {
    const pips = Math.round(delta * 10 ** precision)
    price.push(`${signed(pips, String(pips))} pips`)
  }
  const time: string[] = []
  if (on.has('bars')) {
    const bars = barsBetween(frame, a, b)
    time.push(bars === 1 ? '1 bar' : `${bars} bars`)
  }
  if (on.has('date-range')) time.push(formatMeasureDuration(Math.abs(b.time - a.time)))
  const lines = [price.join(' '), time.join(', ')]
  const pa = toScreen(frame, a)
  const pb = toScreen(frame, b)
  if (on.has('distance')) lines.push(`Distance: ${Math.round(Math.hypot(pb.x - pa.x, pb.y - pa.y))} px`)
  if (on.has('angle')) lines.push(`∠ ${screenAngle(pa, pb).toFixed(1)}°`)
  return lines.filter((line) => line !== '')
}

/** The stats box under the line, at its left end, middle or right end. */
export function drawLineStats(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  a: DrawingPoint,
  b: DrawingPoint,
  precision: number,
  stats: readonly LineStat[],
  position: TextHAlign,
  color: string,
): void {
  const lines = lineStatsLines(frame, a, b, precision, stats)
  if (lines.length === 0) return
  let left = toScreen(frame, a)
  let right = toScreen(frame, b)
  if (right.x < left.x) [left, right] = [right, left]
  const at = position === 'left' ? left : position === 'center' ? { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 } : right
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const lineHeight = 15
  const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 12
  const height = lines.length * lineHeight + 6
  const x = position === 'left' ? at.x : position === 'center' ? at.x - width / 2 : at.x - width
  const y = at.y + 10
  roundedRect(ctx, x, y, width, height, 4)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = readableTextOn(color)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  lines.forEach((line, index) => ctx.fillText(line, x + 6, y + 3 + lineHeight * (index + 0.5)))
  ctx.restore()
}

/** A tag with `price` beside the point (x, y): above it, or below when `below`. */
export function drawPriceTag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, below: boolean): void {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const width = ctx.measureText(text).width + 10
  const height = 17
  const top = below ? y + 6 : y - 6 - height
  roundedRect(ctx, x - width / 2, top, width, height, 3)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = readableTextOn(color)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, top + height / 2 + 0.5)
  ctx.restore()
}

/** A dot on the line's middle. */
export function drawMiddlePoint(ctx: CanvasRenderingContext2D, p: ScreenPoint, q: ScreenPoint, color: string): void {
  ctx.save()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc((p.x + q.x) / 2, (p.y + q.y) / 2, 3.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** An arrowhead at `tip`, pointing away from `from`, sized to the line width. */
export function drawLineEnd(ctx: CanvasRenderingContext2D, end: LineEnd | undefined, from: ScreenPoint, tip: ScreenPoint, color: string, lineWidth: number): void {
  if (end !== 'arrow') return
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x)
  const size = 6 + lineWidth * 2
  ctx.save()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(tip.x - size * Math.cos(angle - Math.PI / 7), tip.y - size * Math.sin(angle - Math.PI / 7))
  ctx.lineTo(tip.x - size * Math.cos(angle + Math.PI / 7), tip.y - size * Math.sin(angle + Math.PI / 7))
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

export function priceText(price: number, precision: number): string {
  return formatPrice(price, precision)
}
