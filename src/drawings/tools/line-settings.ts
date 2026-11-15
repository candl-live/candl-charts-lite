import { readableTextOn } from '../../chart/contrast'
import { formatFullTime } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing, DrawingLevel, DrawingLineStyle, DrawingPoint, LineStat, LineToolExtras, RayDrawing, TextHAlign } from '../types'
import { MAX_FONT_SIZE, MIN_FONT_SIZE } from './annotation-shared'
import { LABEL_FONT, toScreen, type ScreenPoint } from './line-shared'
import { drawLineEnd, drawLineStats, drawMiddlePoint, drawPriceTag, LINE_STAT_OPTIONS, priceText } from './line-stats'
import { EXTEND_OPTIONS, extendField, TEXT_H_OPTIONS, TEXT_V_OPTIONS } from './settings-kit'
import { roundedRect, setLineStyle } from './shared'
import type { RenderContext, SettingsField, SettingsOption, SettingsRow } from './types'
import { isColor } from '../../core/color'

// The settings the line, channel, pitchfork and Gann tools share (the classic
// port's family): their Style rows, drawing what those rows turn on, and
// dropping stored values that don't fit (normalize). Every field is optional
// and absent on a new drawing, so a drawing nobody touched renders as it
// always did: each tool keeps its legacy path for absent fields.

// ----- validation (normalize) ------------------------------------------------

export type FieldCheck = (value: unknown) => boolean

export const isBoolean: FieldCheck = (value) => typeof value === 'boolean'
export const isFiniteNumber: FieldCheck = (value) => typeof value === 'number' && Number.isFinite(value)
export const isColorString: FieldCheck = (value) => isColor(value)
export const isLineEndValue: FieldCheck = (value) => value === 'normal' || value === 'arrow'
export const isLineStyleValue: FieldCheck = (value) => value === 'solid' || value === 'dashed' || value === 'dotted'
export const isHAlign: FieldCheck = (value) => TEXT_H_OPTIONS.some((option) => option.value === value)
export const isVAlign: FieldCheck = (value) => TEXT_V_OPTIONS.some((option) => option.value === value)
export const isText: FieldCheck = (value) => typeof value === 'string' && value.length <= 2000
export const isStatList: FieldCheck = (value) => Array.isArray(value)
  && value.every((stat) => LINE_STAT_OPTIONS.some((option) => option.value === stat))
export function inRange(min: number, max: number): FieldCheck {
  return (value) => isFiniteNumber(value) && (value as number) >= min && (value as number) <= max
}
export function oneOf(values: readonly unknown[]): FieldCheck {
  return (value) => values.includes(value)
}

/** A level table: at most 48 levels, each with on, a finite value and a colour. */
export const isLevelList: FieldCheck = (value) => Array.isArray(value) && value.length <= 48 && value.every((level) => (
  level !== null && typeof level === 'object'
  && isBoolean((level as DrawingLevel).on)
  && isFiniteNumber((level as DrawingLevel).value)
  && isColorString((level as DrawingLevel).color)
  && ((level as DrawingLevel).width === undefined || inRange(1, 4)((level as DrawingLevel).width))
  && ((level as DrawingLevel).style === undefined || isLineStyleValue((level as DrawingLevel).style))
  && ((level as DrawingLevel).label === undefined || (typeof (level as DrawingLevel).label === 'string' && ((level as DrawingLevel).label as string).length <= 32))
))

/** The text a line or channel carries (DrawingTextFields). */
export const TEXT_CHECKS: Record<string, FieldCheck> = {
  text: isText,
  textColor: isColorString,
  fontSize: inRange(MIN_FONT_SIZE, MAX_FONT_SIZE),
  bold: isBoolean,
  italic: isBoolean,
  textAlignV: isVAlign,
  textAlignH: isHAlign,
}

/** The trend-line extras (LineToolExtras) and extend flags. */
export const LINE_EXTRA_CHECKS: Record<string, FieldCheck> = {
  extendLeft: isBoolean,
  extendRight: isBoolean,
  middlePoint: isBoolean,
  priceLabels: isBoolean,
  leftEnd: isLineEndValue,
  rightEnd: isLineEndValue,
  stats: isStatList,
  statsPosition: isHAlign,
  alwaysShowStats: isBoolean,
}

/** A fill of its own (LineToolFill). */
export const FILL_CHECKS: Record<string, FieldCheck> = {
  background: isBoolean,
  fillColor: isColorString,
  fillOpacity: inRange(0, 1),
}

/**
 * Deletes each of `checks`' fields the drawing has with a value that fails
 * its check: an old or hand-edited save loses the bad setting, not the
 * drawing. Fields it lacks stay absent, so a fresh drawing comes back equal.
 */
export function dropInvalid<D extends Drawing>(drawing: D, ...checks: Array<Record<string, FieldCheck>>): D {
  const record = drawing as unknown as Record<string, unknown>
  for (const table of checks) {
    for (const [key, check] of Object.entries(table)) {
      if (record[key] !== undefined && !check(record[key])) delete record[key]
    }
  }
  return drawing
}

// ----- fields -------------------------------------------------------------------

/** A boolean that reads as on until it's turned off (absent: true). */
export function onUnlessOff<D>(key: keyof D & string): SettingsField<D, boolean> {
  return {
    get: (drawing) => (drawing as Record<string, unknown>)[key] !== false,
    set: (drawing, value) => { (drawing as Record<string, unknown>)[key] = value },
  }
}

/** A value read with a default when absent (a field is otherwise read as-is). */
export function withDefault<D, V>(key: keyof D & string, fallback: (drawing: D) => V): SettingsField<D, V> {
  return {
    get: (drawing) => ((drawing as Record<string, unknown>)[key] as V | undefined) ?? fallback(drawing),
    set: (drawing, value) => { (drawing as Record<string, unknown>)[key] = value },
  }
}

/** A level table that reads as `defaults` until one is written. */
export function levelsField<D>(key: keyof D & string, defaults: (drawing: D) => DrawingLevel[]): SettingsField<D, DrawingLevel[]> {
  return {
    get: (drawing) => {
      const stored = (drawing as Record<string, unknown>)[key]
      return Array.isArray(stored) ? (stored as DrawingLevel[]) : defaults(drawing)
    },
    set: (drawing, value) => { (drawing as Record<string, unknown>)[key] = value.map((level) => ({ ...level })) },
  }
}

/** Transparency 0–100 % stored as is (absent: `fallback`). */
export function transparencyRow<D>(id: string, label: string, key: keyof D & string, fallback: number): SettingsRow<D> {
  return { type: 'number', id, label, value: withDefault<D, number>(key, () => fallback), min: 0, max: 100, step: 1, unit: '%', default: fallback }
}

// ----- rows ----------------------------------------------------------------------

/** The Stats options a channel offers (the usual layout: price range, date/time range, bars range). */
export const CHANNEL_STAT_OPTIONS: readonly SettingsOption<LineStat>[] = LINE_STAT_OPTIONS
  .filter((option) => option.value === 'price-range' || option.value === 'date-range' || option.value === 'bars')

/** The Stats options the trend angle offers (price range, percent change, pips, bars range). */
export const TREND_ANGLE_STAT_OPTIONS: readonly SettingsOption<LineStat>[] = LINE_STAT_OPTIONS
  .filter((option) => ['price-range', 'percent-change', 'pips', 'bars'].includes(option.value))

interface LineRowsOptions<D> {
  /** Line ends on the Line row (default true). */
  ends?: boolean
  /** The Stats checklist's options (default all seven). */
  statOptions?: readonly SettingsOption<LineStat>[]
  /** How absent stats fields read (default: none, right, off). */
  stats?: SettingsField<D, string[]>
  statsPosition?: TextHAlign
  alwaysShowStats?: SettingsField<D, boolean>
}

/**
 * A line tool's Style tab, as the usual trend-line dialog has it: Line
 * (with line ends), Extend, Middle point, Price labels, Stats, Stats
 * position, Always show stats. Row ids match the trend line's.
 */
export function lineStyleRows<D extends LineToolExtras & { extendLeft?: boolean; extendRight?: boolean }>(
  options: LineRowsOptions<D> = {},
): SettingsRow<D>[] {
  // Built over the ray's type (every line tool has these keys) and handed out as D's.
  type L = RayDrawing
  const rows: SettingsRow<L>[] = [
    options.ends === false
      ? { type: 'line', id: 'line', label: 'Line' }
      : { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: 'rightEnd' } },
    { type: 'select', id: 'extend', label: 'Extend', value: extendField<L>(), options: EXTEND_OPTIONS },
    { type: 'checkbox', id: 'middle-point', label: 'Middle point', value: 'middlePoint' },
    { type: 'checkbox', id: 'price-labels', label: 'Price labels', value: 'priceLabels' },
    {
      type: 'checklist', id: 'stats', label: 'Stats',
      value: (options.stats ?? 'stats') as SettingsField<L, string[]>, options: options.statOptions ?? LINE_STAT_OPTIONS,
    },
    {
      type: 'select', id: 'stats-position', label: 'Stats position',
      value: 'statsPosition', options: TEXT_H_OPTIONS, default: options.statsPosition ?? 'right',
    },
    {
      type: 'checkbox', id: 'always-show-stats', label: 'Always show stats',
      value: (options.alwaysShowStats ?? 'alwaysShowStats') as SettingsField<L, boolean>,
    },
  ]
  return rows as unknown as SettingsRow<D>[]
}

// ----- drawing -------------------------------------------------------------------

interface LineExtrasOwner extends LineToolExtras {
  a: DrawingPoint
  b: DrawingPoint
  lineColor: string
  lineWidth: number
}

/**
 * What a line's Style tab turns on, over the line a→b: its ends, middle
 * point, price tags and stats box (shown when hovered or selected unless
 * always shown). Each is off while its field is absent, so this draws
 * nothing on a new line.
 */
export function drawLineExtras(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: LineExtrasOwner,
  context: RenderContext,
  stats: readonly LineStat[] = Array.isArray(drawing.stats) ? drawing.stats : [],
  statsPosition: TextHAlign = drawing.statsPosition ?? 'right',
  alwaysShowStats = drawing.alwaysShowStats === true,
): void {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const color = drawing.lineColor
  drawLineEnd(ctx, drawing.leftEnd, b, a, color, drawing.lineWidth)
  drawLineEnd(ctx, drawing.rightEnd, a, b, color, drawing.lineWidth)
  if (drawing.middlePoint === true) drawMiddlePoint(ctx, a, b, color)
  if (drawing.priceLabels === true) drawEndPrices(ctx, drawing.a, drawing.b, a, b, color, context.precision)
  if (stats.length > 0 && (alwaysShowStats || context.isSelected() || context.isHovered())) {
    drawLineStats(ctx, frame, drawing.a, drawing.b, context.precision, stats, statsPosition, color)
  }
}

/** Tags with a→b's end prices: the higher end's above it, the lower's below. */
export function drawEndPrices(
  ctx: CanvasRenderingContext2D,
  pa: DrawingPoint, pb: DrawingPoint, a: ScreenPoint, b: ScreenPoint,
  color: string, precision: number,
): void {
  drawPriceTag(ctx, priceText(pa.price, precision), a.x, a.y, color, a.y > b.y)
  drawPriceTag(ctx, priceText(pb.price, precision), b.x, b.y, color, b.y >= a.y)
}

/** A tag on the plot's right edge at `y` (the price axis is outside the clip). */
export function drawEdgePriceTag(ctx: CanvasRenderingContext2D, text: string, right: number, y: number, color: string): void {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const width = ctx.measureText(text).width + 10
  const height = 17
  roundedRect(ctx, right - width - 2, y - height / 2, width, height, 3)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = readableTextOn(color)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, right - width / 2 - 2, y + 0.5)
  ctx.restore()
}

/** A tag on the plot's bottom edge at `x` with the time there. */
export function drawEdgeTimeTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, time: number, x: number, color: string): void {
  const text = formatFullTime(time, frame.ts.intervalMs, frame.time)
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = LABEL_FONT
  const width = ctx.measureText(text).width + 10
  const height = 17
  const left = Math.max(0, Math.min(frame.plotWidth - width, x - width / 2))
  roundedRect(ctx, left, frame.plotHeight - height - 2, width, height, 3)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = readableTextOn(color)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + width / 2, frame.plotHeight - height / 2 - 1.5)
  ctx.restore()
}

/** Strokes p→q in a level's colour, width and style (unset: the drawing's). */
export function strokeStyled(
  ctx: CanvasRenderingContext2D,
  p: ScreenPoint, q: ScreenPoint,
  color: string, width: number, style: DrawingLineStyle,
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  setLineStyle(ctx, style)
  ctx.beginPath()
  ctx.moveTo(p.x, p.y)
  ctx.lineTo(q.x, q.y)
  ctx.stroke()
  ctx.restore()
}

/** Fills a polygon in `color` at `alpha` (already including the drawing's opacity). */
export function fillPolygon(ctx: CanvasRenderingContext2D, points: readonly ScreenPoint[], color: string, alpha: number): void {
  if (points.length < 3 || alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A level's coefficient as its table prints it (0.382, 1.5, 2). */
export function formatLevel(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}
