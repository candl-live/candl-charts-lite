import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLineStyle, DrawingPoint, DrawingStylePatch } from '../types'
export { roundedRect, slotAt } from '../../surface/canvas-shapes'

/** How close (px) a press must land to a drawing's line to pick it. */
export const LINE_HIT_RADIUS = 8

export function setLineStyle(ctx: CanvasRenderingContext2D, style: DrawingLineStyle): void {
  ctx.lineCap = style === 'dotted' ? 'round' : 'butt'
  ctx.setLineDash(style === 'solid' ? [] : style === 'dashed' ? [8, 6] : [1, 6])
}

export function extendedSegment(
  x1: number, y1: number, x2: number, y2: number,
  extendLeft: boolean, extendRight: boolean, plotWidth: number,
): { x1: number; y1: number; x2: number; y2: number } {
  if ((!extendLeft && !extendRight) || Math.abs(x2 - x1) < 1e-9) return { x1, y1, x2, y2 }
  const slope = (y2 - y1) / (x2 - x1)
  let [lx, ly, rx, ry] = x1 <= x2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1]
  if (extendLeft) {
    ly += (0 - lx) * slope
    lx = 0
  }
  if (extendRight) {
    ry += (plotWidth - rx) * slope
    rx = plotWidth
  }
  return { x1: lx, y1: ly, x2: rx, y2: ry }
}

export function drawSegment(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

export function pointSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function midpoint(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function priceOnLineAtTime(a: DrawingPoint, b: DrawingPoint, time: number): number {
  const span = b.time - a.time
  if (Math.abs(span) < 1) return (a.price + b.price) / 2
  const ratio = (time - a.time) / span
  return a.price + (b.price - a.price) * ratio
}

/** Screen distance between two points, the size every two-point tool is gated on. */
export function pointsDistance(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint): number {
  return Math.hypot(
    frame.timeToX(b.time) - frame.timeToX(a.time),
    frame.priceToY(b.price) - frame.priceToY(a.price),
  )
}

/** `point` shifted by a time and a price. */
export function shiftPoint(point: DrawingPoint, deltaTime: number, deltaPrice: number): DrawingPoint {
  return { time: point.time + deltaTime, price: point.price + deltaPrice }
}

export function isPoint(value: unknown): value is DrawingPoint {
  if (!value || typeof value !== 'object') return false
  const point = value as Record<string, unknown>
  return typeof point.time === 'number' && Number.isFinite(point.time)
    && typeof point.price === 'number' && Number.isFinite(point.price)
}

export function nearestCandleIndex(candles: readonly Candle[], time: number): number {
  let low = 0
  let high = candles.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (candles[middle].time < time) low = middle + 1
    else high = middle
  }
  if (low === 0) return 0
  const previous = low - 1
  return Math.abs(candles[low].time - time) < Math.abs(candles[previous].time - time) ? low : previous
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/** The extend-left/right flags of a style patch (trend line, retracement, extension). */
export function applyExtendPatch(drawing: { extendLeft?: boolean; extendRight?: boolean }, patch: DrawingStylePatch): void {
  if (patch.extendLeft !== undefined) drawing.extendLeft = patch.extendLeft
  if (patch.extendRight !== undefined) drawing.extendRight = patch.extendRight
}

/** The fill fields of a style patch (drawings that enclose an area). */
export function applyFillPatch(drawing: { fillColor: string; fillOpacity: number }, patch: DrawingStylePatch): void {
  if (patch.fillColor !== undefined) drawing.fillColor = patch.fillColor
  if (patch.fillOpacity !== undefined) drawing.fillOpacity = clamp01(patch.fillOpacity)
}
