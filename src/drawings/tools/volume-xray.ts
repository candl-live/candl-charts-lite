import { formatCompact, formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLineStyle, VolumeXRayDrawing } from '../types'
import {
  autoField,
  dropInvalid,
  isBoolean,
  isColor,
  isLineStyle,
  isLineWidth,
  isNumberIn,
  isOneOf,
  isOpacity,
  onByDefault,
  toolDash,
  type FieldCheck,
} from './measure-smart-settings'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, setLineStyle, shiftPoint } from './shared'
import { MAX_PROFILE_ROWS, PROFILE_ROWS, profileRows, valueArea, volumeProfile, type VolumeProfile } from './smart-math'
import { candlesKey, DrawingCache, drawTag, pointKey } from './smart-shared'
import type { DrawingToolModule, SettingsField, ToolSettings } from './types'

/** The profile and its value area (the rows `from`–`to`; null without volume). */
export interface XRayProfile extends VolumeProfile {
  valueArea: { from: number; to: number } | null
}

const profileCache = new DrawingCache<XRayProfile>()

/** Defaults (the usual FRVP where the default had nothing to keep). */
const VALUE_AREA_PERCENT = 70
const BAR_OPACITY = 0.35
const POC_ROW_OPACITY = 0.8
/** The theme's down colour: down volume's until one is picked. */
export const XRAY_DOWN_COLOR = '#F23645'

/** The box's span in time and price. */
function spanOf(drawing: VolumeXRayDrawing): { from: number; to: number; low: number; high: number } {
  return {
    from: Math.min(drawing.a.time, drawing.b.time),
    to: Math.max(drawing.a.time, drawing.b.time),
    low: Math.min(drawing.a.price, drawing.b.price),
    high: Math.max(drawing.a.price, drawing.b.price),
  }
}

/** Its row size: set, or the box's 24th (to 6 significant digits, as the input shows it). */
function rowSizeOf(drawing: VolumeXRayDrawing): number {
  const span = spanOf(drawing)
  return drawing.rowSize ?? Number(((span.high - span.low) / PROFILE_ROWS).toPrecision(6))
}

/**
 * The box's volume profile and value area, cached until the box, the
 * candles or an input they're computed from (rows layout, number of rows, row
 * size, value area %) changes. Volume mode and the style only change how it's
 * drawn: every mode's numbers are in the one profile.
 */
export function cachedProfile(drawing: VolumeXRayDrawing, candles: readonly Candle[]): XRayProfile {
  const layout = drawing.rowsLayout ?? 'count'
  const count = drawing.rowCount ?? PROFILE_ROWS
  const size = rowSizeOf(drawing)
  const percent = drawing.valueAreaPercent ?? VALUE_AREA_PERCENT
  const key = `${pointKey(drawing.a)}|${pointKey(drawing.b)}|${layout}:${count}:${size}:${percent}|${candlesKey(candles)}`
  return profileCache.get(drawing, key, () => {
    const span = spanOf(drawing)
    const rows = profileRows(span.low, span.high, layout, count, size)
    const profile = volumeProfile(candles, span.from, span.to, span.low, span.high, rows.rowCount, rows.rowHeight)
    return { ...profile, valueArea: valueArea(profile.rows, profile.poc, percent) }
  })
}

/** The box on screen. */
function boxOf(drawing: VolumeXRayDrawing, frame: SurfaceFrame): { left: number; right: number; top: number; bottom: number } {
  const xs = [frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time)]
  const ys = [frame.priceToY(drawing.a.price), frame.priceToY(drawing.b.price)]
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

interface Segment {
  volume: number
  up: boolean
}

/** What a row's bar is made of in the volume mode: up then down, their sum, or their difference. */
function segmentsOf(drawing: VolumeXRayDrawing, profile: VolumeProfile, row: number): Segment[] {
  const mode = drawing.volumeMode ?? 'total'
  if (mode === 'up-down') return [{ volume: profile.up[row], up: true }, { volume: profile.down[row], up: false }]
  if (mode === 'delta') {
    const delta = profile.up[row] - profile.down[row]
    return [{ volume: Math.abs(delta), up: delta >= 0 }]
  }
  return [{ volume: profile.rows[row], up: true }]
}

/** The volume the longest bar stands for: the busiest row, or the largest delta. */
function scaleOf(drawing: VolumeXRayDrawing, profile: VolumeProfile): number {
  if ((drawing.volumeMode ?? 'total') !== 'delta') return profile.max
  let max = 0
  for (let row = 0; row < profile.rows.length; row += 1) max = Math.max(max, Math.abs(profile.up[row] - profile.down[row]))
  return max
}

/** The longest bar's length on screen. */
function barRoom(drawing: VolumeXRayDrawing, width: number): number {
  return drawing.profileWidth === undefined ? width : (width * drawing.profileWidth) / 100
}

const upColor = (drawing: VolumeXRayDrawing): string => drawing.upColor ?? drawing.lineColor
const upOpacity = (drawing: VolumeXRayDrawing): number => drawing.upOpacity ?? BAR_OPACITY
const downColor = (drawing: VolumeXRayDrawing): string => drawing.downColor ?? XRAY_DOWN_COLOR
const downOpacity = (drawing: VolumeXRayDrawing): number => drawing.downOpacity ?? BAR_OPACITY

/** A bar part's colour and opacity: up or down, in or out of the value area. */
function paintOf(drawing: VolumeXRayDrawing, up: boolean, inValueArea: boolean): { color: string; opacity: number } {
  if (inValueArea) {
    return up
      ? { color: drawing.valueAreaUpColor ?? upColor(drawing), opacity: drawing.valueAreaUpOpacity ?? upOpacity(drawing) }
      : { color: drawing.valueAreaDownColor ?? downColor(drawing), opacity: drawing.valueAreaDownOpacity ?? downOpacity(drawing) }
  }
  return up ? { color: upColor(drawing), opacity: upOpacity(drawing) } : { color: downColor(drawing), opacity: downOpacity(drawing) }
}

interface LevelLine {
  label: string
  price: number
  color: string
  width: number
  style: DrawingLineStyle
}

/** The POC, VAH and VAL lines that are on. */
function levelLines(drawing: VolumeXRayDrawing, profile: XRayProfile): LevelLine[] {
  const lines: LevelLine[] = []
  const line = (label: string, price: number, color: string | undefined, width: number | undefined, style: DrawingLineStyle | undefined): void => {
    lines.push({ label, price, color: color ?? drawing.lineColor, width: width ?? 1, style: style ?? 'dashed' })
  }
  if (drawing.pocOn !== false) line('POC', profile.low + (profile.poc + 0.5) * profile.rowHeight, drawing.pocColor, drawing.pocWidth, drawing.pocStyle)
  if (profile.valueArea) {
    if (drawing.vahOn === true) line('VAH', profile.low + (profile.valueArea.to + 1) * profile.rowHeight, drawing.vahColor, drawing.vahWidth, drawing.vahStyle)
    if (drawing.valOn === true) line('VAL', profile.low + profile.valueArea.from * profile.rowHeight, drawing.valColor, drawing.valWidth, drawing.valStyle)
  }
  return lines
}

// ----- settings ---------------------------------------------------------------------

const LINE_OPTIONS = { toolbar: false } as const

function levelRow(id: 'poc' | 'vah' | 'val', label: string, toggle: SettingsField<VolumeXRayDrawing, boolean>) {
  return {
    type: 'line' as const,
    id,
    label,
    toggle,
    fields: {
      color: autoField<VolumeXRayDrawing, string>(`${id}Color`, (drawing) => drawing.lineColor),
      width: autoField<VolumeXRayDrawing, number>(`${id}Width`, () => 1),
      style: autoField<VolumeXRayDrawing, DrawingLineStyle>(`${id}Style`, () => 'dashed'),
    },
    ...LINE_OPTIONS,
  }
}

function fillRow(id: string, label: string, color: SettingsField<VolumeXRayDrawing, string>, opacity: SettingsField<VolumeXRayDrawing, number>) {
  return { type: 'fill' as const, id, label, fields: { color, opacity }, toolbar: false }
}

/** The usual Fixed Range Volume Profile dialog. */
export const VOLUME_XRAY_SETTINGS: ToolSettings<VolumeXRayDrawing> = {
  inputs: [
    {
      type: 'select',
      id: 'rows-layout',
      label: 'Rows layout',
      value: 'rowsLayout',
      options: [{ value: 'count', label: 'Number of rows' }, { value: 'size', label: 'Row size' }],
      default: 'count',
    },
    { type: 'number', id: 'row-count', label: 'Number of rows', value: autoField('rowCount', () => PROFILE_ROWS), min: 1, max: MAX_PROFILE_ROWS, step: 1, default: PROFILE_ROWS },
    // In price, so it's the instrument's, not the template's.
    { type: 'number', id: 'row-size', label: 'Row size', value: autoField('rowSize', rowSizeOf), min: 0.00000001, step: 0.01, template: false },
    {
      type: 'select',
      id: 'volume',
      label: 'Volume',
      value: 'volumeMode',
      options: [{ value: 'up-down', label: 'Up/Down' }, { value: 'total', label: 'Total' }, { value: 'delta', label: 'Delta' }],
      default: 'total',
    },
    { type: 'number', id: 'value-area', label: 'Value area volume', value: autoField('valueAreaPercent', () => VALUE_AREA_PERCENT), min: 1, max: 100, step: 1, unit: '%', default: VALUE_AREA_PERCENT },
    { type: 'checkbox', id: 'extend-right', label: 'Extend right', value: 'extendRight' },
  ],
  style: [
    { type: 'group', label: 'Volume profile' },
    { type: 'checkbox', id: 'values', label: 'Values', value: 'showValues' },
    { type: 'number', id: 'width', label: 'Width (% of box)', value: autoField('profileWidth', () => 100), min: 1, max: 100, step: 1, unit: '%', default: 100 },
    {
      type: 'select',
      id: 'placement',
      label: 'Placement',
      value: 'placement',
      options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }],
      default: 'left',
    },
    fillRow('up-volume', 'Up volume', autoField('upColor', upColor), autoField('upOpacity', upOpacity)),
    fillRow('down-volume', 'Down volume', autoField('downColor', downColor), autoField('downOpacity', downOpacity)),
    fillRow('value-area-up', 'Value area up', autoField('valueAreaUpColor', upColor), autoField('valueAreaUpOpacity', upOpacity)),
    fillRow('value-area-down', 'Value area down', autoField('valueAreaDownColor', downColor), autoField('valueAreaDownOpacity', downOpacity)),
    levelRow('vah', 'VAH', 'vahOn'),
    levelRow('val', 'VAL', 'valOn'),
    levelRow('poc', 'POC', onByDefault('pocOn')),
    {
      // The stand-in's 'line' id: templates saved before this spec still restyle the box.
      type: 'line',
      id: 'line',
      label: 'Histogram box',
      toggle: onByDefault('boxOn'),
      fields: {
        color: autoField('boxColor', (drawing) => drawing.lineColor),
        width: autoField('boxWidth', (drawing) => drawing.lineWidth),
        style: autoField('boxStyle', (drawing) => drawing.lineStyle),
        opacity: autoField('boxOpacity', (drawing) => drawing.lineOpacity),
      },
      ...LINE_OPTIONS,
    },
  ],
}

const FIELD_CHECKS: Record<string, FieldCheck> = {
  rowsLayout: isOneOf(['count', 'size']),
  rowCount: isNumberIn(1, MAX_PROFILE_ROWS),
  rowSize: (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
  volumeMode: isOneOf(['up-down', 'total', 'delta']),
  valueAreaPercent: isNumberIn(1, 100),
  extendRight: isBoolean,
  showValues: isBoolean,
  profileWidth: isNumberIn(1, 100),
  placement: isOneOf(['left', 'right']),
  upColor: isColor,
  upOpacity: isOpacity,
  downColor: isColor,
  downOpacity: isOpacity,
  valueAreaUpColor: isColor,
  valueAreaUpOpacity: isOpacity,
  valueAreaDownColor: isColor,
  valueAreaDownOpacity: isOpacity,
  pocOn: isBoolean,
  pocColor: isColor,
  pocWidth: isLineWidth,
  pocStyle: isLineStyle,
  vahOn: isBoolean,
  vahColor: isColor,
  vahWidth: isLineWidth,
  vahStyle: isLineStyle,
  valOn: isBoolean,
  valColor: isColor,
  valWidth: isLineWidth,
  valStyle: isLineStyle,
  boxOn: isBoolean,
  boxColor: isColor,
  boxWidth: isLineWidth,
  boxStyle: isLineStyle,
  boxOpacity: isOpacity,
}

// ----- the tool ---------------------------------------------------------------------

/**
 * Volume X-Ray: a box dragged over the chart profiles the volume of the
 * candles inside its time span by price, in rows across its price range
 * (the usual Fixed Range Volume Profile). Bars grow from its left edge;
 * the busiest row (the point of control) is solid, with a dashed line across
 * the box and its price beside it.
 */
export const volumeXRayTool: DrawingToolModule<VolumeXRayDrawing> = {
  kind: 'volume-xray',
  label: 'Volume X-Ray',
  icon: '<path d="M4.5 3.5V20.5"/><rect x="4.5" y="5.5" width="6" height="2"/><rect x="4.5" y="9.5" width="11" height="2"/><rect x="4.5" y="13.5" width="15" height="2"/><rect x="4.5" y="17.5" width="8" height="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'volume-xray', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const box = boxOf(drawing, frame)
    const width = box.right - box.left
    if (drawing.boxOn !== false) {
      const custom = drawing.boxColor !== undefined || drawing.boxWidth !== undefined || drawing.boxStyle !== undefined || drawing.boxOpacity !== undefined
      if (custom) {
        ctx.save()
        ctx.strokeStyle = drawing.boxColor ?? drawing.lineColor
        ctx.lineWidth = drawing.boxWidth ?? drawing.lineWidth
        ctx.globalAlpha = drawing.boxOpacity ?? drawing.lineOpacity
        setLineStyle(ctx, drawing.boxStyle ?? drawing.lineStyle)
      }
      ctx.strokeRect(box.left, box.top, width, box.bottom - box.top)
      if (custom) ctx.restore()
    }
    const profile = cachedProfile(drawing, context.candles)
    if (profile.max <= 0) return
    const scale = scaleOf(drawing, profile)
    const room = barRoom(drawing, width)
    const fromRight = drawing.placement === 'right'
    const values: Array<{ x: number; y: number; text: string }> = []
    let fill: string | null = null
    for (let row = 0; row < profile.rows.length; row += 1) {
      const rowTop = frame.priceToY(profile.low + (row + 1) * profile.rowHeight)
      const rowBottom = frame.priceToY(profile.low + row * profile.rowHeight)
      const inValueArea = profile.valueArea !== null && row >= profile.valueArea.from && row <= profile.valueArea.to
      let offset = 0
      let shown = 0
      for (const segment of segmentsOf(drawing, profile, row)) {
        if (!(segment.volume > 0) || scale <= 0) continue
        const paint = paintOf(drawing, segment.up, inValueArea)
        if (paint.color !== fill) {
          ctx.fillStyle = paint.color
          fill = paint.color
        }
        ctx.globalAlpha = drawing.lineOpacity * (row === profile.poc ? POC_ROW_OPACITY : paint.opacity)
        const length = (segment.volume / scale) * room
        // A pixel's gap between rows.
        ctx.fillRect(fromRight ? box.right - offset - length : box.left + offset, Math.min(rowTop, rowBottom) + 0.5, length, Math.max(1, Math.abs(rowBottom - rowTop) - 1))
        offset += length
        shown += segment.volume
      }
      if (drawing.showValues === true && shown > 0) {
        values.push({ x: fromRight ? box.right - offset - 3 : box.left + offset + 3, y: (rowTop + rowBottom) / 2, text: formatCompact(shown) })
      }
    }
    if (values.length > 0) {
      ctx.globalAlpha = 1
      ctx.fillStyle = drawing.lineColor
      ctx.font = '400 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
      ctx.textAlign = fromRight ? 'right' : 'left'
      ctx.textBaseline = 'middle'
      for (const value of values) ctx.fillText(value.text, value.x, value.y)
    }
    const lines = levelLines(drawing, profile)
    const lineEnd = drawing.extendRight === true ? frame.plotWidth : box.right
    let stroke = drawing.lineColor
    for (const line of lines) {
      ctx.globalAlpha = drawing.lineOpacity
      ctx.lineWidth = line.width
      ctx.setLineDash(toolDash(line.style))
      if (line.color !== stroke) {
        ctx.strokeStyle = line.color
        stroke = line.color
      }
      const y = frame.priceToY(line.price)
      drawSegment(ctx, box.left, y, lineEnd, y)
    }
    for (const line of lines) {
      drawTag(ctx, frame, box.right + 6, frame.priceToY(line.price), `${line.label} ${formatPrice(line.price, context.precision)}`, line.color)
    }
    drawTag(ctx, frame, box.left + 4, box.bottom - 14, `Σ ${formatCompact(profile.total)}`, '#363a45')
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

  // On or near the box's edge, or over one of its volume bars.
  hitTest(drawing, frame, x, y, data) {
    const box = boxOf(drawing, frame)
    const radius = LINE_HIT_RADIUS
    if (x < box.left - radius || x > box.right + radius || y < box.top - radius || y > box.bottom + radius) return false
    if (x <= box.left + radius || x >= box.right - radius || y <= box.top + radius || y >= box.bottom - radius) return true
    if (!data) return true
    const profile = cachedProfile(drawing, data.candles)
    if (profile.max <= 0) return false
    const row = Math.floor((frame.yToPrice(y) - profile.low) / profile.rowHeight)
    if (row < 0 || row >= profile.rows.length) return false
    const scale = scaleOf(drawing, profile)
    if (scale <= 0) return false
    const volume = segmentsOf(drawing, profile, row).reduce((sum, segment) => sum + segment.volume, 0)
    const length = (volume / scale) * barRoom(drawing, box.right - box.left)
    return drawing.placement === 'right' ? x >= box.right - length - radius : x <= box.left + length + radius
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  normalize(drawing) {
    return dropInvalid(drawing, FIELD_CHECKS)
  },

  settings: VOLUME_XRAY_SETTINGS,
}
