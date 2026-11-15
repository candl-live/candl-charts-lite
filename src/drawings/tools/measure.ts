import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint } from '../types'
import {
  barsLine,
  drawMeasureBox,
  drawMeasureChip,
  measureColor,
  measureStats,
  priceChangeLine,
  volumeLine,
} from './measure-shared'
import { drawSegment, pointsDistance } from './shared'

/**
 * The measure tool: a throwaway box from a to b reading the price change, the
 * bars and time between, and the volume traded. It's never stored; the layer
 * holds at most one, on the price chart (Shift+press measures with any tool).
 */
export const MEASURE_LABEL = 'Measure'
export const MEASURE_ICON = '<path d="M6.5 7.5V10M9.5 7.5V12M12.5 7.5V10M15.5 7.5V12M18.5 7.5V10"/><rect x="3.5" y="7.5" width="17" height="9" rx="1.5"/>'

export interface MeasureState {
  a: DrawingPoint
  b: DrawingPoint
  active: boolean
  quick: boolean
}

export function measureHasSize(measure: MeasureState, frame: SurfaceFrame | null): boolean {
  if (!frame) return false
  return pointsDistance(frame, measure.a, measure.b) >= 4
}

export function drawMeasure(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  measure: MeasureState,
  candles: readonly Candle[],
  pricePrecision: number,
): void {
  const a = { x: frame.timeToX(measure.a.time), y: frame.priceToY(measure.a.price) }
  const b = { x: frame.timeToX(measure.b.time), y: frame.priceToY(measure.b.price) }
  const width = Math.abs(b.x - a.x)
  const height = Math.abs(b.y - a.y)
  const color = measureColor(measure.a, measure.b)

  ctx.save()
  drawMeasureBox(ctx, Math.min(a.x, b.x), Math.min(a.y, b.y), width, height, color)
  ctx.setLineDash([2, 4])
  drawSegment(ctx, a.x, a.y, b.x, b.y)
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  for (const point of [a, b]) {
    ctx.beginPath()
    ctx.arc(point.x, point.y, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }

  if (Math.hypot(width, height) < 4) {
    ctx.restore()
    return
  }

  const stats = measureStats(measure.a, measure.b, candles)
  const lines = [
    priceChangeLine(measure.a, measure.b, pricePrecision),
    barsLine(stats.bars, stats.duration),
    volumeLine(stats.volume),
  ]
  drawMeasureChip(ctx, frame, (a.x + b.x) / 2, (a.y + b.y) / 2, lines, color)
  ctx.restore()
}
