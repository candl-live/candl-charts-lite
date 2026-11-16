import type { Candle } from '../../core/types'
import type { ComputedIndicator, IndicatorInstance } from '../runtime'
import { customScriptId } from '../custom-ids'
import type { IndicatorStrategy } from '../types'
import { RECOMPUTE_THROTTLE_MS, PREVIEW_UID } from './constants'
import { computeKey, styled } from './instance-style'
import type { ChartAlertCondition } from './types'
import type { IndicatorLayer } from './index'

export function setCandles(layer: IndicatorLayer, candles: readonly Candle[]): void {
  const previous = layer.candles
  layer.candles = candles
  if (layer.instances.length === 0 && !layer.customPreview) {
    layer.candlesDirty = 'full'
    layer.runs.newSeries()
    return
  }
  // Only a live tick (the newest bar changes, or one is added) waits for
  // the throttle. A replay cut, a new market or history paged in makes the
  // results on screen wrong now: recompute at once. Results for another
  // market go first, so they're never drawn over these candles.
  const sameStart = previous.length > 0 && candles.length > 0 && previous[0].time === candles[0].time
  const tick = sameStart && (candles.length === previous.length || candles.length === previous.length + 1)
  // The candle layer changes its own array in place only for a live bar; anything else (a snapshot again, history
  // paged in, far history let go, a replay step) hands over a new one, and the dataset is built again from it.
  if (!tick || candles !== previous) layer.candlesDirty = 'full'
  else if (layer.candlesDirty === 'none') layer.candlesDirty = 'tail'
  if (!tick) {
    // What is running or waiting was asked for on the candles before: it is not drawn over these.
    layer.pool?.cancel(layer)
    layer.runs.newSeries()
    const sameEnd = previous.length > 0 && candles.length > 0 && previous[previous.length - 1].time === candles[candles.length - 1].time
    if (!sameStart && !sameEnd) {
      layer.results.clear()
      layer.runs.clearResults()
      layer.publish()
    }
    if (layer.timer !== null) {
      clearTimeout(layer.timer)
      layer.timer = null
    }
    layer.recompute()
    return
  }
  const elapsed = performance.now() - layer.lastCompute
  if (elapsed >= RECOMPUTE_THROTTLE_MS) {
    layer.recompute()
    return
  }
  if (layer.timer !== null) return
  layer.timer = setTimeout(() => {
    layer.timer = null
    layer.recompute()
  }, RECOMPUTE_THROTTLE_MS - elapsed)
}

export function setInstances(layer: IndicatorLayer, instances: readonly IndicatorInstance[]): void {
  const before = computeKey(layer.instances)
  layer.instances = instances.map((instance) => ({
    ...instance,
    uid: instance.uid || instance.id,
    params: { ...instance.params },
    hidden: instance.hidden === true,
  }))
  if (layer.selectedUid !== null && !layer.instances.some((instance) => instance.uid === layer.selectedUid)) layer.select(null)
  // Only the look changed (a colour, a style, what shows where): drawn again from the last run, at once. The
  // pass runs no script whose result is still good; one shown again after resting hidden runs on today's candles.
  if (layer.results.size > 0 && computeKey(layer.instances) === before) {
    layer.recompute(false)
    return
  }
  if (layer.timer !== null) {
    clearTimeout(layer.timer)
    layer.timer = null
  }
  layer.recompute()
}

export function publish(layer: IndicatorLayer): void {
  const ordered: ComputedIndicator[] = []
  for (const instance of layer.instances) {
    const result = layer.results.get(instance.uid)
    // A result computed for an older version of this uid (e.g. re-added with
    // another id) must not be drawn under the new definition.
    if (result && result.instance.id === instance.id) ordered.push(styled(result, instance))
  }
  const preview = layer.results.get(PREVIEW_UID)
  if (preview) ordered.push(preview)
  layer.computed = ordered
  // Candle colors from barcolor outputs; a later indicator wins on the same bar.
  const barColors = ordered
    .filter((indicator) => layer.isShown(indicator.instance))
    .flatMap((indicator) => indicator.outputs.filter((output) => output.style === 'barcolor' && output.colors))
  layer.barColorSeries = barColors.length === 0 ? null : barColors.map((output) => output.colors as (string | null)[])
  layer.paneCountChanged?.(layer.enabled ? layer.paneCount() : 0)
  layer.repaint?.()
}

export function alertConditions(layer: IndicatorLayer): ChartAlertCondition[] {
  const conditions: ChartAlertCondition[] = []
  for (const instance of layer.instances) {
    const result = layer.results.get(instance.uid)
    if (!result || result.instance.id !== instance.id) continue
    // Only a script the user wrote raises conditions, and the alert keeps the script as it is now.
    const scriptId = customScriptId(instance.id)
    const source = scriptId ? layer.customScripts.get(scriptId)?.source : undefined
    if (!source) continue
    const script = { name: result.label, source, params: { ...instance.params } }
    for (const condition of result.alerts ?? []) conditions.push({ ...condition, uid: instance.uid, indicator: result.label, script })
    // A strategy's order fills are one more.
    if (result.strategy) {
      const symbol = layer.requestHost?.chart()?.symbol ?? ''
      if (layer.runtime) conditions.push({ ...layer.runtime.orderFillsCondition(result.strategy.fills, layer.candles.length, result.label, symbol), uid: instance.uid, indicator: result.label, script })
    }
  }
  return conditions
}

export function strategyReports(layer: IndicatorLayer): Array<{ uid: string; label: string; strategy: IndicatorStrategy }> {
  const reports: Array<{ uid: string; label: string; strategy: IndicatorStrategy }> = []
  for (const instance of layer.instances) {
    const result = layer.results.get(instance.uid)
    if (result?.strategy && result.instance.id === instance.id) reports.push({ uid: instance.uid, label: result.label, strategy: result.strategy })
  }
  return reports
}
