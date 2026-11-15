import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { AnchoredVwapDrawing, DrawingLineStyle, VwapBandSettings, VwapSource } from '../types'
import {
  dropInvalid,
  isBoolean,
  isColor,
  isLineStyle,
  isLineWidth,
  isNumberIn,
  isOneOf,
  isOpacity,
  onByDefault,
  type FieldCheck,
} from './measure-smart-settings'
import { isPoint, LINE_HIT_RADIUS, pointSegmentDistance, setLineStyle, shiftPoint } from './shared'
import { anchoredVwap, lowerBound, vwapBand, type AnchoredVwap } from './smart-math'
import { candlesKey, DrawingCache, drawTag } from './smart-shared'
import type { DrawingToolModule, SettingsField, SettingsOption, SettingsRow, ToolSettings } from './types'

const vwapCache = new DrawingCache<AnchoredVwap | null>()

export const VWAP_SOURCES: readonly SettingsOption<VwapSource>[] = [
  { value: 'hlc3', label: '(H + L + C)/3' },
  { value: 'hl2', label: '(H + L)/2' },
  { value: 'ohlc4', label: '(O + H + L + C)/4' },
  { value: 'hlcc4', label: '(H + L + C + C)/4' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'close', label: 'Close' },
]

/** The usual three bands. */
export const VWAP_BAND_COUNT = 3
/** A band line's opacity and the fill's, until set (the default's ±1σ band). */
const BAND_LINE_OPACITY = 0.5
const BAND_FILL_OPACITY = 0.08

/**
 * The VWAP from the drawing's anchor, cached until the anchor, the candles
 * or an input it's computed from (source, bands mode: percentage bands need
 * no σ) changes. The band multipliers only scale σ at draw time.
 */
export function cachedAnchoredVwap(drawing: AnchoredVwapDrawing, candles: readonly Candle[]): AnchoredVwap | null {
  const source = drawing.source ?? 'hlc3'
  const mode = drawing.bandsMode ?? 'stdev'
  return vwapCache.get(drawing, `${drawing.anchor.time}|${source}|${mode}|${candlesKey(candles)}`, () => anchoredVwap(candles, drawing.anchor.time, source, mode === 'stdev'))
}

/** Band `index` (0–2) as it draws: every part's stored value or default. */
export interface ResolvedBand {
  on: boolean
  multiplier: number
  upper: { on: boolean; color: string; width: number; style: DrawingLineStyle; opacity: number }
  lower: { on: boolean; color: string; width: number; style: DrawingLineStyle; opacity: number }
  fill: { on: boolean; color: string; opacity: number }
}

export function resolvedBand(drawing: AnchoredVwapDrawing, index: number): ResolvedBand {
  const band: VwapBandSettings = (Array.isArray(drawing.bands) ? drawing.bands[index] : undefined) ?? {}
  const line = (side: 'upper' | 'lower') => ({
    on: band[`${side}On`] !== false,
    color: band[`${side}Color`] ?? drawing.lineColor,
    width: band[`${side}Width`] ?? 1,
    style: band[`${side}Style`] ?? 'solid',
    opacity: band[`${side}Opacity`] ?? BAND_LINE_OPACITY,
  })
  return {
    on: band.on ?? index === 0,
    multiplier: band.multiplier ?? index + 1,
    upper: line('upper'),
    lower: line('lower'),
    fill: { on: band.fillOn !== false, color: band.fillColor ?? drawing.lineColor, opacity: band.fillOpacity ?? BAND_FILL_OPACITY },
  }
}

/** The k range (into the series) of the candles on screen, one either side to reach the edges. */
function visibleRange(frame: SurfaceFrame, candles: readonly Candle[], series: AnchoredVwap): { from: number; to: number } {
  const count = series.vwap.length
  const left = lowerBound(candles, frame.xToTime(0)) - 1 - series.start
  const right = lowerBound(candles, frame.xToTime(frame.plotWidth)) + 1 - series.start
  return { from: Math.max(0, left), to: Math.min(count - 1, right) }
}

/** A line through `price(k)` over [from, to]. */
function tracePath(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, candles: readonly Candle[], series: AnchoredVwap, from: number, to: number, price: (k: number) => number): void {
  ctx.beginPath()
  for (let k = from; k <= to; k += 1) {
    const x = frame.timeToX(candles[series.start + k].time)
    const y = frame.priceToY(price(k))
    if (k === from) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

/** The anchor's flag: a pole and pennant above the VWAP's first point. */
function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x + 0.5, y - 3)
  ctx.lineTo(x + 0.5, y - 16)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x + 0.5, y - 16)
  ctx.lineTo(x + 10, y - 13)
  ctx.lineTo(x + 0.5, y - 10)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, 2.5, 0, Math.PI * 2)
  ctx.fill()
}

/** Sets only what changed, so a default VWAP draws the very calls it always did. */
function pen(ctx: CanvasRenderingContext2D, stroke: string) {
  let width: number | null = null
  let alpha: number | null = null
  let dash: DrawingLineStyle = 'solid'
  const colorAndDash = (color: string, style: DrawingLineStyle): void => {
    if (color !== stroke) ctx.strokeStyle = stroke = color
    if (style !== dash) {
      dash = style
      if (dash === 'solid') ctx.setLineDash([])
      else setLineStyle(ctx, dash)
    }
  }
  return {
    line(line: { width: number; alpha: number; color: string; style: DrawingLineStyle }): void {
      if (line.width !== width) ctx.lineWidth = width = line.width
      if (line.alpha !== alpha) ctx.globalAlpha = alpha = line.alpha
      colorAndDash(line.color, line.style)
    },
    colorAndDash,
  }
}

// ----- settings ---------------------------------------------------------------------

type BandKey = keyof VwapBandSettings

/** A part of band `index`, read with its default and written into `bands`
 *  (the list grows to reach it; other bands and parts stay as they are). */
function bandField<V>(index: number, key: BandKey, fallback: (band: ResolvedBand) => V): SettingsField<AnchoredVwapDrawing, V> {
  return {
    get: (drawing) => fallback(resolvedBand(drawing, index)),
    set: (drawing, value) => {
      if (value === fallback(resolvedBand(drawing, index)) && (drawing.bands?.[index]?.[key] === undefined)) return
      const bands: VwapBandSettings[] = Array.isArray(drawing.bands) ? drawing.bands.map((band) => ({ ...band })) : []
      while (bands.length <= index) bands.push({})
      ;(bands[index] as Record<string, unknown>)[key] = value
      drawing.bands = bands
    },
  }
}

function bandLineRow(index: number, side: 'upper' | 'lower'): SettingsRow<AnchoredVwapDrawing> {
  const n = index + 1
  return {
    type: 'line',
    id: `${side}-${n}`,
    label: `${side === 'upper' ? 'Upper' : 'Lower'} band #${n}`,
    toggle: bandField(index, `${side}On`, (band) => band[side].on),
    fields: {
      color: bandField(index, `${side}Color`, (band) => band[side].color),
      width: bandField(index, `${side}Width`, (band) => band[side].width),
      style: bandField(index, `${side}Style`, (band) => band[side].style),
      opacity: bandField(index, `${side}Opacity`, (band) => band[side].opacity),
    },
    toolbar: false,
  }
}

const BAND_INDEXES = Array.from({ length: VWAP_BAND_COUNT }, (_, index) => index)

/** The usual Anchored VWAP dialog. */
export const ANCHORED_VWAP_SETTINGS: ToolSettings<AnchoredVwapDrawing> = {
  inputs: [
    {
      type: 'select',
      id: 'bands-mode',
      label: 'Bands calculation mode',
      value: 'bandsMode',
      options: [{ value: 'stdev', label: 'Standard deviation' }, { value: 'percentage', label: 'Percentage' }],
      default: 'stdev',
    },
    ...BAND_INDEXES.flatMap((index): SettingsRow<AnchoredVwapDrawing>[] => [
      { type: 'checkbox', id: `band-${index + 1}`, label: `Bands multiplier #${index + 1}`, value: bandField(index, 'on', (band) => band.on) },
      {
        type: 'number',
        id: `band-${index + 1}-multiplier`,
        label: `Multiplier #${index + 1}`,
        value: bandField(index, 'multiplier', (band) => band.multiplier),
        min: 0,
        max: 100,
        step: 0.1,
        default: index + 1,
      },
    ]),
    { type: 'select', id: 'source', label: 'Source', value: 'source', options: VWAP_SOURCES, default: 'hlc3' },
  ],
  style: [
    // The stand-in's 'line' id; the usual toolbar has its colour and width.
    { type: 'line', id: 'line', label: 'VWAP', toolbar: ['color', 'width'] },
    ...BAND_INDEXES.flatMap((index) => [bandLineRow(index, 'upper'), bandLineRow(index, 'lower')]),
    ...BAND_INDEXES.map((index): SettingsRow<AnchoredVwapDrawing> => ({
      type: 'fill',
      id: `background-${index + 1}`,
      label: `Background #${index + 1}`,
      toggle: bandField(index, 'fillOn', (band) => band.fill.on),
      fields: {
        color: bandField(index, 'fillColor', (band) => band.fill.color),
        opacity: bandField(index, 'fillOpacity', (band) => band.fill.opacity),
      },
      toolbar: false,
    })),
    { type: 'checkbox', id: 'price-label', label: 'Price label', value: onByDefault('priceLabel') },
  ],
}

const BAND_CHECKS: Record<string, FieldCheck> = {
  on: isBoolean,
  multiplier: isNumberIn(0, 100),
  upperOn: isBoolean,
  upperColor: isColor,
  upperWidth: isLineWidth,
  upperStyle: isLineStyle,
  upperOpacity: isOpacity,
  lowerOn: isBoolean,
  lowerColor: isColor,
  lowerWidth: isLineWidth,
  lowerStyle: isLineStyle,
  lowerOpacity: isOpacity,
  fillOn: isBoolean,
  fillColor: isColor,
  fillOpacity: isOpacity,
}

const FIELD_CHECKS: Record<string, FieldCheck> = {
  source: isOneOf(VWAP_SOURCES.map((option) => option.value)),
  bandsMode: isOneOf(['stdev', 'percentage']),
  priceLabel: isBoolean,
  bands: (value) => Array.isArray(value) && value.length <= VWAP_BAND_COUNT,
}

/** A stored VWAP with malformed settings dropped (a bad band part falls back to its default). */
export function normalizeAnchoredVwap(drawing: AnchoredVwapDrawing): AnchoredVwapDrawing {
  const next = dropInvalid(drawing, FIELD_CHECKS)
  if (!Array.isArray(next.bands)) return next
  const bands = next.bands.map((band) => (band !== null && typeof band === 'object' && !Array.isArray(band) ? dropInvalid(band, BAND_CHECKS) : {}))
  return bands.every((band, index) => band === next.bands?.[index]) ? next : { ...next, bands }
}

// ----- the tool ---------------------------------------------------------------------

/**
 * Anchored VWAP: one press anchors it on the nearest candle, and from there to
 * the newest candle it plots the volume-weighted average of its source
 * (typical price by default), with up to three σ (or percentage) bands, the
 * first on. Dragging the anchor re-anchors it.
 */
export const anchoredVwapTool: DrawingToolModule<AnchoredVwapDrawing> = {
  kind: 'anchored-vwap',
  label: 'Anchored VWAP',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M5.5 3.5V12.5M5.5 16.5V20.5"/></g><path d="M7.5 14.5C11 14.5 10.5 8.5 14 8.5S17.5 11.5 20.5 10.5"/><circle cx="5.5" cy="14.5" r="2"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'anchored-vwap', anchor: point }
  },

  updateDraft(drawing, point) {
    drawing.anchor = point
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing, context) {
    const candles = context.candles
    const series = cachedAnchoredVwap(drawing, candles)
    if (!series) return
    const color = drawing.lineColor
    const first = { x: frame.timeToX(candles[series.start].time), y: frame.priceToY(series.vwap[0]) }
    const count = series.vwap.length
    const { from, to } = visibleRange(frame, candles, series)
    const mode = drawing.bandsMode ?? 'stdev'
    const bands = BAND_INDEXES.map((index) => resolvedBand(drawing, index)).filter((band) => band.on)
    ctx.setLineDash([])
    ctx.lineJoin = 'round'
    if (count > 1 && from < to) {
      // Each band's fill, the outer ones first: its upper line forwards, its lower one back.
      for (const band of [...bands].reverse()) {
        if (!band.fill.on) continue
        ctx.beginPath()
        for (let k = from; k <= to; k += 1) {
          const x = frame.timeToX(candles[series.start + k].time)
          const y = frame.priceToY(vwapBand(series, k, mode, band.multiplier, 1))
          if (k === from) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        for (let k = to; k >= from; k -= 1) {
          ctx.lineTo(frame.timeToX(candles[series.start + k].time), frame.priceToY(vwapBand(series, k, mode, band.multiplier, -1)))
        }
        ctx.closePath()
        ctx.fillStyle = band.fill.color
        ctx.globalAlpha = drawing.lineOpacity * band.fill.opacity
        ctx.fill()
      }
      const stroke = pen(ctx, color)
      for (const band of bands) {
        for (const [line, side] of [[band.upper, 1], [band.lower, -1]] as const) {
          if (!line.on) continue
          stroke.line({ width: line.width, alpha: drawing.lineOpacity * line.opacity, color: line.color, style: line.style })
          tracePath(ctx, frame, candles, series, from, to, (k) => vwapBand(series, k, mode, band.multiplier, side))
        }
      }
      // The VWAP a pixel bolder than its width says, as it always was.
      ctx.globalAlpha = drawing.lineOpacity
      ctx.lineWidth = drawing.lineWidth + 1
      stroke.colorAndDash(color, drawing.lineStyle)
      tracePath(ctx, frame, candles, series, from, to, (k) => series.vwap[k])
    } else if (count === 1) {
      // Anchored on the newest candle: a dot until more arrive.
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(first.x, first.y, drawing.lineWidth + 1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = drawing.lineOpacity
    if (drawing.lineStyle !== 'solid') ctx.setLineDash([])
    drawFlag(ctx, first.x, first.y, color)
    if (drawing.priceLabel === false) return
    const last = series.vwap[count - 1]
    drawTag(ctx, frame, frame.timeToX(candles[candles.length - 1].time) + 8, frame.priceToY(last), `AVWAP ${formatPrice(last, context.precision)}`, color)
  },

  // On the VWAP's first point when the candles are known; otherwise where it was anchored.
  handles(drawing, frame, data) {
    const series = data ? cachedAnchoredVwap(drawing, data.candles) : null
    if (!series || !data) return [{ x: frame.timeToX(drawing.anchor.time), y: frame.priceToY(drawing.anchor.price), role: 'a' }]
    return [{ x: frame.timeToX(data.candles[series.start].time), y: frame.priceToY(series.vwap[0]), role: 'a' }]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.anchor = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.anchor = shiftPoint(original.anchor, deltaTime, deltaPrice)
  },

  // On the VWAP line: only the few segments around x are measured.
  hitTest(drawing, frame, x, y, data) {
    const anchorX = frame.timeToX(drawing.anchor.time)
    const series = data ? cachedAnchoredVwap(drawing, data.candles) : null
    if (!series || !data) return Math.hypot(x - anchorX, y - frame.priceToY(drawing.anchor.price)) <= LINE_HIT_RADIUS
    const candles = data.candles
    const count = series.vwap.length
    const xAt = (k: number): number => frame.timeToX(candles[series.start + k].time)
    if (x < xAt(0) - LINE_HIT_RADIUS || x > xAt(count - 1) + LINE_HIT_RADIUS) return false
    if (count === 1) return Math.hypot(x - xAt(0), y - frame.priceToY(series.vwap[0])) <= LINE_HIT_RADIUS
    const near = Math.max(0, Math.min(count - 1, lowerBound(candles, frame.xToTime(x)) - series.start))
    for (let k = Math.max(0, near - 2); k <= Math.min(count - 2, near + 1); k += 1) {
      const distance = pointSegmentDistance(x, y, xAt(k), frame.priceToY(series.vwap[k]), xAt(k + 1), frame.priceToY(series.vwap[k + 1]))
      if (distance <= LINE_HIT_RADIUS) return true
    }
    return false
  },

  isPersisted(value) {
    return isPoint(value.anchor)
  },

  normalize: normalizeAnchoredVwap,

  settings: ANCHORED_VWAP_SETTINGS,
}
