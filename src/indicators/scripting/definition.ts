import type { IndicatorDef } from '../types'
import { candlesToColumns, compileScript, declareScript, hashSource, runScript } from './engine'
import { validateResult } from './validate'

/**
 * Builds an IndicatorDef from a trusted script (a shipped original) by running
 * its declare pass on the main thread. The def's params, label and placement
 * come from the script, so defaultParams(), indicatorLabel(), the settings
 * panel and templates work unchanged. `compute` runs the script in-process;
 * the layer prefers the worker pool and uses this only where workers don't exist.
 */
export function scriptIndicatorDefinition(id: string, source: string): IndicatorDef {
  const compiled = compileScript(source)
  const { header, params } = declareScript(source, compiled)
  return {
    id,
    label: header.name ?? id,
    shortLabel: header.short ?? id.toUpperCase(),
    placement: header.placement ?? 'overlay',
    params,
    ...(header.range ? { range: header.range } : {}),
    ...(header.category ? { category: header.category } : {}),
    ...(header.needsVolume ? { needsVolume: true } : {}),
    script: { source, hash: hashSource(source) },
    compute: (candles, values) => run(candles, values).outputs,
    run,
  }
  function run(candles: Parameters<IndicatorDef['compute']>[0], values: Record<string, number>) {
    return validateResult(runScript(compiled, values, candlesToColumns(candles)), candles.length)
  }
}
