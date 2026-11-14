import type { IndicatorAlertCondition, IndicatorLevel, IndicatorLevelFill, IndicatorOutput, IndicatorParam, IndicatorResult, IndicatorShapes, IndicatorStrategy, PlotStyle } from '../types'
import { validateShapes } from './validate-shapes'
import { REQUEST_FIELDS, SCRIPT_MAX_ALERT_CONDITIONS, SCRIPT_MAX_INPUTS, SCRIPT_MAX_REQUESTS, scriptInterval, type RequestField, type ScriptDeclaration, type ScriptHeader, type ScriptRequest } from './engine'
import { strategyShapes } from './strategy-shapes'
import type { NoTradesReason, StrategyConfig, StrategyStats, Trade, TradeFill } from './strategy'
import { formatPrice, inferPricePrecision } from '../../chart/scales'
import { cutText } from '../../core/text'
import { isColor as isStrictColor } from '../../core/color'

/** Plot cap per script (the MA Ribbon, pivots and KST need more than the old 8). */
export const SCRIPT_MAX_PLOTS = 64
export const SCRIPT_MAX_LEVELS = 32
const MAX_OFFSET = 500

/** A script's text, trimmed and cut to `max` characters, never in the middle of one (core/text.ts). '' when there's none. */
const scriptText = (value: unknown, max: number): string => (typeof value === 'string' ? cutText(value.trim(), max) : '')

/** Validates a whole run: plots, level lines and level fills. */
export function validateResult(raw: unknown, length: number): IndicatorResult {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const levels = Array.isArray(record.levels) ? record.levels : []
  const fills = Array.isArray(record.fills) ? record.fills : []
  if (levels.length > SCRIPT_MAX_LEVELS || fills.length > SCRIPT_MAX_LEVELS) throw new Error(`A script can draw at most ${SCRIPT_MAX_LEVELS} levels and ${SCRIPT_MAX_LEVELS} level fills.`)
  const shapes = validateShapes(record.shapes, length)
  const strategy = validateStrategy(record.strategy, length)
  const drawn = strategy ? withShapes(shapes, strategy.shapes) : shapes
  return {
    // Drawing nothing is valid: a shape-only script on a short history may
    // have nothing to draw yet. The editor's preview points out an empty result.
    outputs: validateOutputs(record.outputs, length, true),
    levels: levels.flatMap((value): IndicatorLevel[] => {
      const level = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
      if (typeof level.value !== 'number' || !Number.isFinite(level.value)) return []
      const dash = level.dash === 'solid' || level.dash === 'dotted' ? level.dash : 'dashed'
      return [{
        value: level.value,
        dash,
        ...(scriptText(level.name, 60) ? { name: scriptText(level.name, 60) } : {}),
        ...(isColor(level.color) ? { color: level.color } : {}),
      }]
    }),
    levelFills: fills.flatMap((value): IndicatorLevelFill[] => {
      const fill = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
      if (typeof fill.from !== 'number' || typeof fill.to !== 'number' || !Number.isFinite(fill.from) || !Number.isFinite(fill.to)) return []
      return [{ from: fill.from, to: fill.to, color: color(fill.color, '#7E57C2'), opacity: clampNumber(fill.opacity, 0, 1, 0.1) }]
    }),
    ...(drawn ? { shapes: drawn } : {}),
    ...(Array.isArray(record.requests) && record.requests.length > 0 ? { requests: validateRequests(record.requests) } : {}),
    ...(Array.isArray(record.alerts) && record.alerts.length > 0 ? { alerts: validateAlerts(record.alerts, length) } : {}),
    ...(strategy ? { strategy: strategy.strategy } : {}),
  }
}

/** The shapes a script drew, with the ones its strategy draws after them. */
function withShapes(script: IndicatorShapes | undefined, strategy: IndicatorShapes): IndicatorShapes {
  if (!script) return strategy
  return {
    markers: [...script.markers, ...strategy.markers],
    lines: [...script.lines, ...strategy.lines],
    labels: script.labels,
    boxes: script.boxes,
  }
}

/** The markets and time frames a run asked for, as the engine words them. */
function validateRequests(value: unknown[]): ScriptRequest[] {
  if (value.length > SCRIPT_MAX_REQUESTS) throw new Error(`A script can request at most ${SCRIPT_MAX_REQUESTS} different markets or time frames.`)
  return value.map((entry): ScriptRequest => {
    const record = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    const interval = typeof record.interval === 'string' ? record.interval : ''
    if (typeof record.symbol !== 'string' || record.symbol.length > 80) throw new Error('A request names a market that isn’t valid.')
    if (interval !== '' && scriptInterval(interval) !== interval) throw new Error('A request names a time frame that isn’t valid.')
    if (!(REQUEST_FIELDS as readonly string[]).includes(record.field as string)) throw new Error('A request names a field that isn’t valid.')
    return { symbol: record.symbol, interval, field: record.field as RequestField }
  })
}

/** The conditions a run raised: a title, a message, and a flag for each candle. */
function validateAlerts(value: unknown[], length: number): IndicatorAlertCondition[] {
  if (value.length > SCRIPT_MAX_ALERT_CONDITIONS) throw new Error(`A script can raise at most ${SCRIPT_MAX_ALERT_CONDITIONS} alert conditions.`)
  return value.map((entry, index): IndicatorAlertCondition => {
    const record = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    const when = record.when
    if (!Array.isArray(when) && !(when instanceof Uint8Array)) throw new Error(`Alert condition ${index + 1} has no values.`)
    const flags = new Array<boolean>(length).fill(false)
    const end = Math.min(length, when.length)
    for (let i = 0; i < end; i++) flags[i] = when[i] === true || when[i] === 1
    const title = scriptText(record.title, 60) || `Alert ${index + 1}`
    return { title, message: scriptText(record.message, 200) || title, when: flags }
  })
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const STATS_KEYS: ReadonlyArray<keyof StrategyStats> = [
  'netProfit', 'netProfitPct', 'totalTrades', 'wins', 'losses', 'winRate', 'maxDrawdown', 'maxDrawdownPct', 'profitFactor', 'avgTradePnl',
  'initialCapital', 'finalEquity', 'sharpe', 'sortino', 'calmar', 'avgWin', 'avgLoss', 'largestWin', 'largestLoss', 'maxConsecutiveWins', 'maxConsecutiveLosses', 'avgBarsHeld',
]
/** The report keeps this many of the latest trades. */
export const MAX_REPORT_TRADES = 5_000

/** A strategy as a worker sent it: the settings, the numbers, the trades and the equity, each checked. */
function validateStrategy(raw: unknown, length: number): { strategy: IndicatorStrategy; shapes: IndicatorShapes } | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const config = (record.config && typeof record.config === 'object' ? record.config : {}) as Record<string, unknown>
  const statsRaw = (record.stats && typeof record.stats === 'object' ? record.stats : {}) as Record<string, unknown>
  const stats = {} as Record<string, number>
  for (const key of STATS_KEYS) stats[key] = isFiniteNumber(statsRaw[key]) ? statsRaw[key] : 0
  const settings: StrategyConfig = {
    initialCapital: isFiniteNumber(config.initialCapital) ? config.initialCapital : 0,
    defaultQty: isFiniteNumber(config.defaultQty) ? config.defaultQty : 0,
    qtyType: config.qtyType === 'percentEquity' ? 'percentEquity' : 'fixed',
    pyramiding: isFiniteNumber(config.pyramiding) ? config.pyramiding : 1,
    commission: isFiniteNumber(config.commission) ? config.commission : 0,
    slippage: isFiniteNumber(config.slippage) ? config.slippage : 0,
  }
  const trades = (Array.isArray(record.trades) ? record.trades : []).slice(-MAX_REPORT_TRADES).flatMap((entry): Trade[] => {
    const t = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    if (!isFiniteNumber(t.entryBar) || !isFiniteNumber(t.entryPrice) || !isFiniteNumber(t.qty) || !isFiniteNumber(t.pnl)) return []
    const reason = t.reason === 'stop' || t.reason === 'limit' || t.reason === 'trail' || t.reason === 'eod' ? t.reason : 'signal'
    return [{
      id: typeof t.id === 'string' ? t.id.slice(0, 40) : 'trade',
      direction: t.direction === 'short' ? 'short' : 'long',
      qty: t.qty,
      entryBar: t.entryBar,
      entryTime: isFiniteNumber(t.entryTime) ? t.entryTime : 0,
      entryPrice: t.entryPrice,
      exitBar: isFiniteNumber(t.exitBar) ? t.exitBar : null,
      exitTime: isFiniteNumber(t.exitTime) ? t.exitTime : null,
      exitPrice: isFiniteNumber(t.exitPrice) ? t.exitPrice : null,
      pnl: t.pnl,
      pnlPct: isFiniteNumber(t.pnlPct) ? t.pnlPct : 0,
      barsHeld: isFiniteNumber(t.barsHeld) ? t.barsHeld : 0,
      mfe: isFiniteNumber(t.mfe) ? t.mfe : 0,
      mae: isFiniteNumber(t.mae) ? t.mae : 0,
      reason,
    }]
  })
  const open = (Array.isArray(record.open) ? record.open : []).slice(0, 200).flatMap((entry) => {
    const t = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    if (!isFiniteNumber(t.entryBar) || !isFiniteNumber(t.entryPrice) || !isFiniteNumber(t.qty)) return []
    return [{ id: typeof t.id === 'string' ? t.id.slice(0, 40) : 'trade', direction: t.direction === 'short' ? 'short' as const : 'long' as const, qty: t.qty, entryBar: t.entryBar, entryPrice: t.entryPrice }]
  })
  const fills = (Array.isArray(record.fills) ? record.fills : []).flatMap((entry): TradeFill[] => {
    const f = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
    if (!isFiniteNumber(f.bar) || !isFiniteNumber(f.price)) return []
    const kind = f.kind === 'long-entry' || f.kind === 'short-entry' || f.kind === 'long-exit' || f.kind === 'short-exit' ? f.kind : null
    return kind ? [{ bar: f.bar, price: f.price, kind, qty: isFiniteNumber(f.qty) && f.qty > 0 ? f.qty : 0 }] : []
  })
  const equity = numericSeries(record.equity, length, 'The strategy’s equity')
  const lastBar = Math.max(0, length - 1)
  const shapes = strategyShapes(fills, open, lastBar, (price) => formatPrice(price, inferPricePrecision(price)))
  const noTrades: NoTradesReason | null = record.noTrades === 'no-signal' || record.noTrades === 'size-zero' || record.noTrades === 'no-equity' ? record.noTrades : null
  return { strategy: { config: settings, stats: stats as unknown as StrategyStats, trades, open, equity, fills, noTrades }, shapes }
}

const STYLES: readonly PlotStyle[] = ['line', 'stepline', 'histogram', 'columns', 'circles', 'cross', 'fill', 'barcolor', 'bgcolor']

/**
 * Turns whatever a script (or a worker speaking for one) returned into
 * renderer-safe outputs. Runs on the main thread for every result, so a
 * misbehaving worker can't hand the renderer anything it doesn't expect.
 * Series may arrive as arrays or Float64Arrays (NaN = no value).
 */
export function validateOutputs(outputs: unknown, length: number, allowEmpty = false): IndicatorOutput[] {
  if (allowEmpty && Array.isArray(outputs) && outputs.length === 0) return []
  if (!Array.isArray(outputs) || outputs.length === 0) throw new Error('No output. Call plot(), histogram(), or fill().')
  if (outputs.length > SCRIPT_MAX_PLOTS) throw new Error(`A script can render at most ${SCRIPT_MAX_PLOTS} outputs.`)
  return outputs.map((value, index) => {
    if (!value || typeof value !== 'object') throw new Error(`Output ${index + 1} is invalid.`)
    const record = value as Record<string, unknown>
    const values = numericSeries(record.values, length, `Output ${index + 1}`)
    const style: PlotStyle = STYLES.includes(record.style as PlotStyle) ? record.style as PlotStyle : 'line'
    const output: IndicatorOutput = {
      name: scriptText(record.name, 60) || `plot ${index + 1}`,
      values,
      color: color(record.color, '#f2b84b'),
      style,
    }
    if (style === 'line' || style === 'stepline' || style === 'cross') output.lineWidth = clampNumber(record.lineWidth, 0.5, 8, 1.5)
    if ((style === 'line' || style === 'stepline') && (record.lineStyle === 'dashed' || record.lineStyle === 'dotted')) output.lineStyle = record.lineStyle
    if (style === 'histogram') {
      output.upColor = color(record.upColor, output.color)
      output.downColor = color(record.downColor, output.color)
      output.signed = record.signed === true
    }
    if (style === 'fill') {
      output.fillTo = numericSeries(record.fillTo, length, `${output.name} fill target`)
      output.fillOpacity = clampNumber(record.fillOpacity, 0, 1, 0.15)
    }
    if (Array.isArray(record.colors)) output.colors = colorSeries(record.colors, length)
    // offset shifts the plot by N bars (+ right); a positive one
    // draws into the bars after the last candle.
    const offset = typeof record.offset === 'number' && Number.isFinite(record.offset) ? Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(record.offset))) : 0
    if (offset !== 0) {
      output.values = shift(output.values, offset)
      if (output.fillTo) output.fillTo = shift(output.fillTo, offset)
      if (output.colors) output.colors = shift(output.colors, offset)
    }
    return output
  })
}

/**
 * Shifts by `offset` bars. A positive offset grows the series past the last
 * candle (projections like Ichimoku's cloud); a negative one drops the head.
 */
function shift<T>(series: (T | null)[], offset: number): (T | null)[] {
  const out: (T | null)[] = new Array(series.length + Math.max(0, offset)).fill(null)
  for (let i = 0; i < series.length; i++) {
    const j = i + offset
    if (j >= 0) out[j] = series[i]
  }
  return out
}

function colorSeries(value: unknown[], length: number): (string | null)[] {
  const out: (string | null)[] = new Array(length).fill(null)
  const end = Math.min(length, value.length)
  for (let i = 0; i < end; i++) if (isColor(value[i])) out[i] = value[i] as string
  return out
}

/** A CSS color a canvas can use: hex, rgb()/rgba()/hsl()/hsla(), or a CSS colour name (core/color.ts). */
function isColor(value: unknown): value is string {
  return isStrictColor(value)
}

function numericSeries(value: unknown, length: number, label: string): (number | null)[] {
  if (!Array.isArray(value) && !(value instanceof Float64Array)) throw new Error(`${label} must be an array.`)
  const result: (number | null)[] = new Array(length).fill(null)
  const end = Math.min(length, value.length)
  for (let index = 0; index < end; index += 1) {
    const point = value[index]
    result[index] = typeof point === 'number' && Number.isFinite(point) ? point : null
  }
  return result
}

function color(value: unknown, fallback: string): string {
  return isColor(value) ? value : fallback
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

const KEY = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/

/**
 * Checks a declare-pass result that came back from a worker. The worker built
 * it with the runtime's own code, but the main thread doesn't take a worker's
 * word for anything: labels end up in the DOM and keys in stored params.
 */
export function validateDeclaration(raw: unknown): ScriptDeclaration {
  if (!raw || typeof raw !== 'object') throw new Error('The script declared nothing.')
  const record = raw as Record<string, unknown>
  const headerRaw = (record.header && typeof record.header === 'object' ? record.header : {}) as Record<string, unknown>
  const header: ScriptHeader = {}
  if (scriptText(headerRaw.name, 80)) header.name = scriptText(headerRaw.name, 80)
  if (scriptText(headerRaw.short, 16)) header.short = scriptText(headerRaw.short, 16)
  if (headerRaw.placement === 'overlay' || headerRaw.placement === 'pane') header.placement = headerRaw.placement
  if (scriptText(headerRaw.category, 40)) header.category = scriptText(headerRaw.category, 40)
  if (headerRaw.needsVolume === true) header.needsVolume = true
  if (Array.isArray(headerRaw.range) && headerRaw.range.length === 2) {
    const [lo, hi] = headerRaw.range
    if (finite(lo) && finite(hi) && lo < hi) header.range = [lo, hi]
  }
  if (!Array.isArray(record.params) || record.params.length > SCRIPT_MAX_INPUTS) throw new Error('The script declared invalid inputs.')
  const seen = new Set<string>()
  const params: IndicatorParam[] = record.params.map((value) => {
    const param = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
    if (typeof param.key !== 'string' || !KEY.test(param.key) || seen.has(param.key)) throw new Error('The script declared an invalid input key.')
    seen.add(param.key)
    if (!finite(param.default)) throw new Error(`Input "${param.key}" has no numeric default.`)
    const out: IndicatorParam = {
      key: param.key,
      label: scriptText(param.label, 60) || param.key,
      default: param.default,
    }
    if (finite(param.min)) out.min = param.min
    if (finite(param.max)) out.max = param.max
    if (finite(param.step) && param.step > 0) out.step = param.step
    if (param.legend === false) out.legend = false
    if (Array.isArray(param.options)) {
      out.options = param.options.slice(0, 64).flatMap((option) => {
        const o = (option && typeof option === 'object' ? option : {}) as Record<string, unknown>
        return typeof o.label === 'string' && finite(o.value) ? [{ label: cutText(o.label, 40), value: o.value }] : []
      })
    }
    if (param.source === true) out.source = true
    return out
  })
  return { header, params }
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
