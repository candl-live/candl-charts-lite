// createScriptIndicator: a script checked by the script engine (in its workers), saved to the scripts' list and added
// to the chart. Its own chunk, fetched on the first call.
import type { ChartChrome } from './chrome'
import type { IndicatorParams } from './indicator-update'
import type { IndicatorPane } from './indicators'
import { getScripts, saveScript, SCRIPT_PREFIX } from './scripts'

export interface ScriptIndicatorOptions {
  /** Its name in the list and the legend; default: the script's `//@name`, else 'Untitled indicator'. */
  name?: string
  /** Its inputs, by the keys the script declares (input.int("length", …) is `length`). */
  params?: IndicatorParams
  /** 'main' (over the price) or 'separate' (a pane of its own); default: the script's `//@placement`, else 'separate'. */
  pane?: IndicatorPane
}

/** What createScriptIndicator rejects with when the script doesn't compile: the engine's message, and where it is. */
export class ScriptCompileError extends Error {
  constructor(message: string, readonly line?: number, readonly column?: number) {
    super(message)
    this.name = 'ScriptCompileError'
  }
}

export async function createScriptIndicator(chrome: ChartChrome, source: string, options: ScriptIndicatorOptions = {}): Promise<string> {
  if (typeof source !== 'string' || source.trim() === '') throw new TypeError('createScriptIndicator needs the script, e.g. "plot(ta.sma(close, 20))"')
  const { host } = chrome
  if (!(await host.runtime())) throw new Error('[candl-charts] the script engine failed to load')
  const runtime = host.indicators.runtime
  if (!runtime || host.disposed()) throw new Error('This chart was disposed; call init() for a new one.')
  const result = await runtime.whenDeclared(source)
  if (!result.ok) {
    // A script that doesn't parse says where it stopped; any other mistake, the engine's message alone.
    const place = await import('../indicators/scripting/syntax-locate').then(({ locateSyntaxError }) => locateSyntaxError(source)).catch(() => null)
    throw new ScriptCompileError(place ? `Line ${place.line}, column ${place.column}: ${result.error}` : result.error, place?.line, place?.column)
  }
  const header = result.declaration.header
  const name = (options.name ?? header.name ?? '').trim() || 'Untitled indicator'
  const pane: IndicatorPane = options.pane ?? (header.placement === 'overlay' ? 'main' : 'separate')
  // The same script under the same name is the one already saved.
  const script = getScripts().find((entry) => entry.source === source && entry.name === name && entry.pane === pane) ?? saveScript({ name, pane, source })
  const id = host.chart.createIndicator(SCRIPT_PREFIX + script.id, { ...(options.params ? { params: options.params } : {}) })
  if (!id) throw new Error('[candl-charts] the script could not be added')
  return id
}
