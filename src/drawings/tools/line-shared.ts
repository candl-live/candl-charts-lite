import { readableTextOn } from '../../chart/contrast'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint } from '../types'
import { extendedSegment, isPoint, LINE_HIT_RADIUS, pointSegmentDistance, roundedRect, shiftPoint } from './shared'
import type { HandleRole, ToolHandle } from './types'

// Helpers shared by the lines, channels, pitchforks and Gann tools (the classic
// port): two-point handles and moves, rays to the plot's edge, filled bands
// and the small label chips the info line, trend angle and regression print.

export interface ScreenPoint {
  x: number
  y: number
}

/** Any drawing placed from a to b (the extend flags only where it has them). */
export interface TwoPointDrawing {
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
}

export function toScreen(frame: SurfaceFrame, point: DrawingPoint): ScreenPoint {
  return { x: frame.timeToX(point.time), y: frame.priceToY(point.price) }
}

export function lerpPoint(p: ScreenPoint, q: ScreenPoint, t: number): ScreenPoint {
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
}

export function twoPointHandles(drawing: TwoPointDrawing, frame: SurfaceFrame): ToolHandle[] {
  return [
    { ...toScreen(frame, drawing.a), role: 'a' },
    { ...toScreen(frame, drawing.b), role: 'b' },
  ]
}

export function dragTwoPoint(drawing: TwoPointDrawing, role: HandleRole, point: DrawingPoint): void {
  if (role === 'a') drawing.a = point
  else if (role === 'b') drawing.b = point
}

export function moveTwoPoint(drawing: TwoPointDrawing, original: TwoPointDrawing, deltaTime: number, deltaPrice: number): void {
  drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
  drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
}

export function isTwoPointPersisted(value: Record<string, unknown>): boolean {
  return isPoint(value.a) && isPoint(value.b)
}

/** The a→b line on screen, run on to the plot's edges its extend flags ask for. */
export function lineSegment(drawing: TwoPointDrawing, frame: SurfaceFrame): { x1: number; y1: number; x2: number; y2: number } {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  return extendedSegment(a.x, a.y, b.x, b.y, drawing.extendLeft === true, drawing.extendRight === true, frame.plotWidth)
}

/** Whether (x, y) is on the line as drawn, extensions included. */
export function hitsLine(drawing: TwoPointDrawing, frame: SurfaceFrame, x: number, y: number): boolean {
  const seg = lineSegment(drawing, frame)
  return pointSegmentDistance(x, y, seg.x1, seg.y1, seg.x2, seg.y2) <= LINE_HIT_RADIUS
}

/**
 * Where the ray from `origin` along (dx, dy) leaves the plot (never short of
 * origin + (dx, dy) itself). Near-axis rays are capped a long way out, since
 * the plot's clip hides the rest.
 */
export function rayEnd(frame: SurfaceFrame, origin: ScreenPoint, dx: number, dy: number): ScreenPoint {
  const length = Math.hypot(dx, dy)
  if (length < 1e-9) return { ...origin }
  // The first edge it crosses heading out: the right or left one, the bottom or top one.
  const exitX = dx > 0 ? (frame.plotWidth - origin.x) / dx : dx < 0 ? -origin.x / dx : Number.POSITIVE_INFINITY
  const exitY = dy > 0 ? (frame.plotHeight - origin.y) / dy : dy < 0 ? -origin.y / dy : Number.POSITIVE_INFINITY
  const t = Math.min(Math.max(1, Math.min(exitX, exitY)), 1e6 / length)
  return { x: origin.x + dx * t, y: origin.y + dy * t }
}

/** Distance from (x, y) to the ray from `origin` along (dx, dy). */
export function rayDistance(x: number, y: number, origin: ScreenPoint, dx: number, dy: number): number {
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(x - origin.x, y - origin.y)
  const t = Math.max(0, ((x - origin.x) * dx + (y - origin.y) * dy) / lengthSq)
  return Math.hypot(x - (origin.x + t * dx), y - (origin.y + t * dy))
}

export function pointInPolygon(x: number, y: number, points: readonly ScreenPoint[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]
    const b = points[j]
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1) + a.x) inside = !inside
  }
  return inside
}

/** Fills `points` in the drawing's line colour, faintly (`alpha` of its opacity). */
export function fillBand(ctx: CanvasRenderingContext2D, points: readonly ScreenPoint[], color: string, opacity: number, alpha: number): void {
  if (points.length < 3) return
  ctx.save()
  ctx.globalAlpha = opacity * alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** The screen angle of a→b in degrees, up positive (canvas y grows down). */
export function screenAngle(a: ScreenPoint, b: ScreenPoint): number {
  return (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI
}

/** Whole bars between two times on the chart's time scale. */
export function barsBetween(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint): number {
  return Math.round(Math.abs(frame.ts.timeToIndex(b.time) - frame.ts.timeToIndex(a.time)))
}

export const LABEL_FONT = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

/** A rounded chip of `text` centred on (x, y), in `background` with readable text. */
export function drawLabelChip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, background: string): void {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const width = ctx.measureText(text).width + 12
  const height = 18
  roundedRect(ctx, x - width / 2, y - height / 2, width, height, 4)
  ctx.fillStyle = background
  ctx.fill()
  ctx.fillStyle = readableTextOn(background)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + 0.5)
  ctx.restore()
}
