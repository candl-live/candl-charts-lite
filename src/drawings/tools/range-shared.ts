import { ensureContrast } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { MeasureRangeDrawing, RangeStat } from '../types'
import { formatMeasureDuration, measureColor, measureStats, percentChange, volumeLine } from './measure-shared'
import {
  autoField,
  dropInvalid,
  isBoolean,
  isColor,
  isLineStyle,
  isLineWidth,
  isNumberIn,
  isOpacity,
  isText,
  knownEntries,
  onByDefault,
  toolDash,
  type FieldCheck,
} from './measure-smart-settings'
import { EXTEND_OPTIONS, extendField } from './settings-kit'
import { isPoint, LINE_HIT_RADIUS, pointsDistance, roundedRect, shiftPoint } from './shared'
import { DrawingCache, candlesKey, pointKey } from './smart-shared'
import type { DrawingToolModule, RenderContext, SettingsField, SettingsOption, SettingsRow, ToolSettings } from './types'

/** The arrows a tape draws over its box: up/down, across, or along the move. */
export type RangeArrows = 'vertical' | 'horizontal' | 'both' | 'diagonal'

export interface RangeToolOptions {
  arrows: RangeArrows
  /** Coloured by direction (a rise blue, a fall red), as Measure is, until a
   *  Line colour is picked; otherwise the line colour. */
  directional: boolean
  /** Its Stats checklist, in order, and what a new tape reads. */
  stats: readonly RangeStat[]
  defaultStats: readonly RangeStat[]
  /** Its Extend select: the box runs on sideways (Price Range) or up and down (Date Range). */
  extend?: 'horizontal' | 'vertical'
  /** It has a Border row (the usual Date and price range). Without one
   *  the border is always drawn, dashed, in the tape's colour. */
  border?: boolean
  /** Its own stat lines, after the shared ones (Sigma Tape's σ line). */
  extraLines?(drawing: MeasureRangeDrawing, context: RenderContext, chosen: ReadonlySet<RangeStat>): string[]
}

export const RANGE_STAT_LABELS: Record<RangeStat, string> = {
  'price-range': 'Price range',
  'percent-change': 'Percent change',
  pips: 'Change in pips',
  bars: 'Bars range',
  'date-range': 'Date/time range',
  volume: 'Volume',
  sigma: 'Standard deviations (σ, last 1,000 moves)',
  atr: 'ATR multiple (ATR 14)',
  percentile: 'Percentile (last 1,000 moves)',
}

export const RANGE_STATS: readonly RangeStat[] = Object.keys(RANGE_STAT_LABELS) as RangeStat[]

/** The label's defaults: Measure's chip. */
const LABEL_TEXT_COLOR = '#ffffff'
const LABEL_FONT_SIZE = 12
const LABEL_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const FILL_OPACITY = 0.16
const BORDER_OPACITY = 0.72

const statsCache = new DrawingCache<{ bars: number; duration: number; volume: number }>()

/** Measure's bars, time and volume for a stored tape, cached (it sums volume bar by bar). */
export function rangeStats(drawing: MeasureRangeDrawing, candles: readonly Candle[]): { bars: number; duration: number; volume: number } {
  const key = `${pointKey(drawing.a)}|${pointKey(drawing.b)}|${candlesKey(candles)}`
  return statsCache.get(drawing, key, () => measureStats(drawing.a, drawing.b, candles))
}

function fillArrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number): void {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x - size * Math.cos(angle - Math.PI / 6), y - size * Math.sin(angle - Math.PI / 6))
  ctx.lineTo(x - size * Math.cos(angle + Math.PI / 6), y - size * Math.sin(angle + Math.PI / 6))
  ctx.closePath()
  ctx.fill()
}

/** A line from (x1, y1) to (x2, y2) with a head at the end (and the start, if `both`). */
export function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, both: boolean): void {
  const length = Math.hypot(x2 - x1, y2 - y1)
  if (length < 1) return
  const size = 7
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const inset = Math.min(size * 0.8, length / 2)
  const ux = (x2 - x1) / length
  const uy = (y2 - y1) / length
  ctx.beginPath()
  ctx.moveTo(both ? x1 + ux * inset : x1, both ? y1 + uy * inset : y1)
  ctx.lineTo(x2 - ux * inset, y2 - uy * inset)
  ctx.stroke()
  fillArrowHead(ctx, x2, y2, angle, size)
  if (both) fillArrowHead(ctx, x1, y1, angle + Math.PI, size)
}

// ----- what the label reads ------------------------------------------------------

/** The stats a tape reads: its own choice (kept to its options), else its defaults. */
export function chosenStats(drawing: MeasureRangeDrawing, options: RangeToolOptions): RangeStat[] {
  return knownEntries(drawing.stats, options.stats) ?? [...options.defaultStats]
}

function sign(value: number): string {
  return value > 0 ? '+' : value < 0 ? '−' : ''
}

/**
 * The label's stat lines for the chosen stats: the price change ("+40.00
 * (+13.79%) +4000 pips"), the span ("10 bars, 10h"), the volume, then the
 * tool's own. With the defaults these are the lines each tape always read.
 */
export function rangeStatLines(
  drawing: MeasureRangeDrawing,
  context: RenderContext,
  chosen: ReadonlySet<RangeStat>,
  extraLines?: RangeToolOptions['extraLines'],
): string[] {
  const lines: string[] = []
  const delta = drawing.b.price - drawing.a.price
  const price: string[] = []
  if (chosen.has('price-range')) price.push(`${sign(delta)}${formatPrice(Math.abs(delta), context.precision)}`)
  if (chosen.has('percent-change')) {
    const percentage = percentChange(drawing.a, drawing.b)
    const text = `${sign(percentage)}${Math.abs(percentage).toFixed(2)}%`
    price.push(price.length > 0 ? `(${text})` : text)
  }
  if (chosen.has('pips')) {
    const pips = Math.round(delta * 10 ** context.precision)
    price.push(`${sign(pips)}${Math.abs(pips)} pips`)
  }
  if (price.length > 0) lines.push(price.join(' '))
  if (chosen.has('bars') || chosen.has('date-range') || chosen.has('volume')) {
    const stats = rangeStats(drawing, context.candles)
    const span: string[] = []
    if (chosen.has('bars')) span.push(`${stats.bars} ${stats.bars === 1 ? 'bar' : 'bars'}`)
    if (chosen.has('date-range')) span.push(formatMeasureDuration(stats.duration))
    if (span.length > 0) lines.push(span.join(', '))
    if (chosen.has('volume')) lines.push(volumeLine(stats.volume))
  }
  if (extraLines) lines.push(...extraLines(drawing, context, chosen))
  return lines
}

// ----- colours and drawing ---------------------------------------------------------

/** The tape's colour: picked, or by direction for the price tapes. */
export function rangeColor(drawing: MeasureRangeDrawing, directional: boolean): string {
  return directional && drawing.customColor !== true ? measureColor(drawing.a, drawing.b) : drawing.lineColor
}

function labelFont(drawing: MeasureRangeDrawing): string {
  const size = drawing.fontSize ?? LABEL_FONT_SIZE
  return `${drawing.italic === true ? 'italic ' : ''}${drawing.bold === true ? 700 : 400} ${size}px ${LABEL_FAMILY}`
}

/** The label: its lines on a chip centred on the anchor, kept inside the
 *  plot (Measure's chip, drawn with the tape's label settings). */
function drawLabel(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  anchorX: number,
  anchorY: number,
  lines: readonly string[],
  drawing: MeasureRangeDrawing,
  color: string,
): void {
  ctx.font = labelFont(drawing)
  const width = Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 18
  const lineHeight = (drawing.fontSize ?? LABEL_FONT_SIZE) + 5
  const height = lines.length * lineHeight + 10
  const left = Math.max(4, Math.min(anchorX - width / 2, frame.plotWidth - width - 4))
  const top = Math.max(4, Math.min(anchorY - height / 2, frame.plotHeight - height - 4))
  if (drawing.fillLabelBackground !== false) {
    // Opaque by default, so the shade picked for white text is the shade drawn.
    ctx.fillStyle = drawing.labelBackgroundColor ?? ensureContrast(color, LABEL_TEXT_COLOR)
    if (drawing.labelBackgroundOpacity !== undefined) ctx.globalAlpha = drawing.labelBackgroundOpacity
    roundedRect(ctx, left, top, width, height, 6)
    ctx.fill()
    if (drawing.labelBackgroundOpacity !== undefined) ctx.globalAlpha = 1
  }
  ctx.fillStyle = drawing.textColor ?? LABEL_TEXT_COLOR
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let index = 0; index < lines.length; index += 1) {
    ctx.fillText(lines[index], left + width / 2, top + 5 + lineHeight * index + lineHeight / 2)
  }
}

/** The custom text's lines (none when blank). */
function customLines(drawing: MeasureRangeDrawing): string[] {
  const text = typeof drawing.text === 'string' ? drawing.text : ''
  return text.trim() === '' ? [] : text.split('\n')
}

// ----- settings ---------------------------------------------------------------------

const STYLE_OPTIONS_VERTICAL: readonly SettingsOption<string>[] = [
  { value: 'none', label: 'Don’t extend' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'both', label: 'Both' },
]

function extendVerticalField(): SettingsField<MeasureRangeDrawing, string> {
  return {
    get: (drawing) => drawing.extendTop === true
      ? (drawing.extendBottom === true ? 'both' : 'top')
      : (drawing.extendBottom === true ? 'bottom' : 'none'),
    set: (drawing, value) => {
      drawing.extendTop = value === 'top' || value === 'both'
      drawing.extendBottom = value === 'bottom' || value === 'both'
    },
  }
}

/** The usual Price / Date / Date and price range dialog for a tape. */
export function rangeSettings(options: RangeToolOptions): ToolSettings<MeasureRangeDrawing> {
  const color = (drawing: MeasureRangeDrawing): string => rangeColor(drawing, options.directional)
  const style: SettingsRow<MeasureRangeDrawing>[] = [
    {
      type: 'line',
      id: 'line',
      label: 'Line',
      fields: {
        color: {
          get: color,
          set: (drawing, value) => {
            if (drawing.customColor !== true && value === color(drawing)) return
            drawing.lineColor = value
            if (options.directional) drawing.customColor = true
          },
        },
        width: 'lineWidth',
        style: 'lineStyle',
        opacity: 'lineOpacity',
      },
      // The usual toolbar: colour and width, no style.
      toolbar: ['color', 'width'],
    },
  ]
  if (options.border) {
    style.push({
      type: 'line',
      id: 'border',
      label: 'Border',
      toggle: onByDefault('drawBorder'),
      fields: {
        color: autoField('borderColor', color),
        width: autoField('borderWidth', () => 1),
        style: autoField<MeasureRangeDrawing, MeasureRangeDrawing['lineStyle']>('borderStyle', () => 'dashed'),
        opacity: autoField('borderOpacity', () => BORDER_OPACITY),
      },
      toolbar: false,
    })
  }
  style.push({
    type: 'fill',
    id: 'background',
    label: 'Background',
    toggle: onByDefault('fillBackground'),
    fields: { color: autoField('fillColor', color), opacity: autoField('fillOpacity', () => FILL_OPACITY) },
  })
  if (options.extend === 'horizontal') {
    style.push({ type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS })
  } else if (options.extend === 'vertical') {
    style.push({ type: 'select', id: 'extend', label: 'Extend', value: extendVerticalField(), options: STYLE_OPTIONS_VERTICAL })
  }
  style.push(
    {
      type: 'checklist',
      id: 'stats',
      label: 'Stats',
      value: {
        get: (drawing) => chosenStats(drawing, options),
        set: (drawing, value) => {
          drawing.stats = value as RangeStat[]
        },
      },
      options: options.stats.map((stat) => ({ value: stat, label: RANGE_STAT_LABELS[stat] })),
    },
    {
      type: 'textStyle',
      id: 'label',
      label: 'Label',
      fields: {
        color: autoField('textColor', () => LABEL_TEXT_COLOR),
        size: autoField('fontSize', () => LABEL_FONT_SIZE),
        bold: autoField('bold', () => false),
        italic: autoField('italic', () => false),
      },
    },
    {
      type: 'fill',
      id: 'label-background',
      label: 'Label background',
      toggle: onByDefault('fillLabelBackground'),
      fields: {
        color: autoField('labelBackgroundColor', (drawing) => ensureContrast(color(drawing), LABEL_TEXT_COLOR)),
        opacity: autoField('labelBackgroundOpacity', () => 1),
      },
      toolbar: false,
    },
  )
  return {
    style,
    text: [{ type: 'text', id: 'text', label: 'Text', placeholder: 'Add text' }],
  }
}

/** The stored settings fields' checks (normalize drops the ones that fail). */
const FIELD_CHECKS: Record<string, FieldCheck> = {
  customColor: isBoolean,
  fillBackground: isBoolean,
  fillColor: isColor,
  fillOpacity: isOpacity,
  drawBorder: isBoolean,
  borderColor: isColor,
  borderWidth: isLineWidth,
  borderStyle: isLineStyle,
  borderOpacity: isOpacity,
  extendLeft: isBoolean,
  extendRight: isBoolean,
  extendTop: isBoolean,
  extendBottom: isBoolean,
  textColor: isColor,
  fontSize: isNumberIn(6, 72),
  bold: isBoolean,
  italic: isBoolean,
  fillLabelBackground: isBoolean,
  labelBackgroundColor: isColor,
  labelBackgroundOpacity: isOpacity,
  text: isText,
}

/** A stored tape with its malformed settings dropped and unknown stats filtered out. */
export function normalizeRange(drawing: MeasureRangeDrawing): MeasureRangeDrawing {
  let next = dropInvalid(drawing, FIELD_CHECKS)
  if (next.stats !== undefined) {
    const stats = knownEntries(next.stats, RANGE_STATS)
    if (!stats || stats.length !== (next.stats as unknown[]).length) {
      next = { ...next }
      if (stats) next.stats = stats
      else delete next.stats
    }
  }
  return next
}

// ----- the tool ---------------------------------------------------------------------

/**
 * Measure's persisted siblings: a box dragged from a to b, drawn as Measure's
 * tape with arrows across it and a label reading what lies between (each tool
 * picks the stats it offers). Its settings are the usual ranges'.
 */
export function createRangeTool(
  kind: MeasureRangeDrawing['kind'],
  label: string,
  icon: string,
  options: RangeToolOptions,
): DrawingToolModule<MeasureRangeDrawing> {
  return {
    kind,
    label,
    icon,
    placement: 'draft',

    create(base, point) {
      return { ...base, kind, a: point, b: { ...point } }
    },

    updateDraft(drawing, point) {
      drawing.b = point
    },

    hasSize(drawing, frame) {
      return pointsDistance(frame, drawing.a, drawing.b) >= 4
    },

    render(ctx, frame, drawing, context) {
      const ax = frame.timeToX(drawing.a.time)
      const ay = frame.priceToY(drawing.a.price)
      const bx = frame.timeToX(drawing.b.time)
      const by = frame.priceToY(drawing.b.price)
      const width = Math.abs(bx - ax)
      const height = Math.abs(by - ay)
      const color = rangeColor(drawing, options.directional)

      // The box, run on to the plot's edges where it's extended.
      let left = Math.min(ax, bx)
      let top = Math.min(ay, by)
      let boxWidth = width
      let boxHeight = height
      if (options.extend === 'horizontal' && (drawing.extendLeft === true || drawing.extendRight === true)) {
        const right = drawing.extendRight === true ? frame.plotWidth : left + width
        if (drawing.extendLeft === true) left = 0
        boxWidth = right - left
      } else if (options.extend === 'vertical' && (drawing.extendTop === true || drawing.extendBottom === true)) {
        const bottom = drawing.extendBottom === true ? frame.plotHeight : top + height
        if (drawing.extendTop === true) top = 0
        boxHeight = bottom - top
      }
      if (drawing.fillBackground !== false) {
        ctx.fillStyle = drawing.fillColor ?? color
        ctx.globalAlpha = drawing.fillOpacity ?? FILL_OPACITY
        ctx.fillRect(left, top, Math.max(1, boxWidth), Math.max(1, boxHeight))
      }
      let stroke: string | null = null
      if (!options.border || drawing.drawBorder !== false) {
        stroke = (options.border ? drawing.borderColor : undefined) ?? color
        ctx.globalAlpha = (options.border ? drawing.borderOpacity : undefined) ?? BORDER_OPACITY
        ctx.strokeStyle = stroke
        ctx.lineWidth = (options.border ? drawing.borderWidth : undefined) ?? 1
        ctx.setLineDash(toolDash((options.border ? drawing.borderStyle : undefined) ?? 'dashed'))
        ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(boxWidth)), Math.max(1, Math.round(boxHeight)))
      }

      // The arrows, in the Line's colour, width and style.
      ctx.globalAlpha = drawing.lineOpacity
      ctx.setLineDash(toolDash(drawing.lineStyle))
      ctx.lineWidth = Math.max(1, drawing.lineWidth)
      ctx.fillStyle = color
      if (stroke !== color) ctx.strokeStyle = color
      const middleX = (ax + bx) / 2
      const middleY = (ay + by) / 2
      if (options.arrows === 'vertical' || options.arrows === 'both') drawArrow(ctx, middleX, ay, middleX, by, false)
      if (options.arrows === 'horizontal' || options.arrows === 'both') drawArrow(ctx, ax, middleY, bx, middleY, false)
      if (options.arrows === 'diagonal') drawArrow(ctx, ax, ay, bx, by, false)

      if (Math.hypot(width, height) < 4) return
      const lines = [...customLines(drawing), ...rangeStatLines(drawing, context, new Set(chosenStats(drawing, options)), options.extraLines)]
      if (lines.length === 0) return
      ctx.globalAlpha = 1
      drawLabel(ctx, frame, middleX, middleY, lines, drawing, color)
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

    move(drawing, original, deltaTime, deltaPrice) {
      drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
      drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    },

    // Anywhere on the box, or just off its edge.
    hitTest(drawing, frame, x, y) {
      const xs = [frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time)]
      const ys = [frame.priceToY(drawing.a.price), frame.priceToY(drawing.b.price)]
      return x >= Math.min(...xs) - LINE_HIT_RADIUS && x <= Math.max(...xs) + LINE_HIT_RADIUS
        && y >= Math.min(...ys) - LINE_HIT_RADIUS && y <= Math.max(...ys) + LINE_HIT_RADIUS
    },

    isPersisted(value) {
      return isPoint(value.a) && isPoint(value.b)
    },

    normalize: normalizeRange,

    settings: rangeSettings(options),
  }
}
