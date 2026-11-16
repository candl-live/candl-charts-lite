import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import type { DrawingPoint, DrawingStylePatch, DrawingTextFields, ShapeFill } from '../types'
import { applyFillPatch, isPoint, pointSegmentDistance } from './shared'
import type { FillRow, HandleRole, LineRow, SettingsRow, ToolHandle } from './types'
import { isColor as isStrictColor } from '../../core/color'

// What the geometric shapes (rectangle … brush) share: their fill, screen
// geometry, outline hit-testing and a box's eight handles.

export interface XY {
  x: number
  y: number
}

/** A new shape's fill: the shared default colour, on or off. */
export function newShapeFill(background: boolean): ShapeFill {
  return { ...DEFAULT_DRAWING_FILL, background }
}

/** The fill fields of a style patch, with the Background toggle. */
export function applyShapeFillPatch(drawing: ShapeFill, patch: DrawingStylePatch): void {
  applyFillPatch(drawing, patch)
  if (patch.background !== undefined) drawing.background = patch.background
}

/** Whether a stored value has a shape's fill fields. */
export function isShapeFill(value: Record<string, unknown>): boolean {
  return isStrictColor(value.fillColor)
    && typeof value.fillOpacity === 'number'
    && Number.isFinite(value.fillOpacity)
    && typeof value.background === 'boolean'
}

/** The earliest and latest of a path's times: all it paints lies between them. */
export function pathTimeSpan(points: readonly DrawingPoint[]): readonly [number, number] | null {
  if (points.length === 0) return null
  let from = points[0].time
  let to = from
  for (const point of points) {
    if (point.time < from) from = point.time
    else if (point.time > to) to = point.time
  }
  return [from, to]
}

/** The most points a stored path is read with (far more than one is drawn with by hand). */
export const MAX_PATH_POINTS = 2000

/** Whether a stored value is a list of at least `min` points and no more than `max`. */
export function isPointList(value: unknown, min: number, max = MAX_PATH_POINTS): value is DrawingPoint[] {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every(isPoint)
}

/** Fills the current path with the shape's fill, if its background is on,
 *  and puts the line's opacity back for the stroke that follows. */
export function fillShape(ctx: CanvasRenderingContext2D, drawing: ShapeFill & { lineOpacity: number }): void {
  if (!drawing.background) return
  ctx.globalAlpha = drawing.fillOpacity
  ctx.fillStyle = drawing.fillColor
  ctx.fill()
  ctx.globalAlpha = drawing.lineOpacity
}

export function toXY(frame: SurfaceFrame, point: DrawingPoint): XY {
  return { x: frame.timeToX(point.time), y: frame.priceToY(point.price) }
}

export function toPoint(frame: SurfaceFrame, xy: XY): DrawingPoint {
  return { time: frame.xToTime(xy.x), price: frame.yToPrice(xy.y) }
}

/** A path through `points`, closed or not. */
export function tracePath(ctx: CanvasRenderingContext2D, points: readonly XY[], closed: boolean): void {
  ctx.beginPath()
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y)
    else ctx.lineTo(point.x, point.y)
  })
  if (closed) ctx.closePath()
}

/** Distance from (x, y) to the nearest segment of the path through `points`. */
export function pathDistance(x: number, y: number, points: readonly XY[], closed: boolean): number {
  if (points.length === 1) return Math.hypot(x - points[0].x, y - points[0].y)
  let best = Number.POSITIVE_INFINITY
  const count = closed ? points.length : points.length - 1
  for (let index = 0; index < count; index += 1) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    best = Math.min(best, pointSegmentDistance(x, y, a.x, a.y, b.x, b.y))
  }
  return best
}

/** Even-odd point-in-polygon. */
export function pointInPolygon(x: number, y: number, points: readonly XY[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]
    const b = points[j]
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Length of the path through `points` on screen. */
export function pathLength(frame: SurfaceFrame, points: readonly DrawingPoint[]): number {
  let length = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = toXY(frame, points[index - 1])
    const b = toXY(frame, points[index])
    length += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return length
}

// ── A box between two opposite corners (rectangle, ellipse) ──────────────────

/** The box's edges in chart units: left/right times, top/bottom prices. */
export function boxEdges(a: DrawingPoint, b: DrawingPoint) {
  return {
    left: Math.min(a.time, b.time),
    right: Math.max(a.time, b.time),
    top: Math.max(a.price, b.price),
    bottom: Math.min(a.price, b.price),
  }
}

/** The box on screen. */
export function screenBox(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint) {
  const p = toXY(frame, a)
  const q = toXY(frame, b)
  return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) }
}

const BOX_SIDES: ReadonlyArray<[HandleRole, number, number]> = [
  ['top-left', 0, 0], ['top', 0.5, 0], ['top-right', 1, 0], ['right', 1, 0.5],
  ['bottom-right', 1, 1], ['bottom', 0.5, 1], ['bottom-left', 0, 1], ['left', 0, 0.5],
]

/** A box's handles: its four corners and four side midpoints, or (`sidesOnly`)
 *  just the side midpoints (an ellipse's ends of its axes). */
export function boxHandles(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint, sidesOnly = false): ToolHandle[] {
  const box = screenBox(frame, a, b)
  return BOX_SIDES
    .filter(([role]) => !sidesOnly || !role.includes('-'))
    .map(([role, fx, fy]) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy, role }))
}

/** Moves a box's side or corner `role` to `point`; returns the new corners
 *  (a: top-left, b: bottom-right, as the edges now stand). */
export function dragBox(original: { a: DrawingPoint; b: DrawingPoint }, role: HandleRole, point: DrawingPoint): { a: DrawingPoint; b: DrawingPoint } {
  const edges = boxEdges(original.a, original.b)
  if (role === 'left' || role === 'top-left' || role === 'bottom-left') edges.left = point.time
  if (role === 'right' || role === 'top-right' || role === 'bottom-right') edges.right = point.time
  if (role === 'top' || role === 'top-left' || role === 'top-right') edges.top = point.price
  if (role === 'bottom' || role === 'bottom-left' || role === 'bottom-right') edges.bottom = point.price
  return { a: { time: edges.left, price: edges.top }, b: { time: edges.right, price: edges.bottom } }
}

// ── Three-point curves (arc, curve) ──────────────────────────────────────────

/** The circle through three screen points, or null when they're in a line. */
export function circleThrough(p: XY, q: XY, r: XY): { x: number; y: number; radius: number } | null {
  const d = 2 * (p.x * (q.y - r.y) + q.x * (r.y - p.y) + r.x * (p.y - q.y))
  if (Math.abs(d) < 1e-6) return null
  const p2 = p.x * p.x + p.y * p.y
  const q2 = q.x * q.x + q.y * q.y
  const r2 = r.x * r.x + r.y * r.y
  const x = (p2 * (q.y - r.y) + q2 * (r.y - p.y) + r2 * (p.y - q.y)) / d
  const y = (p2 * (r.x - q.x) + q2 * (p.x - r.x) + r2 * (q.x - p.x)) / d
  return { x, y, radius: Math.hypot(p.x - x, p.y - y) }
}

/** The arc from `start` to `end` passing `through`: its circle, the angles to
 *  sweep between, and which way (canvas `anticlockwise`). Null when in a line. */
export function arcThrough(start: XY, end: XY, through: XY) {
  const circle = circleThrough(start, end, through)
  if (!circle) return null
  const angle = (point: XY) => Math.atan2(point.y - circle.y, point.x - circle.x)
  const from = angle(start)
  const to = angle(end)
  const via = angle(through)
  // Clockwise (on canvas, y down) from `from`, does `via` come before `to`?
  const turn = (value: number) => ((value % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const anticlockwise = turn(via - from) > turn(to - from)
  return { ...circle, from, to, anticlockwise }
}

/** Points along an arc (for hit-testing), `steps` segments. */
export function arcPoints(arc: NonNullable<ReturnType<typeof arcThrough>>, steps = 48): XY[] {
  const turn = (value: number) => ((value % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const sweep = arc.anticlockwise ? -turn(arc.from - arc.to) : turn(arc.to - arc.from)
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = arc.from + (sweep * index) / steps
    return { x: arc.x + arc.radius * Math.cos(angle), y: arc.y + arc.radius * Math.sin(angle) }
  })
}

/** The quadratic control point that puts the curve's midpoint (t = ½) at `mid`. */
export function curveControl(start: XY, end: XY, mid: XY): XY {
  return { x: 2 * mid.x - (start.x + end.x) / 2, y: 2 * mid.y - (start.y + end.y) / 2 }
}

/** Points along the quadratic start → end with control `control`. */
export function curvePoints(start: XY, control: XY, end: XY, steps = 32): XY[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps
    const u = 1 - t
    return {
      x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
      y: u * u * start.y + 2 * u * t * control.y + t * t * end.y,
    }
  })
}

/** The index a `point-<n>` handle role names (polyline, brush), or null. */
export function pointHandleIndex(role: HandleRole): number | null {
  if (!role.startsWith('point-')) return null
  const index = Number(role.slice('point-'.length))
  return Number.isInteger(index) && index >= 0 ? index : null
}

/** The middle of two chart points. */
export function midPoint(a: DrawingPoint, b: DrawingPoint): DrawingPoint {
  return { time: (a.time + b.time) / 2, price: (a.price + b.price) / 2 }
}

// ── Settings (the usual shape dialogs) ─────────────────────────────

/** A shape's Border and Background rows. `parts`: the toolbar's line buttons
 *  (the usual shape toolbars mostly leave the style out); `fillToolbar`:
 *  whether the toolbar has the background colour (the curve's and brush's don't). */
export function borderAndBackgroundRows<D extends ShapeFill>(
  parts: ReadonlyArray<'color' | 'width' | 'style'>,
  options: { label?: string; ends?: LineRow<D>['ends']; fillToolbar?: boolean } = {},
): SettingsRow<D>[] {
  const line: LineRow<D> = { type: 'line', id: 'line', label: options.label ?? 'Border', toolbar: parts }
  if (options.ends) line.ends = options.ends
  const fill: FillRow<D> = {
    type: 'fill',
    id: 'background',
    label: 'Background',
    toggle: { get: (drawing) => drawing.background, set: (drawing, on) => { drawing.background = on } },
  }
  if (options.fillToolbar === false) fill.toolbar = false
  return [line, fill]
}

/** An ellipse's or circle's Text tab: the usual colour, size, bold,
 *  italic and the text (no alignment: it sits in the middle). Reuses the
 *  stand-in's row ids, so saved templates keep applying. */
export function shapeTextRows<D extends DrawingTextFields>(): SettingsRow<D>[] {
  return [
    { type: 'textStyle', id: 'text-style', label: 'Text' },
    { type: 'text', id: 'text', label: 'Text', placeholder: 'Add text' },
  ]
}

// ── Stored optional fields ────────────────────────────────────────────────────

type Check = (value: unknown) => boolean

export const isBoolean: Check = (value) => typeof value === 'boolean'
export const isLineEndValue: Check = (value) => value === 'normal' || value === 'arrow'
const isString: Check = (value) => typeof value === 'string'
const isFiniteNumber: Check = (value) => typeof value === 'number' && Number.isFinite(value)
const isColor: Check = (value) => isStrictColor(value)
const isHAlign: Check = (value) => value === 'left' || value === 'center' || value === 'right'
const isVAlign: Check = (value) => value === 'top' || value === 'middle' || value === 'bottom'
const LINE_STATS: readonly string[] = ['price-range', 'percent-change', 'pips', 'bars', 'date-range', 'distance', 'angle']

/** The text fields (DrawingTextFields) a shape or line may store. */
export const TEXT_FIELD_CHECKS: Readonly<Record<string, Check>> = {
  text: isString,
  textColor: isColor,
  fontSize: (value) => isFiniteNumber(value) && (value as number) > 0,
  bold: isBoolean,
  italic: isBoolean,
  textAlignV: isVAlign,
  textAlignH: isHAlign,
}

/** A line's extras (extend, ends, middle point, price labels, stats). */
export const LINE_EXTRA_CHECKS: Readonly<Record<string, Check>> = {
  extendLeft: isBoolean,
  extendRight: isBoolean,
  leftEnd: isLineEndValue,
  rightEnd: isLineEndValue,
  middlePoint: isBoolean,
  priceLabels: isBoolean,
  stats: (value) => Array.isArray(value) && value.every((stat) => LINE_STATS.includes(stat as string)),
  statsPosition: isHAlign,
  alwaysShowStats: isBoolean,
}

/**
 * `drawing` without the optional fields in `checks` that hold a bad value
 * (a hand-edited or corrupted save): they fall back to their defaults
 * rather than the whole drawing being dropped. The same object when all fit.
 */
export function dropInvalid<D extends object>(drawing: D, checks: Readonly<Record<string, Check>>): D {
  const record = drawing as unknown as Record<string, unknown>
  const bad = Object.keys(checks).filter((key) => record[key] !== undefined && !checks[key](record[key]))
  if (bad.length === 0) return drawing
  const copy = { ...record }
  for (const key of bad) delete copy[key]
  return copy as unknown as D
}

// ── Line ends along a path ────────────────────────────────────────────────────

/** A point back along `points` from its end (`fromStart`: from its start) at
 *  least `distance` px away, to aim that end's arrowhead from: the path's own
 *  direction there, steadier than its last segment alone. Null when the path
 *  never gets that far from the end (then its farthest point). */
export function pointBackFrom(points: readonly XY[], fromStart: boolean, distance = 10): XY | null {
  if (points.length < 2) return null
  const ordered = fromStart ? points : [...points].reverse()
  const tip = ordered[0]
  let farthest: XY | null = null
  let best = 0
  for (let index = 1; index < ordered.length; index += 1) {
    const gap = Math.hypot(ordered[index].x - tip.x, ordered[index].y - tip.y)
    if (gap >= distance) return ordered[index]
    if (gap > best) {
      best = gap
      farthest = ordered[index]
    }
  }
  return farthest
}
