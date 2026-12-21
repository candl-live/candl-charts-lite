import type { Candle } from '../../core/types'
import { customScriptId, type CustomIndicatorScript } from '../custom-ids'
import { indicatorLabel, type ComputedIndicator, type IndicatorInstance } from '../runtime'
import type { RunContext } from '../scripting/pool'
import type { IndicatorDef, IndicatorResult } from '../types'
import { PREVIEW_UID } from './constants'
import type { IndicatorLayer } from './index'

/**
 * What a run is for. `runKey` names the code, the inputs and the chart it is told about; `key` is that and the
 * candles as they were when it was asked for. A result is kept while its `key` is the one wanted, and a run that
 * comes back late is still drawn when only the candles moved on (the same `runKey`).
 */
interface Wanted {
  key: string
  runKey: string
}

interface Flight extends Wanted {
  /** The series (see RunBook.series) it was started on. */
  series: number
}

/** What the layer knows about its indicators' runs: which are on their way, and what each result on the chart was computed for. */
export class RunBook {
  /** Goes up each time a pass takes in changed candles (a tick, or others altogether). */
  dataVersion = 0
  /** Goes up when the candles are others altogether (another market, history paged in), not the same ones with a newer last bar. */
  series = 0
  /** The one run each indicator has on its way, by uid: no second one starts until it is back. */
  readonly flights = new Map<string, Flight>()
  /** What the last pass wanted for each indicator. */
  readonly wanted = new Map<string, Wanted>()
  /** What the result each indicator has on the chart was computed for. */
  readonly held = new Map<string, Wanted>()
  /** Runs that went over the time budget, by uid: not started again for the same code and inputs on as many bars. */
  readonly stalled = new Map<string, { runKey: string; bars: number; message: string }>()
  /** The last failure each indicator logged, so the console hears it once. */
  readonly logged = new Map<string, string>()
  private readonly definitionIds = new WeakMap<IndicatorDef, number>()
  private nextDefinitionId = 0

  /** A number for a definition that runs on this thread (it has no source to hash): another definition, another number. */
  definitionId(definition: IndicatorDef): number {
    let id = this.definitionIds.get(definition)
    if (id === undefined) {
      id = this.nextDefinitionId++
      this.definitionIds.set(definition, id)
    }
    return id
  }

  /** Other candles altogether: what is on its way was computed from the old ones, and is not drawn when it lands. */
  newSeries(): void {
    this.series += 1
    this.flights.clear()
  }

  /** The results went with their market: so does what was known about them, and what had stalled on it. */
  clearResults(): void {
    this.held.clear()
    this.stalled.clear()
  }

  /** An indicator left the chart. */
  forget(uid: string): void {
    this.flights.delete(uid)
    this.wanted.delete(uid)
    this.held.delete(uid)
    this.stalled.delete(uid)
    this.logged.delete(uid)
  }

  /** Whether the result on the chart for `uid` is from older candles than the last pass saw (one kept while hidden, or one whose newer run is on its way). */
  isBehind(uid: string): boolean {
    const held = this.held.get(uid)
    const wanted = this.wanted.get(uid)
    return held !== undefined && wanted !== undefined && held.key !== wanted.key
  }

  clear(): void {
    this.flights.clear()
    this.wanted.clear()
    this.held.clear()
    this.stalled.clear()
    this.logged.clear()
  }
}

interface ScriptRun {
  definition: IndicatorDef
  label: string
  source: string
  instance: IndicatorInstance
  /** The custom script being edited, which reports its status to the editor. */
  preview: CustomIndicatorScript | null
  hash?: string
}

/**
 * One pass over the indicators on the chart: each gets the result it should have for the candles as they are.
 *
 * - A result already computed for the same code, inputs and candles is kept; only what changed runs.
 * - An indicator whose run is still on its way is not started again: when that run lands, it runs once more if
 *   the candles (or its inputs) have moved on since. So a slow script is never running twice, and under steady
 *   ticks each of its runs is drawn.
 * - An indicator that is hidden, or not shown on this interval, keeps its last result until it is shown again.
 *
 * `takeCandles`: take in what changed in the candles since the last pass (a tick's pass, which also restarts the
 * tick throttle). Without it the pass only looks at the indicators themselves (one added, an input changed, a
 * run landed), on the candles the last pass saw.
 */
export function recompute(layer: IndicatorLayer, takeCandles = true): void {
  if (layer.destroyed) return
  const book = layer.runs
  const source = layer.candles as Candle[]
  if (takeCandles) layer.lastCompute = performance.now()
  // Candles that are others altogether are always taken in: nothing can run on the ones before.
  if ((takeCandles || layer.candlesDirty === 'full') && layer.candlesDirty !== 'none') {
    book.dataVersion += 1
    // Without the runtime there's no dataset: it's built whole when the runtime comes.
    if (layer.dataset) {
      if (layer.candlesDirty === 'tail') layer.dataset.updateTail(source)
      else layer.dataset.update(source)
    }
    layer.candlesDirty = 'none'
  }
  const live = new Set<string>()
  for (const instance of layer.instances) {
    live.add(instance.uid)
    const scriptId = customScriptId(instance.id)
    if (scriptId) {
      const script = layer.customScripts.get(scriptId)
      if (script && layer.runtime) request(layer, { definition: layer.runtime.customIndicatorDefinition(script), label: script.name, source: script.source, instance, preview: null })
      else drop(layer, instance.uid)
      continue
    }
    const definition = layer.definitionOf(instance.id)
    if (!definition) {
      drop(layer, instance.uid)
      continue
    }
    const label = indicatorLabel(definition, instance.params)
    if (definition.needsVolume && !hasVolume(source)) {
      // Feeds without real volume (some forex and index sources) would give
      // a flat or meaningless line; say so instead.
      drop(layer, instance.uid)
      layer.results.set(instance.uid, { instance, definition, label, outputs: [], notice: 'No volume data' })
      continue
    }
    if (definition.script && layer.pool) request(layer, { definition, label, source: definition.script.source, instance, preview: null, hash: definition.script.hash })
    else runHere(layer, definition, label, instance, source)
  }
  if (layer.customPreview && layer.runtime) {
    const script = layer.customPreview
    live.add(PREVIEW_UID)
    request(layer, {
      definition: layer.runtime.customIndicatorDefinition(script),
      label: script.name,
      source: script.source,
      instance: { uid: PREVIEW_UID, id: `custom:${script.id}`, params: {} },
      preview: script,
    })
  }
  for (const uid of layer.results.keys()) if (!live.has(uid)) layer.results.delete(uid)
  for (const known of [book.flights, book.wanted, book.held, book.stalled, book.logged]) {
    for (const uid of known.keys()) if (!live.has(uid)) book.forget(uid)
  }
  layer.publish()
}

/** No result for `uid`, and nothing wanted for it: whatever is on its way for it is not drawn when it lands. */
function drop(layer: IndicatorLayer, uid: string): void {
  layer.results.delete(uid)
  layer.runs.held.delete(uid)
  layer.runs.wanted.delete(uid)
}

/** The result `uid` has, under the instance as it is now (a colour or a label may have changed; what it computed has not). */
function keep(layer: IndicatorLayer, held: ComputedIndicator, run: Pick<ScriptRun, 'definition' | 'label' | 'instance'>): void {
  layer.results.set(run.instance.uid, { ...held, instance: run.instance, definition: run.definition, label: run.label })
}

/**
 * Not on the chart now (hidden, or not shown on this interval), with a result from the same code and inputs: that
 * result is kept as it is until the indicator is shown again. One that raises alert conditions or places orders
 * is read while hidden too, so it keeps running.
 */
function restsOffChart(layer: IndicatorLayer, instance: IndicatorInstance, held: ComputedIndicator | undefined, runKey: string): held is ComputedIndicator {
  if (!held || held.failed || held.alerts || held.strategy || layer.isShown(instance)) return false
  return layer.runs.held.get(instance.uid)?.runKey === runKey
}

/** An indicator that runs on this thread (one defined at run time, or any where workers don't exist). */
function runHere(layer: IndicatorLayer, definition: IndicatorDef, label: string, instance: IndicatorInstance, source: Candle[]): void {
  const book = layer.runs
  const uid = instance.uid
  const runKey = `here:${book.definitionId(definition)}|${JSON.stringify(instance.params)}`
  const key = `${runKey}|${book.dataVersion}`
  book.wanted.set(uid, { key, runKey })
  const held = layer.results.get(uid)
  if (held && book.held.get(uid)?.key === key) return keep(layer, held, { definition, label, instance })
  if (restsOffChart(layer, instance, held, runKey)) return keep(layer, held, { definition, label, instance })
  try {
    const result = definition.run ? definition.run(source, instance.params) : { outputs: definition.compute(source, instance.params), levels: [], levelFills: [] }
    layer.results.set(uid, { instance, definition, label, ...result, bars: source.length })
    book.held.set(uid, { key, runKey })
  } catch (error) {
    layer.results.delete(uid)
    book.held.delete(uid)
    console.warn(`[candl] indicator ${definition.id} failed`, error)
  }
}

/** A script's result for the candles as they are: the one it has, the one on its way, or a new run in the worker pool. */
function request(layer: IndicatorLayer, run: ScriptRun): void {
  const { definition, label, source, instance, preview, hash } = run
  const book = layer.runs
  const uid = instance.uid
  if (!layer.pool || !layer.runtime || !layer.dataset) {
    if (preview) layer.emitCustomStatus({ scriptId: preview.id, state: 'error', message: 'Custom indicators are unavailable in this browser.' })
    drop(layer, uid)
    return
  }
  const chart = layer.requestHost?.chart()
  const context: RunContext = chart ? { symbol: chart.symbol, interval: chart.interval } : {}
  const runKey = `${hash ?? source}|${JSON.stringify(instance.params)}|${context.symbol ?? ''}|${context.interval ?? ''}`
  const key = `${runKey}|${book.dataVersion}`
  book.wanted.set(uid, { key, runKey })
  // A run that went over the time budget isn't started again for the same
  // code and inputs: every candle tick restarted it (a worker spinning at
  // 100% while the editor said "Compiling…" for ever). New code runs, and so does the same code on fewer bars.
  const stalled = book.stalled.get(uid)
  if (stalled && stalled.runKey === runKey && layer.dataset.length >= stalled.bars) {
    book.held.delete(uid)
    if (preview) layer.emitCustomStatus({ scriptId: preview.id, state: 'error', message: stalled.message })
    else layer.results.set(uid, { instance, definition, label, outputs: [], notice: stalled.message, failed: true })
    return
  }
  const held = layer.results.get(uid)
  if (held && book.held.get(uid)?.key === key) return keep(layer, held, run)
  if (!preview && restsOffChart(layer, instance, held, runKey)) return keep(layer, held, run)
  // Until the new run lands the last one stays, under the instance as it is now (not one left by another indicator that had this uid).
  if (held && held.instance.id === instance.id) keep(layer, held, run)
  // Its run is on its way: when that lands it runs again if this isn't what it was for.
  if (book.flights.has(uid)) return
  if (preview) layer.emitCustomStatus({ scriptId: preview.id, state: 'running', message: 'Compiling live preview…' })
  start(layer, run, { key, runKey, series: book.series }, context)
}

function start(layer: IndicatorLayer, run: ScriptRun, flight: Flight, context: RunContext): void {
  const { definition, label, source, instance, preview, hash } = run
  const book = layer.runs
  const uid = instance.uid
  const runtime = layer.runtime
  const pool = layer.pool
  const dataset = layer.dataset
  if (!runtime || !pool || !dataset) return
  book.flights.set(uid, flight)
  const bars = dataset.length
  const mine = (): boolean => !layer.destroyed && book.flights.get(uid) === flight
  /** This run is over: the next pass may start another, and does so now if this one was not for what is wanted. */
  const landed = (): void => {
    book.flights.delete(uid)
    const want = book.wanted.get(uid)
    if (want && want.key !== flight.key) recompute(layer, false)
    else layer.publish()
  }
  /** Whether what came back is for the code and inputs still on the chart (the candles may have moved on: it is drawn, then run again). */
  const wanted = (): boolean => book.wanted.get(uid)?.runKey === flight.runKey

  const failed = (error: unknown): void => {
    if (layer.destroyed) return
    const message = error instanceof Error ? error.message : 'Indicator script failed.'
    // Where in the script it was, for the editor to mark.
    const place = error instanceof runtime.ScriptError && error.line !== undefined ? { line: error.line, column: error.column ?? 1 } : {}
    // Over budget: remembered even when the indicator's inputs have changed meanwhile, so going back to these doesn't start it again.
    const overBudget = message.startsWith('Stopped: took more than')
    if (overBudget && flight.series === book.series) book.stalled.set(uid, { runKey: flight.runKey, bars, message: `${message} Change the code to run it again.` })
    if (!mine()) return
    if (wanted()) {
      if (preview) {
        if (layer.customPreview?.id === preview.id && layer.customPreview.source === preview.source) {
          layer.emitCustomStatus({ scriptId: preview.id, state: 'error', message: overBudget ? `${message} Change the code to run it again.` : message, ...place })
        }
      } else {
        // The failure shows in the indicator's legend row; the console hears it once.
        layer.results.set(uid, { instance, definition, label, outputs: [], notice: `Error: ${message}`, failed: true })
        book.held.set(uid, { key: flight.key, runKey: flight.runKey })
        if (book.logged.get(uid) !== message) {
          book.logged.set(uid, message)
          console.warn(`[candl] indicator ${instance.id} failed: ${message}`)
        }
      }
    }
    landed()
  }

  // A script that calls request() runs twice: once to say what it asks for, once with those series lined up
  // with the chart's bars (the others are fetched in between, on this side of the worker).
  const runWithRequests = async (): Promise<{ result: IndicatorResult; problems: string[] }> => {
    const version = dataset.version
    const first = await pool.run(layer, source, instance.params, dataset, hash, context)
    if (!first.requests || first.requests.length === 0 || !layer.requestHost) return { result: first, problems: [] }
    const found = await layer.requestHost.resolve(first.requests, dataset.columns.time)
    // The bars changed while the others were fetched: it runs again on the new ones.
    if (dataset.version !== version || !mine()) throw new runtime.CancelledError()
    const second = await pool.run(layer, source, instance.params, dataset, hash, { ...context, resolved: found.series })
    return { result: second, problems: Object.values(found.problems) }
  }

  runWithRequests().then(({ result, problems }) => {
    if (layer.destroyed) return
    if (flight.series === book.series) book.stalled.delete(uid)
    if (!mine()) return
    if (wanted()) {
      const outputs = result.outputs
      layer.results.set(uid, {
        instance, definition, label, outputs, levels: result.levels, levelFills: result.levelFills, shapes: result.shapes, bars,
        ...(problems.length > 0 ? { notice: problems[0] } : {}),
        ...(result.alerts ? { alerts: result.alerts } : {}),
        ...(result.strategy ? { strategy: result.strategy } : {}),
      })
      book.held.set(uid, { key: flight.key, runKey: flight.runKey })
      if (preview) {
        const shapeCount = result.shapes ? result.shapes.markers.length + result.shapes.lines.length + result.shapes.labels.length + result.shapes.boxes.length + (result.shapes.tables?.length ?? 0) : 0
        const empty = outputs.length === 0 && result.levels.length === 0 && shapeCount === 0
        layer.emitCustomStatus(empty
          ? { scriptId: preview.id, state: 'error', message: 'No output. Call plot(), histogram(), fill(), hline() or a shape function.' }
          : {
              scriptId: preview.id,
              state: 'ready',
              message: `Live preview · ${outputs.length} ${outputs.length === 1 ? 'output' : 'outputs'}${shapeCount > 0 ? ` · ${shapeCount} shapes` : ''}`,
              outputCount: outputs.length,
            })
      }
    }
    landed()
  }, (error: unknown) => {
    if (error instanceof runtime.CancelledError) {
      // Cancelled while still wanted (its bars changed between its two runs): it starts again.
      if (!mine()) return
      book.flights.delete(uid)
      if (book.wanted.has(uid)) recompute(layer, false)
      return
    }
    // A script that doesn't parse never ran, so nothing says where its mistake is: it's parsed here to find the place.
    if (error instanceof runtime.ScriptError && error.kind === 'SyntaxError' && error.line === undefined) {
      void import('../scripting/syntax-locate').then(({ locateSyntaxError }) => locateSyntaxError(source)).then(
        (position) => failed(error.at(position)),
        () => failed(error),
      )
      return
    }
    failed(error)
  })
}

/** Whether the loaded candles carry real volume (some feeds report none). */
function hasVolume(candles: readonly Candle[]): boolean {
  if (candles.length === 0) return true // nothing loaded yet: don't claim there's no volume
  for (let i = candles.length - 1, seen = 0; i >= 0 && seen < 500; i--, seen++) {
    if (candles[i].volume > 0) return true
  }
  return false
}
