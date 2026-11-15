import { ensureContrast } from '../../chart/contrast'
import { formatCompact, formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint } from '../types'
import { nearestCandleIndex, roundedRect } from './shared'

// What the Measure tool and its persisted siblings (Price Range, Date Range,
// Date & Price Range, Sigma Tape) read and how they print it: the tape's box,
// its readout chip and the lines on it.

/** A rise reads blue, a fall red. */
export const MEASURE_UP_COLOR = '#2962ff'
export const MEASURE_DOWN_COLOR = '#f23645'

export function measureColor(a: DrawingPoint, b: DrawingPoint): string {
  return b.price - a.price >= 0 ? MEASURE_UP_COLOR : MEASURE_DOWN_COLOR
}

/** Bars and time from a to b, and the volume traded over those bars. */
export function measureStats(a: DrawingPoint, b: DrawingPoint, candles: readonly Candle[]): { bars: number; duration: number; volume: number } {
  const duration = Math.abs(b.time - a.time)
  if (candles.length === 0) return { bars: 0, duration, volume: 0 }
  const aIndex = nearestCandleIndex(candles, a.time)
  const bIndex = nearestCandleIndex(candles, b.time)
  const from = Math.min(aIndex, bIndex)
  const to = Math.max(aIndex, bIndex)
  let volume = 0
  for (let index = from; index <= to; index += 1) volume += candles[index]?.volume ?? 0
  return { bars: Math.abs(bIndex - aIndex), duration, volume }
}

/** The change from a to b as a percentage of a (0 when a is 0). */
export function percentChange(a: DrawingPoint, b: DrawingPoint): number {
  return Math.abs(a.price) > 0 ? ((b.price - a.price) / Math.abs(a.price)) * 100 : 0
}

/** "+12.00 (+4.00%)": the price change and its percentage, with real minus signs. */
export function priceChangeLine(a: DrawingPoint, b: DrawingPoint, precision: number): string {
  const delta = b.price - a.price
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : ''
  const percentage = percentChange(a, b)
  const percentageSign = percentage > 0 ? '+' : percentage < 0 ? '−' : ''
  return `${sign}${formatPrice(Math.abs(delta), precision)} (${percentageSign}${Math.abs(percentage).toFixed(2)}%)`
}

/** "5 bars, 5h". */
export function barsLine(bars: number, duration: number): string {
  return `${bars} ${bars === 1 ? 'bar' : 'bars'}, ${formatMeasureDuration(duration)}`
}

export function volumeLine(volume: number): string {
  return `Vol ${formatCompact(volume)}`
}

export function formatMeasureDuration(milliseconds: number): string {
  const totalMinutes = Math.max(0, Math.round(milliseconds / 60_000))
  if (totalMinutes < 60) return `${totalMinutes}m`
  const totalHours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (totalHours < 24) return minutes === 0 ? `${totalHours}h` : `${totalHours}h ${minutes}m`
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`
}

/** The tape's body: a see-through fill and a dashed border over the a–b box. */
export function drawMeasureBox(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  color: string,
): void {
  ctx.fillStyle = color
  ctx.globalAlpha = 0.16
  ctx.fillRect(left, top, Math.max(1, width), Math.max(1, height))
  ctx.globalAlpha = 0.72
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.setLineDash([4, 3])
  ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)))
}

/** The readout: white lines on an opaque chip centred on the anchor, kept inside the plot. */
export function drawMeasureChip(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  anchorX: number,
  anchorY: number,
  lines: readonly string[],
  color: string,
): void {
  ctx.font = '400 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const width = Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 18
  const lineHeight = 17
  const height = lines.length * lineHeight + 10
  const left = Math.max(4, Math.min(anchorX - width / 2, frame.plotWidth - width - 4))
  const top = Math.max(4, Math.min(anchorY - height / 2, frame.plotHeight - height - 4))
  // Opaque, so the shade picked for white text is the shade drawn.
  ctx.fillStyle = ensureContrast(color, '#ffffff')
  roundedRect(ctx, left, top, width, height, 6)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let index = 0; index < lines.length; index += 1) {
    ctx.fillText(lines[index], left + width / 2, top + 5 + lineHeight * index + lineHeight / 2)
  }
}
