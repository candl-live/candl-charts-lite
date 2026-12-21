/// <reference lib="webworker" />
/**
 * Indicator script worker. One of these per pool slot, reused across scripts
 * and instances for the whole page.
 *
 * Bootstrap order matters: the module imports (engine, ta) evaluate first and
 * capture what the runtime needs, then lockdown() (lockdown.ts) leaves only the
 * language's own globals within reach and freezes them, then the message handler
 * starts. No user source runs before lockdown().
 *
 * An answer is posted from a task of its own, after whatever the script left
 * to run once it returned (a promise's callbacks, an async function's rest) has
 * run: work that never ends keeps the answer back, so the run that left it is
 * the one stopped for taking too long, not the next script on this worker.
 *
 * Protocol v1 (main → worker):
 *   {v:1, type:'data',    datasetId, version, columns}
 *   {v:1, type:'patch',   datasetId, version, from, rows}   (the newest bars only: the bars from `from` on, seven numbers
 *     a bar in COLUMN_KEYS order, which take the copy at version − 1 to `version`; a copy at any other version is dropped)
 *   {v:1, type:'drop',    datasetId}
 *   {v:1, type:'declare', requestId, hash, source, tracked?}
 *   {v:1, type:'run',     requestId, hash, source, datasetId, version, params, context?, tracked?}
 *     context: {symbol?, interval?, resolved?: {key: Float64Array}} (request(): the chart's own market and time
 *     frame, and the series a first run asked for, lined up with the bars; NaN = no value)
 * worker → main:
 *   {v:1, requestId, ok:true, declaration? | outputs, levels, fills, shapes, requests, alerts, strategy?}
 *   | {v:1, requestId, ok:true, located: {call, ownWords}}   (with `tracked`: the source with its calls marked,
 *     call-locate.ts; it's run instead and says which call was under way when it failed)
 *   | {v:1, requestId, ok:false, error, kind, line?, column?, locatable?}
 */
import {
  COLUMN_KEYS,
  compileScript,
  compileTrackedScript,
  declareScript,
  runScript,
  scriptLineOffset,
  type CompiledScript,
  type ScriptColumns,
  type ScriptContext,
} from './engine'
import { rerunTracked } from './call-locate'
import { lockdown } from './lockdown'
import { ScriptError, lineCountOf, ownPosition, stackPosition, userPosition } from './script-error'

const scope = self as unknown as DedicatedWorkerGlobalScope
const post = scope.postMessage.bind(scope)
const listen = scope.addEventListener.bind(scope)
const later = scope.setTimeout.bind(scope)
/** Posts an answer once the tasks a script queued behind its run are done (see the top of the file). */
const reply = (answer: Record<string, unknown>, transfer: Transferable[] = []): void => {
  later(() => post(answer, transfer), 0)
}

/** The longest text an answer carries in one field: what the page keeps of the longest (an error, 500) and no more. */
const TEXT_MAX = 500
/** The fields the page reads of each thing a script draws (validate.ts, validate-shapes.ts); nothing else is sent. */
const OUTPUT_FIELDS = ['name', 'color', 'style', 'lineWidth', 'lineStyle', 'upColor', 'downColor', 'signed', 'fillOpacity', 'offset'] as const
const LEVEL_FIELDS = ['value', 'dash', 'name', 'color'] as const
const FILL_FIELDS = ['from', 'to', 'color', 'opacity'] as const
const SHAPE_FIELDS = {
  markers: ['index', 'position', 'price', 'shape', 'color', 'text', 'textColor', 'tip', 'char', 'textSize'],
  lines: ['i1', 'p1', 'i2', 'p2', 'color', 'width', 'dash', 'extend'],
  labels: ['index', 'price', 'text', 'color', 'textColor', 'anchor', 'textSize'],
  boxes: ['i1', 'p1', 'i2', 'p2', 'border', 'fill', 'fillOpacity', 'text', 'textColor', 'textSize', 'textAlign', 'textValign'],
  tables: ['position', 'bg', 'border', 'textColor', 'textSize'],
} as const
const TABLE_CELL_FIELDS = ['text', 'textColor', 'bg', 'span', 'align'] as const

/** A table's fields and its rows of cells, each a plain value; rows past what the page keeps aren't sent. */
function plainTable(entry: unknown): Record<string, unknown> {
  const plain = pick(entry, SHAPE_FIELDS.tables)
  const rows = entry && typeof entry === 'object' ? (entry as Record<string, unknown>).rows : undefined
  if (Array.isArray(rows)) {
    plain.rows = rows.slice(0, 61).map((row) => (Array.isArray(row)
      ? row.slice(0, 11).map((cell) => (cell && typeof cell === 'object' ? pick(cell, TABLE_CELL_FIELDS) : plainValue(cell) ?? ''))
      : row))
  }
  return plain
}

/** A number, a true/false or a text (cut to TEXT_MAX) as it is; anything else a script put there is left out. */
function plainValue(value: unknown): number | boolean | string | undefined {
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return value.length > TEXT_MAX ? value.slice(0, TEXT_MAX) : value
  return undefined
}

/** `entry`'s known fields, each a plain value. */
function pick(entry: unknown, fields: readonly string[]): Record<string, unknown> {
  const plain: Record<string, unknown> = {}
  if (!entry || typeof entry !== 'object') return plain
  for (const field of fields) {
    const value = plainValue((entry as Record<string, unknown>)[field])
    if (value !== undefined) plain[field] = value
  }
  return plain
}

/** A color for each bar: the texts (a color's name is short), null for anything else. */
/**
 * A bar-by-bar colour series as the page takes it: each colour once in `palette`, and each bar's as its place
 * there plus one (0: none). A typed array goes to the page without being copied, and a chart of 100,000 bars in
 * two colours sends two strings, not 100,000. More colours than an index can hold go as they are.
 */
function plainColors(colors: unknown[], transfer: Transferable[]): PackedColors | (string | null)[] {
  const palette: string[] = []
  const places = new Map<string, number>()
  const index = new Uint16Array(colors.length)
  for (let i = 0; i < colors.length; i++) {
    const color = colors[i]
    if (typeof color !== 'string' || color.length > 64) continue
    let place = places.get(color)
    if (place === undefined) {
      if (palette.length === 0xffff) return colors.map((c) => (typeof c === 'string' && c.length <= 64 ? c : null))
      palette.push(color)
      place = palette.length
      places.set(color, place)
    }
    index[i] = place
  }
  transfer.push(index.buffer)
  return { palette, index }
}

interface PackedColors {
  palette: string[]
  index: Uint16Array
}

const compiled = new Map<string, CompiledScript>()
/** A copy of a chart's candles: `columns` are views of `length` bars over `backing`, which has room for more. */
interface HeldDataset {
  version: number
  columns: ScriptColumns
  backing: ScriptColumns
}
const datasets = new Map<string, HeldDataset>()
const COMPILE_CACHE_LIMIT = 256

function compiledFor(hash: string, source: string): CompiledScript {
  let fn = compiled.get(hash)
  if (!fn) {
    if (compiled.size >= COMPILE_CACHE_LIMIT) compiled.clear()
    fn = compileScript(source)
    compiled.set(hash, fn)
  }
  return fn
}

function message(error: unknown): string {
  const text = error && typeof (error as Error).message === 'string' ? (error as Error).message : String(error)
  return text.slice(0, TEXT_MAX)
}

/**
 * A failure as the page hears it: what went wrong, what kind of error, and where
 * in the script it was, from the frame of the script's own in the stack.
 * A syntax error has none: the script never ran.
 */
function failure(error: unknown, source: string): { error: string; kind: string; line?: number; column?: number } {
  if (error instanceof ScriptError) return { error: error.reason, kind: error.kind, ...(error.line !== undefined ? { line: error.line, column: error.column } : {}) }
  const position = userPosition(stackPosition((error as { stack?: string } | null)?.stack) ?? ownPosition(error), scriptLineOffset(), lineCountOf(source))
  const kind = error && typeof (error as Error).name === 'string' ? (error as Error).name.slice(0, 60) : 'Error'
  return { error: message(error), kind, ...(position ? { line: position.line, column: position.column } : {}) }
}

/** What a run message says about the chart and the series it was asked for, as the engine takes it. */
function contextOf(raw: unknown): ScriptContext {
  if (!raw || typeof raw !== 'object') return {}
  const record = raw as Record<string, unknown>
  const resolved: Record<string, Float64Array> = {}
  if (record.resolved && typeof record.resolved === 'object') {
    for (const [key, value] of Object.entries(record.resolved as Record<string, unknown>)) if (value instanceof Float64Array) resolved[key] = value
  }
  return {
    ...(typeof record.symbol === 'string' ? { symbol: record.symbol } : {}),
    ...(typeof record.interval === 'string' ? { interval: record.interval } : {}),
    resolved,
  }
}

/** Puts the bars of a patch into a held copy: the last bar it had, as it changed, and any added after it. */
function applyPatch(held: HeldDataset, from: number, rows: Float64Array): void {
  const count = rows.length / COLUMN_KEYS.length
  const length = Math.max(held.columns.close.length, from + count)
  if (length > held.backing.close.length) {
    const capacity = Math.ceil(length * 1.25) + 64
    held.backing = Object.fromEntries(COLUMN_KEYS.map((key) => {
      const grown = new Float64Array(capacity)
      grown.set(held.columns[key])
      return [key, grown]
    })) as unknown as ScriptColumns
  }
  for (let k = 0; k < count; k++) {
    for (let c = 0; c < COLUMN_KEYS.length; c++) held.backing[COLUMN_KEYS[c]][from + k] = rows[k * COLUMN_KEYS.length + c]
  }
  held.columns = Object.fromEntries(COLUMN_KEYS.map((key) => [key, held.backing[key].subarray(0, length)])) as unknown as ScriptColumns
}

function handle(data: Record<string, unknown>): void {
  if (!data || data.v !== 1) return
  if (data.type === 'data') {
    const columns = data.columns as ScriptColumns
    datasets.set(String(data.datasetId), { version: Number(data.version), columns, backing: columns })
    return
  }
  if (data.type === 'patch') {
    const id = String(data.datasetId)
    const held = datasets.get(id)
    const version = Number(data.version)
    const rows = data.rows
    // Only the copy one version behind can take it; any other is out of step, and says so when it is asked to run.
    if (!held || held.version !== version - 1 || !(rows instanceof Float64Array)) {
      datasets.delete(id)
      return
    }
    applyPatch(held, Number(data.from), rows)
    held.version = version
    return
  }
  if (data.type === 'drop') {
    datasets.delete(String(data.datasetId))
    return
  }
  const requestId = data.requestId
  const source = String(data.source ?? '')
  /** The failed request again, with another compiled copy of the script (to find where it failed). */
  let rerun: ((compiled: CompiledScript) => void) | null = null
  try {
    const hash = String(data.hash)
    const tracked = typeof data.tracked === 'string' ? data.tracked : null
    if (data.type === 'declare') {
      rerun = (compiled) => { declareScript(source, compiled) }
      if (tracked !== null) {
        reply({ v: 1, requestId, ok: true, located: locate(tracked, rerun) })
        return
      }
      reply({ v: 1, requestId, ok: true, declaration: declareScript(source, compiledFor(hash, source)) })
      return
    }
    if (data.type === 'run') {
      const dataset = datasets.get(String(data.datasetId))
      if (!dataset || dataset.version !== data.version) throw new Error('Candle data is out of date.')
      const params = (data.params ?? {}) as Record<string, number>
      const columns = dataset.columns
      const context = contextOf(data.context)
      rerun = (compiled) => { runScript(compiled, params, columns, context) }
      if (tracked !== null) {
        reply({ v: 1, requestId, ok: true, located: locate(tracked, rerun) })
        return
      }
      const raw = runScript(compiledFor(hash, source), params, columns, context)
      // Ship series as Float64Arrays (NaN = no value) and transfer them, which
      // is far cheaper than cloning 50k-element arrays of number|null.
      const transfer: ArrayBuffer[] = []
      const pack = (series: unknown): Float64Array | null => {
        if (!Array.isArray(series) && !(series instanceof Float64Array)) return null
        const packed = new Float64Array(series.length)
        for (let i = 0; i < series.length; i++) {
          const v = series[i]
          packed[i] = typeof v === 'number' ? v : NaN
        }
        transfer.push(packed.buffer)
        return packed
      }
      // Only the fields the page reads go, as plain values: a script can put anything in its options.
      const outputs = raw.outputs.map((output) => {
        const plain = pick(output, OUTPUT_FIELDS)
        plain.values = pack(output.values)
        if (output.fillTo !== undefined) plain.fillTo = pack(output.fillTo)
        if (Array.isArray(output.colors)) plain.colors = plainColors(output.colors, transfer)
        return plain
      })
      const shapes = {
        markers: raw.shapes.markers.map((shape) => pick(shape, SHAPE_FIELDS.markers)),
        lines: raw.shapes.lines.map((shape) => pick(shape, SHAPE_FIELDS.lines)),
        labels: raw.shapes.labels.map((shape) => pick(shape, SHAPE_FIELDS.labels)),
        boxes: raw.shapes.boxes.map((shape) => pick(shape, SHAPE_FIELDS.boxes)),
        tables: raw.shapes.tables.map(plainTable),
      }
      // The conditions: one byte a bar. The strategy's equity goes as a Float64Array like the plots do.
      const alerts = raw.alerts.map((alert) => {
        const when = new Uint8Array(alert.when.length)
        for (let i = 0; i < when.length; i++) when[i] = alert.when[i] ? 1 : 0
        transfer.push(when.buffer)
        return { title: alert.title, message: alert.message, when }
      })
      const strategy = raw.strategy
        ? { config: raw.strategy.config, stats: raw.strategy.stats, trades: raw.strategy.trades, open: raw.strategy.open, fills: raw.strategy.fills, equity: pack(raw.strategy.equity) }
        : undefined
      reply({ v: 1, requestId, ok: true, outputs, levels: raw.levels.map((level) => pick(level, LEVEL_FIELDS)), fills: raw.fills.map((fill) => pick(fill, FILL_FIELDS)), shapes, requests: raw.requests, alerts, ...(strategy ? { strategy } : {}) }, transfer)
      return
    }
    throw new Error(`Unknown request type ${String(data.type)}.`)
  } catch (error) {
    const failed = failure(error, source)
    // No place for it (an error inside a built-in, in Safari's engine): the page
    // can send the script back with its calls marked, to find the call.
    const locatable = failed.line === undefined && failed.kind !== 'SyntaxError' && rerun !== null
    reply({ v: 1, requestId, ok: false, ...failed, ...(locatable ? { locatable: true } : {}) })
  }
}

/**
 * A failed request run again with the script's calls marked (`tracked`, made
 * by the page with call-locate.ts): which call was under way when it failed,
 * and whether the browser's own TypeError came from inside it (not from the
 * script's own code), so the page can say which call got a value it can't use.
 */
function locate(tracked: string, rerun: (compiled: CompiledScript) => void): { call: number | null; ownWords: boolean } {
  const found = rerunTracked(tracked, compileTrackedScript, rerun)
  if (!found) return { call: null, ownWords: false }
  return { call: found.call, ownWords: found.error instanceof TypeError && ownPosition(found.error) === null && stackPosition((found.error as Error).stack) === null }
}

listen('message', (event: MessageEvent<Record<string, unknown>>) => handle(event.data))
lockdown(scope)
// Loaded and locked down: the pool starts a run's clock from here, not from
// the worker's start (a cold one on a busy device can take a while).
post({ v: 1, type: 'ready' })
