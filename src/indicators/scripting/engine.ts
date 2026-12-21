/**
 * The indicator script engine: compiles a script, runs its declare pass and
 * its compute pass. Pure and worker-free, so it runs the same in the worker
 * pool, on the main thread (trusted originals), and in-process under vitest.
 *
 * A script is plain JavaScript evaluated as a strict-mode function body:
 *
 *   //@name      Relative Strength Index
 *   //@short     RSI
 *   //@placement pane
 *   //@range     0 100
 *   const len = input.int('period', 'Length', 14, { min: 1, max: 500 })
 *   plot(ta.rsi(input.source('source', 'Source', 'close'), len), { name: 'rsi' })
 *
 * `input.*` takes an explicit key first. Keys are what `IndicatorInstance.params`
 * stores, so they must stay stable across edits (stored instances and layout
 * templates are keyed by them).
 */
import type { IndicatorParam, IndicatorPlacement } from '../types'
import * as taLib from './stdlib/ta'
import { boundTa, type EngineTa } from './stdlib/classic'
import { ARRAY, COLOR, MATH_EXTRAS, STR, shapeName } from './stdlib/language'
import { SCRIPT_FILE, ScriptError, lineCountOf, ownPosition, stackPosition, type ScriptPosition } from './script-error'
import { TRACK_IN, TRACK_OUT } from './call-locate'
import { SHAPE_CAPS } from './validate-shapes'
import { resolveTimeframe } from '../../data/timeframes'
import { cutText } from '../../core/text'
import { DEFAULT_STRATEGY_CONFIG, simulate, type EntryOrder, type ExitOrder, type StrategyConfig, type StrategyResult } from './strategy'

// Captured at module evaluation, before the worker's lockdown removes the
// global Function constructor from user reach.
const FunctionCtor = Function

export const SCRIPT_MAX_INPUTS = 64
/** The most plots, and the most levels (and level fills), a run may make: what validate.ts accepts, enforced as the script runs. */
export const SCRIPT_OUTPUT_CAP = 64
export const SCRIPT_LEVEL_CAP = 32
/** The longest market name request() takes (what validate.ts accepts). */
const REQUEST_SYMBOL_MAX = 80
const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/

/** Source inputs. The index is what instances store (0 = close … 6 = ohlc4), unchanged from the TS-def era. */
export const SCRIPT_SOURCES = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'] as const
export type ScriptSource = (typeof SCRIPT_SOURCES)[number]
const SOURCE_LABELS = ['Close', 'Open', 'High', 'Low', 'HL2', 'HLC3', 'OHLC4']
const SOURCE_OPTIONS = SCRIPT_SOURCES.map((_, value) => ({ label: SOURCE_LABELS[value], value }))
const BOOL_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: 'On', value: 1 },
]

/** Candle data as columns. `buyVolume` is NaN where the feed has none. */
export interface ScriptColumns {
  time: Float64Array
  open: Float64Array
  high: Float64Array
  low: Float64Array
  close: Float64Array
  volume: Float64Array
  buyVolume: Float64Array
}

export const COLUMN_KEYS = ['time', 'open', 'high', 'low', 'close', 'volume', 'buyVolume'] as const

/**
 * A column of the bars as a script sees it. A `.map` on a typed array turns a `null` the
 * callback returns into 0; the classic engine's columns were plain arrays, whose `.map`
 * keeps it as a gap (`close.map((c, i) => atr[i] == null ? null : c + 4 * atr[i])`), so this
 * column's does too. Everything else about it is a Float64Array.
 */
class Column extends Float64Array {}
Object.defineProperty(Column.prototype, 'map', {
  value: function map(this: Float64Array, callback: (value: number, index: number, array: Float64Array) => unknown, thisArg?: unknown): unknown[] {
    return Array.prototype.map.call(this, callback as never, thisArg)
  },
  writable: false,
  configurable: false,
})
// A script can't change what the next one on this worker gets from `close.map`.
Object.freeze(Column.prototype)
Object.freeze(Column)

const columnOf = (source: Float64Array): Float64Array => {
  const column = new Column(source.length)
  column.set(source)
  return column
}

/** What a script needs to know about the chart it runs on (request() asks for other markets by it). */
export interface ScriptContext {
  /** The chart's market, as the script writes it (`BTCUSDT`). */
  symbol?: string
  /** The chart's time frame label (`1H`). */
  interval?: string
  /** The series request() asked for, lined up with the chart's bars: what the host found after a first run named them. */
  resolved?: Readonly<Record<string, ArrayLike<number | null>>>
}

/** The fields request() can read from another market's bars. */
export const REQUEST_FIELDS = ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4'] as const
export type RequestField = (typeof REQUEST_FIELDS)[number]
/** How many different markets or time frames one script may ask for. */
export const SCRIPT_MAX_REQUESTS = 5
/** How many alert conditions one script may raise. */
export const SCRIPT_MAX_ALERT_CONDITIONS = 8

/** Another market or time frame a script asked for with request(). */
export interface ScriptRequest {
  /** `BTCUSDT`, or `Example Spot:BTCUSDT` for another market source; the chart's own when written empty. */
  symbol: string
  /** A time frame label (`1D`); the chart's own when written empty. */
  interval: string
  field: RequestField
}

/** The one name a request goes by, in the resolved map and in the host's cache. */
export function requestKey(request: ScriptRequest): string {
  return `${request.symbol}|${request.interval}|${request.field}`
}

/** A time frame as a script may write it (`1H`, `4h`, `1d`, `45m`, `1mo`) as the chart's own label, or null. */
export function scriptInterval(text: string): string | null {
  if (resolveTimeframe(text)) return text
  const lower = text.toLowerCase()
  const aliases: Record<string, string> = { '1mo': '1M', '1w': '1W' }
  const alias = aliases[lower]
  if (alias) return alias
  const match = /^(\d{1,3})([hd])$/.exec(lower)
  if (match) {
    const label = `${Number(match[1])}${match[2]!.toUpperCase()}`
    if (resolveTimeframe(label)) return label
  }
  return null
}

/** A condition a script raises with alertcondition(): the bars on which it holds. */
export interface ScriptAlertCondition {
  title: string
  message: string
  when: boolean[]
  /** A strategy's order fills (order-fills.ts), not an alertcondition. */
  fills?: true
}

/** What a strategy script did, before the main thread checks it: its settings and the simulation. */
export interface ScriptStrategy extends StrategyResult {
  config: StrategyConfig
}

export interface ScriptHeader {
  name?: string
  short?: string
  placement?: IndicatorPlacement
  range?: [number, number]
  /** Menu section, e.g. "Oscillators". */
  category?: string
  /** `//@needs volume`: the script is meaningless without real volume. */
  needsVolume?: boolean
}

/** What one run produced, before validation. */
export interface ScriptRawResult {
  outputs: Record<string, unknown>[]
  levels: Record<string, unknown>[]
  fills: Record<string, unknown>[]
  shapes: { markers: Record<string, unknown>[]; lines: Record<string, unknown>[]; labels: Record<string, unknown>[]; boxes: Record<string, unknown>[]; tables: Record<string, unknown>[] }
  /** The other markets and time frames the script asked for (request()); empty when it asked for none. */
  requests: ScriptRequest[]
  /** The conditions the script raised (alertcondition(), alert()). */
  alerts: ScriptAlertCondition[]
  /** The strategy, when the script placed orders. */
  strategy?: ScriptStrategy
}

/** The moving-average types `input.ma()` offers and `ta.ma()` computes. Stored params hold the index. */
export const MA_TYPES = ['SMA', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'] as const

export interface ScriptDeclaration {
  header: ScriptHeader
  params: IndicatorParam[]
  /** The script places orders: its settings (starting capital, order size, commission, slippage) are among `params`. */
  strategy?: boolean
}

export type CompiledScript = (...args: unknown[]) => unknown

interface InputOptions {
  min?: number
  max?: number
  step?: number
  /** false: left out of the legend's label (display.none). */
  legend?: boolean
}

// Names bound as parameters of every script. The trailing block shadows
// globals a script must not reach; the worker also removes them from `self`
// (see worker.ts), this is the second layer.
const SCRIPT_PARAMS = [
  'input', 'ta', 'math', 'na', 'nz', 'plot', 'histogram', 'fill', 'hline', 'bgfill',
  'plotshape', 'marker', 'line', 'label', 'box', 'table', 'barcolor',
  // The classic: a tint behind each bar, a character or an arrow on bars, and color, text and whole-series helpers.
  'bgcolor', 'plotchar', 'plotarrow', 'array', 'color', 'str',
  'request', 'strategy', 'alertcondition', 'alert', 'plotHistogram',
  'hist', 'scan', 'fold', 'iff', 'bar_index', 'barstate',
  'open', 'high', 'low', 'close', 'volume', 'time', 'buyVolume', 'hl2', 'hlc3', 'ohlc4', 'bar_count',
  // The helpers the first custom-script API exposed as bare names.
  'sma', 'ema', 'wma', 'highest', 'lowest', 'change',
  'self', 'globalThis', 'window', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource',
  'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'postMessage',
  'addEventListener', 'setTimeout', 'setInterval', 'Function',
] as const

function deepFreeze<T extends object>(value: T): T {
  // Freeze before recursing: fn.prototype.constructor points back at fn.
  Object.freeze(value)
  for (const key of Object.getOwnPropertyNames(value)) {
    const child = (value as Record<string, unknown>)[key]
    if ((typeof child === 'object' || typeof child === 'function') && child !== null && !Object.isFrozen(child)) deepFreeze(child)
  }
  return value
}

/** `ta.*`, frozen once per realm and shared by every script: one script can't change it for the next. */
export const TA = deepFreeze({ ...taLib })

/**
 * The classic engine's small helpers for working with whole series (what other languages write with `[n]`, `var` and
 * `? :`): `hist(series, n)` is the series n bars back, `scan(series, fn, init)` the running value of an
 * accumulator, `fold(series, fn, init)` its last, `iff(cond, a, b)` a choice for each bar.
 */
const SERIES_HELPERS = deepFreeze({
  hist<T>(series: ArrayLike<T>, n = 1): (T | null)[] {
    if (!series || typeof series.length !== 'number') return []
    const back = Math.max(0, Math.floor(n) || 0)
    const out = new Array<T | null>(series.length).fill(null)
    for (let i = back; i < series.length; i++) out[i] = series[i - back] as T
    return out
  },
  scan(series: ArrayLike<unknown>, fn: (acc: unknown, value: unknown, index: number) => unknown, init: unknown): unknown[] {
    if (!series || typeof series.length !== 'number' || typeof fn !== 'function') return []
    let acc = init
    return Array.from(series, (value, index) => {
      acc = fn(acc, value, index)
      return acc
    })
  },
  fold(series: ArrayLike<unknown>, fn: (acc: unknown, value: unknown, index: number) => unknown, init: unknown): unknown {
    if (!series || typeof series.length !== 'number' || typeof fn !== 'function') return init
    let acc = init
    for (let i = 0; i < series.length; i++) acc = fn(acc, series[i], i)
    return acc
  },
  iff(cond: ArrayLike<unknown>, a: unknown, b: unknown): unknown[] {
    if (!cond || typeof cond.length !== 'number') return []
    const at = (v: unknown, i: number): unknown => (v && typeof v === 'object' && typeof (v as ArrayLike<unknown>).length === 'number' ? (v as ArrayLike<unknown>)[i] : v)
    return Array.from(cond, (c, i) => (c ? at(a, i) : at(b, i)))
  },
})
const MATH = deepFreeze({
  ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((key) => [key, (Math as unknown as Record<string, unknown>)[key]])),
  // The classic math also had avg, pi and e.
  ...MATH_EXTRAS,
})
/** The classic color.*, str.* and array.* (stdlib/language.ts), frozen once and shared. */
const COLOR_API = deepFreeze({ ...COLOR })
const STR_API = deepFreeze({ ...STR })
const ARRAY_API = deepFreeze({ ...ARRAY })

/**
 * Options as the classic syntax wrote them, in this engine's words, so its scripts draw as they did: a color for each
 * bar given as `color` (an array) is `colors`, and a fill's `opacity` is its `fillOpacity`. This engine's own words win.
 */
function earlierOutputOptions(style: string, options: Record<string, unknown>): Record<string, unknown> {
  const forms: Record<string, unknown> = {}
  if (Array.isArray(options.color) && options.colors === undefined) {
    forms.colors = options.color
    forms.color = options.color.find((color) => typeof color === 'string' && color !== '')
  }
  if (style === 'fill' && options.fillOpacity === undefined && typeof options.opacity === 'number') forms.fillOpacity = options.opacity
  return forms
}

/** The classic box: `color` its border, `background` its fill (the border's color unless said) and `opacity` the fill's. */
function earlierBoxOptions(options: Record<string, unknown>): Record<string, unknown> {
  if (options.border !== undefined || options.fill !== undefined || options.fillOpacity !== undefined) return {}
  if (options.color === undefined && options.background === undefined && options.opacity === undefined) return {}
  const border = typeof options.color === 'string' ? options.color : '#7c8cff'
  return { border, fill: typeof options.background === 'string' ? options.background : border, fillOpacity: typeof options.opacity === 'number' ? options.opacity : 0.12 }
}

/** The classic label: `background` its tag and `color` its text (here `color` is the tag, with `textColor`). */
function earlierLabelOptions(options: Record<string, unknown>): Record<string, unknown> {
  if (typeof options.background !== 'string' || options.background === '' || options.textColor !== undefined) return {}
  return { color: options.background, textColor: typeof options.color === 'string' ? options.color : '#e8eaf0' }
}

/** True for the classic conditions: `true`, or a number that isn't 0 (and is a number). */
const flagged = (value: unknown): boolean => value === true || (typeof value === 'number' && value !== 0 && Number.isFinite(value))

/** cyrb53: a fast 53-bit string hash, used to cache compiled scripts and declare results. */
export function hashSource(source: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < source.length; i++) {
    const ch = source.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + source.length.toString(36)
}

/** Reads the `//@key value` directives. Unknown or malformed directives are ignored. */
export function parseHeader(source: string): ScriptHeader {
  const header: ScriptHeader = {}
  // `//@name` (with `// @name` too, as the classic engine's scripts write it).
  for (const match of source.matchAll(/^[ \t]*\/\/[ \t]*@([a-z]+)[ \t]+(.+?)[ \t]*$/gm)) {
    const [, key, value] = match
    if (key === 'name') header.name = value.slice(0, 80).trim()
    else if (key === 'short') header.short = value.slice(0, 16).trim()
    else if (key === 'placement' && (value === 'overlay' || value === 'pane')) header.placement = value
    // The classic engine's `// @pane overlay | pane | separate | below`.
    else if (key === 'pane' && /^(overlay|pane|separate|below)$/i.test(value)) header.placement = /^overlay$/i.test(value) ? 'overlay' : 'pane'
    else if (key === 'category') header.category = value.slice(0, 40)
    else if (key === 'needs' && /\bvolume\b/.test(value)) header.needsVolume = true
    else if (key === 'range') {
      const [lo, hi] = value.split(/\s+/).map(Number)
      if (Number.isFinite(lo) && Number.isFinite(hi) && lo < hi) header.range = [lo, hi]
    }
  }
  return header
}

// `import(…)` and `import.meta` are syntax, so no shadowed global can stop them,
// and a dynamic import would fetch from the network. The word itself is refused,
// wherever it stands (code, a comment, a text): a keyword can't be written with
// escapes and always stands as a word of its own, so no spelling of the syntax
// gets past, whatever a browser takes for a comment or a line break. Telling a
// comment from code would take this browser's own parser, and any other reading
// of the text can be made to disagree with it.
const IMPORT_WORD = /\bimport\b/
export const IMPORT_REFUSED = "Scripts can't use the word import, not even in a comment or a text."

function refuseImport(text: string): void {
  const found = IMPORT_WORD.exec(text)
  if (found) throw new ScriptError(IMPORT_REFUSED, 'Error', positionAt(text, found.index))
}

/** Which of the per-bar helpers a compiled script names: only those are built for a run. */
interface ScriptUses {
  barIndex: boolean
  barstate: boolean
}
const USES_ALL: ScriptUses = { barIndex: true, barstate: true }
const scriptUses = new WeakMap<CompiledScript, ScriptUses>()

function usesOf(text: string): ScriptUses {
  // `arguments` reaches every parameter without naming it.
  if (/\barguments\b/.test(text)) return USES_ALL
  return { barIndex: /\bbar_index\b/.test(text), barstate: /\bbarstate\b/.test(text) }
}

export function compileScript(source: string): CompiledScript {
  refuseImport(source)
  // The body runs in its own block, so a script may declare a variable that
  // happens to share a shadowed global's name (`const window = …`) without a
  // "redeclared parameter" SyntaxError; the shadowing parameters stay outside it.
  // It's named, so a stack says which of its lines an error is on (script-error.ts).
  const compiled = new FunctionCtor(...SCRIPT_PARAMS, `"use strict";\n{\n${source}\n}\n//# sourceURL=${SCRIPT_FILE}`) as CompiledScript
  scriptUses.set(compiled, usesOf(source))
  return compiled
}

/**
 * A script whose calls are marked (call-locate.ts), run only to find where a
 * failed run's error came from: `enter` and `leave` are what the marks call.
 * It takes the same arguments as compileScript's.
 */
export function compileTrackedScript(body: string, enter: (id: number) => void, leave: (entered: unknown, value: unknown) => unknown): CompiledScript {
  refuseImport(body)
  const factory = new FunctionCtor(TRACK_IN, TRACK_OUT, `return function (${SCRIPT_PARAMS.join(', ')}) {\n"use strict";\n{\n${body}\n}\n}`) as (...marks: unknown[]) => CompiledScript
  return factory(enter, leave)
}

/** Whether a name a script calls (`ta.sma`, `plotshape`) is one of the engine's own. */
export function isBuiltinName(name: string): boolean {
  return (SCRIPT_PARAMS as readonly string[]).includes(name.split('.')[0])
}

/** The line and column of a character of `source`. */
function positionAt(source: string, index: number): ScriptPosition {
  const before = source.slice(0, index)
  return { line: lineCountOf(before), column: index - (before.lastIndexOf('\n') + 1) + 1 }
}

let lineOffset: number | undefined

/**
 * How many lines the engine puts above a script in the text an engine reads, as
 * this engine counts them (a function made from text has a line or two of
 * header, and they differ): found by running a script that fails on its first
 * line and reading where the stack says that was.
 */
export function scriptLineOffset(): number {
  if (lineOffset !== undefined) return lineOffset
  lineOffset = 4
  try {
    compileScript('throw new Error("probe")')()
  } catch (error) {
    const position = stackPosition((error as { stack?: string })?.stack) ?? ownPosition(error)
    if (position) lineOffset = position.line - 1
  }
  return lineOffset
}

export function emptyColumns(): ScriptColumns {
  return {
    time: new Float64Array(0),
    open: new Float64Array(0),
    high: new Float64Array(0),
    low: new Float64Array(0),
    close: new Float64Array(0),
    volume: new Float64Array(0),
    buyVolume: new Float64Array(0),
  }
}

interface CandleLike {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  buyVolume?: number
}

export function candlesToColumns(candles: readonly CandleLike[]): ScriptColumns {
  const n = candles.length
  const columns: ScriptColumns = {
    time: new Float64Array(n),
    open: new Float64Array(n),
    high: new Float64Array(n),
    low: new Float64Array(n),
    close: new Float64Array(n),
    volume: new Float64Array(n),
    buyVolume: new Float64Array(n),
  }
  for (let i = 0; i < n; i++) {
    const c = candles[i]
    columns.time[i] = c.time
    columns.open[i] = c.open
    columns.high[i] = c.high
    columns.low[i] = c.low
    columns.close[i] = c.close
    columns.volume[i] = c.volume
    columns.buyVolume[i] = typeof c.buyVolume === 'number' ? c.buyVolume : NaN
  }
  return columns
}

function sourceColumn(index: number, columns: ScriptColumns): Float64Array {
  const { open, high, low, close } = columns
  const n = close.length
  switch (index) {
    case 1: return open.slice()
    case 2: return high.slice()
    case 3: return low.slice()
    case 4: { const out = new Column(n); for (let i = 0; i < n; i++) out[i] = (high[i] + low[i]) / 2; return out }
    case 5: { const out = new Column(n); for (let i = 0; i < n; i++) out[i] = (high[i] + low[i] + close[i]) / 3; return out }
    case 6: { const out = new Column(n); for (let i = 0; i < n; i++) out[i] = (open[i] + high[i] + low[i] + close[i]) / 4; return out }
    default: return close.slice()
  }
}

function clamp(value: number, options: InputOptions | undefined): number {
  let v = value
  if (typeof options?.min === 'number' && v < options.min) v = options.min
  if (typeof options?.max === 'number' && v > options.max) v = options.max
  return v
}

/**
 * Runs a compiled script once. In declare mode the script runs over empty
 * columns: `input.*` records definitions and returns defaults, and every
 * series is empty, so `ta.*` and `plot` do no real work.
 */
function execute(
  compiled: CompiledScript,
  mode: 'declare' | 'run',
  params: Readonly<Record<string, number>>,
  data: ScriptColumns,
  context: ScriptContext = {},
): { params: IndicatorParam[] } & ScriptRawResult {
  const declared: IndicatorParam[] = []
  const seen = new Set<string>()
  const outputs: Record<string, unknown>[] = []
  const levels: Record<string, unknown>[] = []
  const fills: Record<string, unknown>[] = []
  const shapes: ScriptRawResult['shapes'] = { markers: [], lines: [], labels: [], boxes: [], tables: [] }
  // Each run gets its own copies: a script that writes into `close` must not
  // change what the next script on this worker sees.
  const columns: ScriptColumns = {
    time: columnOf(data.time),
    open: columnOf(data.open),
    high: columnOf(data.high),
    low: columnOf(data.low),
    close: columnOf(data.close),
    volume: columnOf(data.volume),
    buyVolume: columnOf(data.buyVolume),
  }

  const declare = (param: IndicatorParam): number => {
    if (typeof param.key !== 'string' || !KEY_PATTERN.test(param.key)) throw new Error(`Input key "${String(param.key)}" must be an identifier (letters, digits, _).`)
    if (seen.has(param.key)) throw new Error(`Input key "${param.key}" is declared twice.`)
    if (seen.size >= SCRIPT_MAX_INPUTS) throw new Error(`A script can declare at most ${SCRIPT_MAX_INPUTS} inputs.`)
    seen.add(param.key)
    declared.push(param)
    const stored = params[param.key]
    return mode === 'run' && typeof stored === 'number' && Number.isFinite(stored) ? stored : param.default
  }
  const label = (value: unknown, key: string): string => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : key)
  const numeric = (value: unknown, name: string, kind: 'int' | 'float'): number => {
    // Name the call the way it's written, since input.int("Length", 14) and
    // input.int(14, "Length") are the usual slips.
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Input "${name}" needs a numeric default: input.${kind}(key, title, default), e.g. input.${kind}('length', 'Length', ${kind === 'int' ? '14' : '2.5'}).`)
    return value
  }
  const range = (options: InputOptions | undefined): InputOptions => ({
    ...(typeof options?.min === 'number' && Number.isFinite(options.min) ? { min: options.min } : {}),
    ...(typeof options?.max === 'number' && Number.isFinite(options.max) ? { max: options.max } : {}),
    ...(typeof options?.step === 'number' && options.step > 0 ? { step: options.step } : {}),
    ...legendOf(options),
  })
  const legendOf = (options: InputOptions | undefined): { legend?: false } => (options?.legend === false ? { legend: false } : {})

  /**
   * The classic engine's form of input.int and input.float: (label, default, options), the label being
   * the key and the title (`input.int('Fast', 12, { min: 1 })`). It's told by its second argument,
   * a number where this engine's is the title.
   */
  const firstForm = (key: unknown, title: unknown, defval: unknown): { key: string; title: string; defval: number; options: InputOptions | undefined } | null => {
    if (typeof title !== 'number') return null
    const text = String(key)
    const identifier = text.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1').slice(0, 40) || 'input'
    return { key: identifier, title: text, defval: title, options: defval && typeof defval === 'object' ? defval as InputOptions : undefined }
  }
  const input = Object.freeze({
    int(key: string, title: string, defval: number, options?: InputOptions): number {
      const first = firstForm(key, title, defval)
      if (first) return input.int(first.key, first.title, first.defval, first.options)
      const opts = range(options)
      const value = declare({ key, label: label(title, key), default: Math.floor(numeric(defval, key, 'int')), step: 1, ...opts })
      return Math.floor(clamp(value, opts))
    },
    float(key: string, title: string, defval: number, options?: InputOptions): number {
      const first = firstForm(key, title, defval)
      if (first) return input.float(first.key, first.title, first.defval, first.options)
      const opts = range(options)
      const value = declare({ key, label: label(title, key), default: numeric(defval, key, 'float'), ...opts })
      return clamp(value, opts)
    },
    bool(key: string, title: string, defval: boolean, options?: InputOptions): boolean {
      return declare({ key, label: label(title, key), default: defval ? 1 : 0, options: BOOL_OPTIONS, ...legendOf(options) }) !== 0
    },
    source(key: string, title: string, defval: ScriptSource = 'close'): Float64Array {
      const index = SCRIPT_SOURCES.indexOf(defval)
      if (index < 0) throw new Error(`Input "${key}": source must be one of ${SCRIPT_SOURCES.join(', ')}.`)
      const value = declare({ key, label: label(title, key), default: index, options: SOURCE_OPTIONS, source: true })
      return sourceColumn(Math.round(value), columns)
    },
    /** A moving-average type; returns its name ('SMA', 'EMA', …) for ta.ma(). */
    ma(key: string, title: string, defval: string = 'SMA'): string {
      return choose(key, title, MA_TYPES, defval)
    },
    /** One of a fixed list of strings; returns the chosen string. */
    select(key: string, title: string, choices: readonly string[], defval?: string, options?: InputOptions): string {
      if (!Array.isArray(choices) || choices.length === 0 || choices.length > 32 || choices.some((c) => typeof c !== 'string' || c.length > 40)) {
        throw new Error(`Input "${key}": choices must be 1–32 short strings.`)
      }
      return choose(key, title, choices, defval ?? choices[0], options)
    },
  })
  function choose(key: string, title: string, choices: readonly string[], defval: string, options?: InputOptions): string {
    const index = choices.indexOf(defval)
    if (index < 0) throw new Error(`Input "${key}": default must be one of ${choices.join(', ')}.`)
    const value = Math.round(declare({ key, label: label(title, key), default: index, options: choices.map((c, i) => ({ label: c, value: i })), ...legendOf(options) }))
    return choices[value >= 0 && value < choices.length ? value : index]
  }

  /** A plot's series, checked as it's called, so the error names the script's line; validate.ts accepts the same. */
  const needSeries = (call: string, value: unknown, what = 'a series of numbers'): void => {
    if (!Array.isArray(value) && !(value instanceof Float64Array)) throw new Error(`${call} needs ${what}, such as close or ta.sma(close, 14).`)
  }
  // Capped as the script runs, like the shapes below: a loop of plot() or hline() can't fill memory first.
  const addOutput = (output: Record<string, unknown>): void => {
    if (outputs.length >= SCRIPT_OUTPUT_CAP) throw new Error(`A script can render at most ${SCRIPT_OUTPUT_CAP} outputs.`)
    outputs.push(output)
  }
  const record = (style: string, values: unknown, options: unknown, extra: Record<string, unknown> = {}): void => {
    needSeries(style === 'fill' ? 'fill()' : style === 'histogram' ? 'histogram()' : 'plot()', values)
    if (style === 'fill') needSeries('fill()', extra.fillTo, 'a second series to fill to')
    const opts = options && typeof options === 'object' ? (options as Record<string, unknown>) : {}
    addOutput({ ...opts, ...earlierOutputOptions(style, opts), ...extra, values, style })
  }
  /** `style`: 'line' (default) | 'stepline' | 'circles' | 'cross' | 'columns' | 'histogram'. */
  const plot = (values: unknown, options?: unknown): void => {
    const style = options && typeof options === 'object' ? (options as Record<string, unknown>).style : undefined
    record(typeof style === 'string' ? style : 'line', values, options)
  }
  const histogram = (values: unknown, options?: unknown): void => record('histogram', values, options)
  const fill = (values: unknown, fillTo: unknown, options?: unknown): void => record('fill', values, options, { fillTo })
  const hline = (value: unknown, options?: unknown): void => {
    if (levels.length >= SCRIPT_LEVEL_CAP) throw new Error(`A script can draw at most ${SCRIPT_LEVEL_CAP} levels.`)
    levels.push({ ...(options && typeof options === 'object' ? options as Record<string, unknown> : {}), value })
  }
  const bgfill = (from: unknown, to: unknown, options?: unknown): void => {
    if (fills.length >= SCRIPT_LEVEL_CAP) throw new Error(`A script can draw at most ${SCRIPT_LEVEL_CAP} level fills.`)
    fills.push({ ...(options && typeof options === 'object' ? options as Record<string, unknown> : {}), from, to })
  }
  const opts = (options: unknown): Record<string, unknown> => (options && typeof options === 'object' ? options as Record<string, unknown> : {})
  // Caps are enforced as the script runs, so a runaway loop can't fill memory first.
  const push = (kind: keyof ScriptRawResult['shapes'], shape: Record<string, unknown>): void => {
    if (shapes[kind].length >= SHAPE_CAPS[kind]) throw new Error(`A script can draw at most ${SHAPE_CAPS[kind]} ${kind}.`)
    shapes[kind].push(shape)
  }
  /** A mark on one bar. `position`: 'above' / 'below' the candle, or 'price' with `price`. */
  const marker = (index: unknown, options?: unknown): void => push('markers', { ...opts(options), shape: shapeName(opts(options).shape), index })
  const line = (i1: unknown, p1: unknown, i2: unknown, p2: unknown, options?: unknown): void => {
    const o = opts(options)
    // The classic `dashed: true`.
    push('lines', { ...o, ...(o.dash === undefined && o.dashed === true ? { dash: 'dashed' } : {}), i1, p1, i2, p2 })
  }
  const labelShape = (index: unknown, price: unknown, text: unknown, options?: unknown): void => push('labels', { ...opts(options), ...earlierLabelOptions(opts(options)), index, price, text })
  const box = (i1: unknown, p1: unknown, i2: unknown, p2: unknown, options?: unknown): void => push('boxes', { ...opts(options), ...earlierBoxOptions(opts(options)), i1, p1, i2, p2 })
  /** A table pinned to a place on the pane (`position`: 'top_right' …), `rows` a list of rows of cells. */
  const table = (options?: unknown): void => push('tables', opts(options))
  /**
   * Plotshape: a marker on every bar where `cond` is truthy.
   * location 'abovebar' | 'belowbar' | 'absolute' (at `price[i]`, a series); the classic 'above' and 'below'
   * too, and its shape names ('triangleup', 'xcross', 'flag'…).
   */
  const plotshape = (cond: unknown, options?: unknown): void => {
    if (!cond || typeof (cond as ArrayLike<unknown>).length !== 'number') throw new Error('plotshape() needs a series of true/false values.')
    const o = opts(options)
    const series = cond as ArrayLike<unknown>
    const prices = o.price as ArrayLike<unknown> | undefined
    const position = o.location === 'belowbar' || o.location === 'below' ? 'below' : o.location === 'absolute' ? 'price' : 'above'
    const { location: _location, price: _price, ...style } = o
    const shape = shapeName(style.shape)
    for (let i = 0; i < series.length; i++) {
      if (!series[i]) continue
      const at = position === 'price' ? prices?.[i] : undefined
      if (position === 'price' && (typeof at !== 'number' || !Number.isFinite(at))) continue
      push('markers', { ...style, shape, index: i, position, ...(position === 'price' ? { price: at } : {}) })
    }
  }
  /** One value per bar, as the classic syntax asked of its bgcolor, plotchar and plotarrow. */
  const perBar = (value: unknown, name: string, what: string): ArrayLike<unknown> => {
    if (!value || typeof value === 'string' || typeof (value as ArrayLike<unknown>).length !== 'number') throw new Error(`${name}() expects ${what}`)
    const series = value as ArrayLike<unknown>
    if (series.length !== columns.close.length) throw new Error(`${name}() has ${series.length} values but the chart has ${columns.close.length} bars`)
    return series
  }
  /** The classic plotchar: a character (one or two) above, or below, every bar where `cond` is true. */
  const plotchar = (cond: unknown, options?: unknown): void => {
    const series = perBar(cond, 'plotchar', 'a boolean[] / number[] condition')
    const o = opts(options)
    const position = o.location === 'below' || o.location === 'belowbar' ? 'below' : 'above'
    const { location: _location, char, ...style } = o
    for (let i = 0; i < series.length; i++) {
      if (flagged(series[i])) push('markers', { ...style, index: i, position, shape: 'char', char: typeof char === 'string' && char ? char : '●' })
    }
  }
  /** The classic plotarrow: an up arrow above each bar where `series` is over zero, a down arrow below each under it. */
  const plotarrow = (values: unknown, options?: unknown): void => {
    const series = perBar(values, 'plotarrow', 'a boolean[] / number[] condition')
    const o = opts(options)
    const up = typeof o.colorup === 'string' ? o.colorup : '#089981'
    const down = typeof o.colordown === 'string' ? o.colordown : '#f23645'
    for (let i = 0; i < series.length; i++) {
      const value = series[i]
      if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) continue
      push('markers', value > 0 ? { index: i, position: 'above', shape: 'arrowUp', color: up } : { index: i, position: 'below', shape: 'arrowDown', color: down })
    }
  }
  /**
   * The classic bgcolor: a tint behind each bar (null leaves a bar as it is). Calls add up into one
   * background, the last color given for a bar winning, as they did.
   */
  let background: (string | null)[] | null = null
  const bgcolor = (colors: unknown): void => {
    const series = perBar(colors, 'bgcolor', 'an array of colors, one per bar')
    if (!background) {
      background = new Array<string | null>(series.length).fill(null)
      addOutput({ name: 'background', style: 'bgcolor', colors: background, values: new Array(series.length).fill(null) })
    }
    for (let i = 0; i < series.length; i++) {
      const color = series[i]
      if (typeof color === 'string' && color) background[i] = color
    }
  }
  /** Barcolor: per-bar candle colors (null keeps the candle's own). */
  const barcolor = (colors: unknown, options?: unknown): void => {
    addOutput({ ...opts(options), name: opts(options).name ?? 'bar color', style: 'barcolor', colors, values: new Array(columns.close.length).fill(null) })
  }

  const bars = columns.close.length
  // The index of each bar, and flags for the first and the last: built only for a script that names them
  // (three arrays as long as the history are most of a short script's run).
  const uses = scriptUses.get(compiled) ?? USES_ALL
  let barIndex: number[] | undefined
  if (uses.barIndex) {
    barIndex = new Array<number>(bars)
    for (let i = 0; i < bars; i++) barIndex[i] = i
  }
  let barstate: Readonly<{ isfirst: boolean[]; islast: boolean[] }> | undefined
  if (uses.barstate) {
    const isfirst = new Array<boolean>(bars).fill(false)
    const islast = new Array<boolean>(bars).fill(false)
    if (bars > 0) {
      isfirst[0] = true
      islast[bars - 1] = true
    }
    barstate = Object.freeze({ isfirst, islast })
  }

  // request(symbol, interval, field): another market's or time frame's series, lined up with this chart's bars.
  // Run once to find out what is asked for (it answers with gaps), the host fetches those, and a second run
  // gets them (context.resolved). A higher time frame's value holds until its bar has closed: no looking ahead.
  const requests: ScriptRequest[] = []
  const requested = new Set<string>()
  const request = (symbol?: unknown, interval?: unknown, field?: unknown): (number | null)[] => {
    const market = typeof symbol === 'string' && symbol.trim() ? symbol.trim() : context.symbol ?? ''
    if (market.length > REQUEST_SYMBOL_MAX) throw new Error(`request(): a market's name can be at most ${REQUEST_SYMBOL_MAX} characters.`)
    const written = typeof interval === 'string' ? interval.trim() : ''
    const frame = written ? scriptInterval(written) : context.interval ?? ''
    if (frame === null) throw new Error(`request(): "${written}" isn't a time frame. Use one like 5m, 1H, 4H, 1D or 1W.`)
    const read = field === undefined || field === null || field === '' ? 'close' : field
    if (typeof read !== 'string' || !(REQUEST_FIELDS as readonly string[]).includes(read)) throw new Error(`request(): "${String(field)}" isn't a field. Use one of ${REQUEST_FIELDS.join(', ')}.`)
    const asked: ScriptRequest = { symbol: market, interval: frame, field: read as RequestField }
    const key = requestKey(asked)
    if (!requested.has(key)) {
      if (requests.length >= SCRIPT_MAX_REQUESTS) throw new Error(`A script can request at most ${SCRIPT_MAX_REQUESTS} different markets or time frames, and this is the ${SCRIPT_MAX_REQUESTS + 1}th.`)
      requested.add(key)
      requests.push(asked)
    }
    const found = context.resolved?.[key]
    if (!found || found.length !== bars) return new Array<number | null>(bars).fill(null)
    return Array.from(found, (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null))
  }

  // alertcondition(condition, title, message): a condition the New alert dialog offers, by its title.
  // alert(condition, message) is the classic engine's name for it.
  const alerts: ScriptAlertCondition[] = []
  const alertcondition = (condition: unknown, title?: unknown, message?: unknown): void => {
    if (!condition || typeof (condition as ArrayLike<unknown>).length !== 'number' || typeof condition === 'string') throw new Error('alertcondition() needs a series of true/false values as its first argument, such as ta.crossover(fast, slow).')
    const series = condition as ArrayLike<unknown>
    if (series.length !== bars) throw new Error(`alertcondition() has ${series.length} values but the chart has ${bars} bars.`)
    if (alerts.length >= SCRIPT_MAX_ALERT_CONDITIONS) throw new Error(`A script can raise at most ${SCRIPT_MAX_ALERT_CONDITIONS} alert conditions.`)
    const text = (value: unknown, fallback: string, max: number): string => (typeof value === 'string' && cutText(value.trim(), max)) || fallback
    let name = text(title, text(message, `Alert ${alerts.length + 1}`, 60), 60)
    for (let copy = 2; alerts.some((entry) => entry.title === name); copy++) name = `${cutText(name, 54)} (${copy})`
    alerts.push({
      title: name,
      message: text(message, name, 200),
      when: Array.from(series as ArrayLike<unknown>, (value) => value === true || (typeof value === 'number' && value !== 0 && Number.isFinite(value))),
    })
  }
  const alert = (condition: unknown, message?: unknown): void => alertcondition(condition, message, message)

  // strategy.position / entry / exit / close: orders for the simulation that runs after the script (strategy.ts).
  const strategyConfig: StrategyConfig = { ...DEFAULT_STRATEGY_CONFIG }
  const entries: EntryOrder[] = []
  const exits: ExitOrder[] = []
  let placesOrders = false
  const flags = (when: unknown, name: string): boolean[] => {
    if (!when || typeof (when as ArrayLike<unknown>).length !== 'number' || typeof when === 'string') throw new Error(`${name} needs a series of true/false values for \`when\`, such as ta.crossover(fast, slow).`)
    const series = when as ArrayLike<unknown>
    if (series.length !== bars) throw new Error(`${name} \`when\` has ${series.length} values but the chart has ${bars} bars.`)
    return Array.from(series, (value) => value === true || (typeof value === 'number' && value !== 0 && Number.isFinite(value)))
  }
  const levelSeries = (value: unknown, name: string): (number | null)[] => {
    if (typeof value === 'number' && Number.isFinite(value)) return new Array<number | null>(bars).fill(value)
    if (value && typeof (value as ArrayLike<unknown>).length === 'number' && typeof value !== 'string') {
      const series = value as ArrayLike<unknown>
      if (series.length !== bars) throw new Error(`${name} has ${series.length} values but the chart has ${bars} bars.`)
      return Array.from(series, (level) => (typeof level === 'number' && Number.isFinite(level) ? level : null))
    }
    throw new Error(`${name} needs a price, or a series with a price for each bar.`)
  }
  const orderId = (id: unknown): string => (typeof id === 'string' && id.trim() ? id.trim().slice(0, 40) : 'trade')
  const strategy = Object.freeze({
    /** Starting capital, order size (units, or a percent of equity with qtyType), pyramiding, commission and slippage. */
    position(options: Record<string, unknown> = {}): void {
      placesOrders = true
      const o = options && typeof options === 'object' ? options : {}
      if (typeof o.initialCapital === 'number' && o.initialCapital > 0) strategyConfig.initialCapital = o.initialCapital
      if (typeof o.defaultQty === 'number' && o.defaultQty > 0) strategyConfig.defaultQty = o.defaultQty
      if (o.qtyType === 'fixed' || o.qtyType === 'percentEquity') strategyConfig.qtyType = o.qtyType
      if (typeof o.pyramiding === 'number' && Number.isFinite(o.pyramiding)) strategyConfig.pyramiding = Math.max(1, Math.floor(o.pyramiding))
      if (typeof o.commission === 'number' && o.commission >= 0) strategyConfig.commission = o.commission
      if (typeof o.slippage === 'number' && o.slippage >= 0) strategyConfig.slippage = o.slippage
    },
    /** Opens a position, `direction` 'long' or 'short', on every bar `when` is true (filled at the next open). */
    entry(id: unknown, options: Record<string, unknown> = {}): void {
      placesOrders = true
      const o = options && typeof options === 'object' ? options : {}
      if (o.direction !== 'long' && o.direction !== 'short') throw new Error("strategy.entry() needs direction: 'long' or 'short'.")
      entries.push({
        id: orderId(id),
        direction: o.direction,
        when: flags(o.when, 'strategy.entry()'),
        ...(typeof o.qty === 'number' && o.qty > 0 ? { qty: o.qty } : {}),
      })
    },
    /** Closes the position named `id` on a signal (`when`), at a `stop` or `limit` price, or with a `trail`ing stop. */
    exit(id: unknown, options: Record<string, unknown> = {}): void {
      placesOrders = true
      const o = options && typeof options === 'object' ? options : {}
      const order: ExitOrder = { id: orderId(id), when: o.when === undefined ? null : flags(o.when, 'strategy.exit()') }
      if (typeof o.qty === 'number' && o.qty > 0) order.qty = o.qty
      if (o.stop !== undefined) order.stop = levelSeries(o.stop, 'strategy.exit() stop')
      if (o.limit !== undefined) order.limit = levelSeries(o.limit, 'strategy.exit() limit')
      if (typeof o.trail === 'number' && o.trail > 0) order.trail = o.trail
      if (!order.when && !order.stop && !order.limit && order.trail === undefined) throw new Error('strategy.exit() needs a `when`, a `stop`, a `limit` or a `trail`.')
      exits.push(order)
    },
    /** Closes `id` (or every position, with 'all') when `when` is true; with no `when`, at the last bar. */
    close(id?: unknown, when?: unknown): void {
      placesOrders = true
      const target = typeof id === 'string' && id.trim() ? id.trim() : 'all'
      if (when === undefined) exits.push({ id: target, when: null, flatten: true })
      else exits.push({ id: target, when: flags(when, 'strategy.close()') })
    },
  })

  const { open, high, low, close, volume, time, buyVolume } = columns
  // `ta` for this run: the shared functions, and the ones that read these bars (ta.atr(14), ta.supertrend(10, 3) …).
  const ta = Object.freeze({ ...TA, ...boundTa(columns, TA as unknown as EngineTa) })
  compiled(
    input, ta, MATH, taLib.na, taLib.nz, plot, histogram, fill, hline, bgfill,
    plotshape, marker, line, labelShape, box, table, barcolor,
    bgcolor, plotchar, plotarrow, ARRAY_API, COLOR_API, STR_API,
    request, strategy, alertcondition, alert, histogram,
    SERIES_HELPERS.hist, SERIES_HELPERS.scan, SERIES_HELPERS.fold, SERIES_HELPERS.iff, barIndex, barstate,
    open, high, low, close, volume, time, buyVolume,
    sourceColumn(4, columns), sourceColumn(5, columns), sourceColumn(6, columns), close.length,
    TA.sma, TA.ema, TA.wma, TA.highest, TA.lowest, TA.change,
    // Shadowed globals (see SCRIPT_PARAMS).
  )

  // A strategy's own settings are inputs too: what the script's strategy.position() says is their default,
  // and what the user sets (they're kept with the indicator, like the script's own) wins.
  let strategyResult: ScriptStrategy | undefined
  if (placesOrders) {
    const positive = (value: number, fallback: number): number => (Number.isFinite(value) && value > 0 ? value : fallback)
    const atLeastZero = (value: number, fallback: number): number => (Number.isFinite(value) && value >= 0 ? value : fallback)
    const percent = strategyConfig.qtyType === 'percentEquity'
    const config: StrategyConfig = {
      ...strategyConfig,
      initialCapital: positive(declare({ key: 'strategy_capital', label: 'Starting capital', default: strategyConfig.initialCapital, min: 1, legend: false }), strategyConfig.initialCapital),
      defaultQty: positive(declare({ key: 'strategy_qty', label: percent ? 'Order size (% of equity)' : 'Order size (units)', default: strategyConfig.defaultQty, min: 0, legend: false }), strategyConfig.defaultQty),
      commission: atLeastZero(declare({ key: 'strategy_commission', label: 'Commission (per unit, each side)', default: strategyConfig.commission, min: 0, legend: false }), strategyConfig.commission),
      slippage: atLeastZero(declare({ key: 'strategy_slippage', label: 'Slippage (price, against you)', default: strategyConfig.slippage, min: 0, legend: false }), strategyConfig.slippage),
    }
    if (mode === 'run') strategyResult = { ...simulate({ open, high, low, close, time }, config, entries, exits, bars), config }
  }
  return { params: declared, outputs, levels, fills, shapes, requests, alerts, ...(strategyResult ? { strategy: strategyResult } : {}), ...(placesOrders ? { placesOrders } : {}) } as { params: IndicatorParam[] } & ScriptRawResult & { placesOrders?: boolean }
}

export function declareScript(source: string, compiled: CompiledScript = compileScript(source)): ScriptDeclaration {
  const { params, placesOrders } = execute(compiled, 'declare', {}, emptyColumns()) as { params: IndicatorParam[]; placesOrders?: boolean }
  return { header: parseHeader(source), params, ...(placesOrders ? { strategy: true } : {}) }
}

/** What the script produced, unvalidated; run it through validateResult() before drawing. */
export function runScript(compiled: CompiledScript, params: Readonly<Record<string, number>>, columns: ScriptColumns, context: ScriptContext = {}): ScriptRawResult {
  const { outputs, levels, fills, shapes, requests, alerts, strategy } = execute(compiled, 'run', params, columns, context)
  return { outputs, levels, fills, shapes, requests, alerts, ...(strategy ? { strategy } : {}) }
}
