/**
 * Box charts' settings: how Renko, Range, Kagi and
 * Point & Figure work out their size (ATR, a fixed size, or a share of the
 * last price), Point & Figure's reversal in boxes, and Line break's number of
 * lines. Each chart keeps its own; only what isn't the default is kept.
 *
 * A size worked out from the bars is worked out once, when the chart (or its
 * type) opens, and held (candle-layer.ts): live bars and older ones loading
 * don't move it, so the chart never re-bins itself mid-session.
 */
import type { Candle } from '../core/types'

export type BoxChartType = 'renko' | 'range' | 'kagi' | 'pnf' | 'linebreak'

/** The chart type menu's order. */
export const BOX_CHART_TYPES: readonly BoxChartType[] = ['renko', 'linebreak', 'kagi', 'pnf', 'range']

export function isBoxChartType(type: string): type is BoxChartType {
  return (BOX_CHART_TYPES as readonly string[]).includes(type)
}

/** ATR (the default): the average true range of the latest bars; Traditional: a size of your own; Percentage LTP: a share of the last price. */
export type BoxMethod = 'atr' | 'traditional' | 'percentage'

export const BOX_METHODS: readonly BoxMethod[] = ['atr', 'traditional', 'percentage']

export const BOX_METHOD_LABELS: Record<BoxMethod, string> = { atr: 'ATR', traditional: 'Traditional', percentage: 'Percentage LTP' }

/** What a chart type works out its size by: Kagi and Point & Figure have no share-of-price method; Line break has no size. */
export function boxMethodsOf(type: BoxChartType): readonly BoxMethod[] {
  if (type === 'linebreak') return []
  return type === 'kagi' || type === 'pnf' ? ['atr', 'traditional'] : BOX_METHODS
}

/** One chart type's saved settings: only what isn't the default. */
export interface TypeBox {
  method?: BoxMethod
  /** ATR: the bars it averages. */
  atrLength?: number
  /** Traditional: the size, a price (Renko's brick, Range's range, Point & Figure's box, Kagi's reversal). */
  size?: number
  /** Percentage LTP: the share of the last price, in percent. */
  percentage?: number
  /** Point & Figure: the boxes a move back has to cover to turn the column. */
  reversal?: number
  /** Line break: the lines a close has to break to turn. */
  lines?: number
}

/** A chart's box settings, by chart type. */
export type BoxSettings = Partial<Record<BoxChartType, TypeBox>>

export const BOX_DEFAULTS = { method: 'atr' as BoxMethod, atrLength: 14, percentage: 1, reversal: 3, lines: 3 }

/** Each setting's limits, which the fields and the saved copy keep to. */
export const BOX_LIMITS = {
  atrLength: { min: 1, max: 200 },
  percentage: { min: 0.01, max: 100 },
  reversal: { min: 1, max: 10 },
  lines: { min: 1, max: 10 },
  /**
   * Any price above 0, up to a figure no market reaches. The field's own
   * minimum is the market's (`minBoxSize`); this one only keeps a saved copy
   * sane (0 used to become Number.MIN_VALUE, and Renko never ended).
   */
  size: { min: 1e-12, max: 1e12 },
} as const

/** The smallest size a box chart is built with on a market at `price`: a hundred-thousandth of it, so the bricks stay countable. */
export function boxSizeFloor(price: number): number {
  return Number.isFinite(price) && price > 0 ? Math.abs(price) * 0.00001 : 0
}

/**
 * The smallest size the Box size field takes on a market quoted to
 * `precision` decimals: one tick (0.01 at 2 decimals, 0.00001 at 5), as the
 * field does; a smaller number (0, −5) is taken up to it
 *. The chart still builds no finer than its floor (boxSizeFloor),
 * and the legend shows the size it used.
 */
export function minBoxSize(precision: number): number {
  if (!Number.isFinite(precision) || precision < 0) return BOX_LIMITS.size.min
  return Number((10 ** -Math.min(12, Math.round(precision))).toPrecision(1))
}

type Limited = keyof typeof BOX_LIMITS

const WHOLE: ReadonlySet<Limited> = new Set<Limited>(['atrLength', 'reversal', 'lines'])

function limited(key: Limited, value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const { min, max } = BOX_LIMITS[key]
  const rounded = WHOLE.has(key) ? Math.round(value) : value
  return rounded >= min && rounded <= max ? rounded : undefined
}

/** The fields each type keeps. */
const TYPE_FIELDS: Record<BoxChartType, ReadonlyArray<keyof TypeBox>> = {
  renko: ['method', 'atrLength', 'size', 'percentage'],
  range: ['method', 'atrLength', 'size', 'percentage'],
  kagi: ['method', 'atrLength', 'size'],
  pnf: ['method', 'atrLength', 'size', 'reversal'],
  linebreak: ['lines'],
}

/**
 * Box settings from a saved or synced copy: only the types and fields that
 * exist, each inside its limits and not equal to its default (a bad one is
 * dropped, the default taking its place); undefined when nothing's left.
 */
export function sanitizeBoxSettings(raw: unknown): BoxSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: BoxSettings = {}
  for (const type of BOX_CHART_TYPES) {
    const source = (raw as Record<string, unknown>)[type]
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue
    const entry: Record<string, unknown> = source as Record<string, unknown>
    const kept: TypeBox = {}
    for (const field of TYPE_FIELDS[type]) {
      const value = entry[field]
      if (field === 'method') {
        if (typeof value === 'string' && boxMethodsOf(type).includes(value as BoxMethod) && value !== BOX_DEFAULTS.method) kept.method = value as BoxMethod
      } else {
        const number = limited(field, value)
        if (number === undefined) continue
        if (field === 'size' || number !== BOX_DEFAULTS[field as 'atrLength' | 'percentage' | 'reversal' | 'lines']) kept[field] = number
      }
    }
    if (Object.keys(kept).length > 0) out[type] = kept
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** `settings` with `patch` applied to one type's entry, sanitised (what's back at its default goes). */
export function withBoxPatch(settings: BoxSettings | undefined, type: BoxChartType, patch: TypeBox): BoxSettings | undefined {
  return sanitizeBoxSettings({ ...settings, [type]: { ...settings?.[type], ...patch } })
}

/** One type's settings with every default filled in (size: unset until a Traditional size is chosen). */
export interface EffectiveBox {
  method: BoxMethod
  atrLength: number
  size: number | null
  percentage: number
  reversal: number
  lines: number
}

export function effectiveBox(type: BoxChartType, settings: BoxSettings | undefined): EffectiveBox {
  const own = settings?.[type]
  return {
    method: own?.method ?? BOX_DEFAULTS.method,
    atrLength: own?.atrLength ?? BOX_DEFAULTS.atrLength,
    size: own?.size ?? null,
    percentage: own?.percentage ?? BOX_DEFAULTS.percentage,
    reversal: own?.reversal ?? BOX_DEFAULTS.reversal,
    lines: own?.lines ?? BOX_DEFAULTS.lines,
  }
}

/** What a box chart is built with. */
export interface ResolvedBox {
  method: BoxMethod
  atrLength: number
  percentage: number
  /** The brick, range, box or reversal in price. */
  size: number
  /** Point & Figure: boxes to turn. */
  reversal: number
  /** Line break: lines. */
  lines: number
}

/**
 * The average true range of the latest `length` bars (as many as there are
 * when fewer), taken up to the next 1, 2, 5 or 10 times a power of ten: the
 * sizes the charts have always used, now over a length of your choosing.
 */
export function atrBoxSize(candles: readonly Candle[], length: number = BOX_DEFAULTS.atrLength): number {
  if (candles.length === 0) return 1
  const from = Math.max(1, candles.length - Math.max(1, length))
  let total = 0
  let count = 0
  for (let i = from; i < candles.length; i += 1) {
    const current = candles[i]
    const previous = candles[i - 1]
    total += Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close),
    )
    count += 1
  }
  const atr = count > 0 ? total / count : candles[0].high - candles[0].low
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(atr, candles[0].close * 0.0001))))
  const normalized = atr / magnitude
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return Math.max(magnitude * nice, candles[0].close * 0.00001)
}

/** The size `type` has on `candles` under `settings`. */
export function resolveBox(type: BoxChartType, settings: BoxSettings | undefined, candles: readonly Candle[]): ResolvedBox {
  const box = effectiveBox(type, settings)
  const floor = candles.length > 0 ? boxSizeFloor(candles[0].close) : 0
  let size: number
  // A size of your own is held to the same floor as the others: a tiny one would make millions of bricks.
  if (box.method === 'traditional' && box.size !== null) size = Math.max(box.size, floor)
  else if (box.method === 'percentage' && candles.length > 0) size = Math.max(candles[candles.length - 1].close * box.percentage / 100, floor)
  else size = atrBoxSize(candles, box.atrLength)
  return { method: box.method, atrLength: box.atrLength, percentage: box.percentage, size, reversal: box.reversal, lines: box.lines }
}

/** Whether `resolveBox` had the bars it works the size from (else it's worked out again as they come). */
export function boxHasBars(type: BoxChartType, settings: BoxSettings | undefined, count: number): boolean {
  const box = effectiveBox(type, settings)
  if (count === 0) return false
  if (box.method === 'atr') return count > box.atrLength
  return box.method === 'percentage' || box.size !== null ? true : count > box.atrLength
}

/** A price as the legend writes it: no trailing noise ("250", "828.5", "0.0005"). */
export function sizeText(size: number): string {
  return String(Number(size.toPrecision(6)))
}

const LEGEND_NAMES: Record<BoxChartType, string> = { renko: 'Renko', range: 'Range', kagi: 'Kagi', pnf: 'PnF', linebreak: 'Line break' }

/** The chart's legend after its market, for example: "Renko [ATR(14), 250]", "PnF [Traditional, 100, 3]", "Line break [3]". */
export function boxLegendText(type: BoxChartType, box: ResolvedBox): string {
  const name = LEGEND_NAMES[type]
  if (type === 'linebreak') return `${name} [${box.lines}]`
  const method = box.method === 'atr' ? `ATR(${box.atrLength})` : box.method === 'percentage' ? `${sizeText(box.percentage)}% LTP` : 'Traditional'
  return `${name} [${method}, ${sizeText(box.size)}${type === 'pnf' ? `, ${box.reversal}` : ''}]`
}
