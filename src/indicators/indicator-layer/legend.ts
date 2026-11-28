import { customScriptId } from '../custom-ids'
import { effectivePlacement, indicatorLabel, isOnInterval, paneSideOf, type ComputedIndicator } from '../runtime'
import { isColorsOnly, type IndicatorDef } from '../types'
import { PREVIEW_UID } from './constants'
import { candleColour } from './instance-style'
import { valid } from './render'
import type { IndicatorLayerEntry, IndicatorLegendRow, IndicatorReadings } from './types'
import type { IndicatorLayer } from './index'

export function layerEntries(layer: IndicatorLayer): IndicatorLayerEntry[] {
  return layer.instances.map((instance) => {
    const result = layer.results.get(instance.uid)
    const scriptId = customScriptId(instance.id)
    const script = scriptId ? layer.customScripts.get(scriptId) : undefined
    const definition = result?.definition ?? (script ? layer.runtime?.customIndicatorDefinition(script) : layer.definitionOf(instance.id))
    const label = result?.label ?? (definition ? (script ? script.name : indicatorLabel(definition, instance.params)) : instance.id)
    const firstPlot = result?.outputs.find((output) => output.style !== 'fill' && !isColorsOnly(output.style))
    return {
      uid: instance.uid,
      label,
      placement: effectivePlacement(instance, definition),
      side: paneSideOf(instance),
      movable: true,
      color: (instance.styles ? firstPlot?.color : undefined) ?? instance.color ?? firstPlot?.color ?? '#9aa0aa',
      hidden: instance.hidden === true,
      offInterval: !isOnInterval(instance, layer.currentIntervalMs),
      intervalVisibility: instance.intervalVisibility ?? 'all',
      selected: instance.uid === layer.selectedUid,
    }
  })
}

export function readingsAt(layer: IndicatorLayer, index: number): IndicatorReadings[] {
  if (!layer.enabled) return []
  return layer.computed.filter((indicator) => indicator.instance.uid !== PREVIEW_UID).map((indicator) => ({
    uid: indicator.instance.uid,
    label: indicator.label,
    hidden: !layer.isShown(indicator.instance),
    notice: indicator.notice,
    values: indicator.outputs
      .filter((output) => output.style !== 'fill' && !isColorsOnly(output.style))
      .map((output) => {
        const value = index < 0 ? null : output.values[Math.min(index, output.values.length - 1)]
        // A plot named after its indicator ("rsi") reads as the indicator's short name ("RSI").
        const own = [indicator.definition.id, indicator.definition.shortLabel].some((name) => name?.toLowerCase() === output.name.toLowerCase())
        return { name: own && indicator.definition.shortLabel ? indicator.definition.shortLabel : output.name, color: output.color, value: valid(value) ? layer.reading(indicator, value) : '—' }
      }),
  }))
}

export function legendRows(layer: IndicatorLayer): IndicatorLegendRow[] {
  if (!layer.enabled) return []
  const status = layer.chartSettings
  const last = layer.candles.length - 1
  const index = layer.hoverIndex === null ? last : Math.min(last, layer.hoverIndex)
  // A pane filling the chart is all there is to show; the rest stay listed, out of view.
  const target = layer.maximizedTarget(layer.visiblePanes())
  // With the panes folded away, a pane indicator's row leaves the legend
  // too (it used to join the overlays' list, its line nowhere to be seen).
  const shown = (indicator: ComputedIndicator): boolean => target === null
    || (target === 'main' ? layer.placementOf(indicator) === 'overlay' : indicator.instance.uid === target)
  return layer.computed.filter((indicator) => indicator.instance.uid !== PREVIEW_UID).map((indicator) => {
    // Fills shade between plots; their numbers aren't readings, so the legend skips them.
    const plots = indicator.outputs.filter((output) => output.style !== 'fill' && !isColorsOnly(output.style))
    const plotColour = candleColour(plots[0]?.color, indicator, layer.lastFrame?.colors)
    return {
      id: indicator.instance.uid,
      // A copy whose plots were restyled shows its first plot's colour.
      color: (indicator.instance.styles ? plotColour : undefined) ?? indicator.instance.color ?? plotColour ?? indicator.outputs[0]?.color ?? '#9aa0aa',
      // Chart settings > Status line: titles (and their inputs) and values, or not.
      label: !status.legendIndicatorTitles ? '' : status.legendIndicatorInputs ? indicator.label : indicator.definition.shortLabel || indicator.label,
      // One resting off the chart keeps its last run, which may be from older candles: its values are left out.
      values: indicator.notice ?? (index < 0 || indicator.instance.legendValues === false || !status.legendIndicatorValues || (!layer.isShown(indicator.instance) && layer.runs.isBehind(indicator.instance.uid)) ? '' : plots.map((output) => {
        const value = output.values[Math.min(index, output.values.length - 1)]
        return valid(value) ? layer.reading(indicator, value) : '—'
      }).join('  ')),
      hidden: indicator.instance.hidden === true,
      // A script that failed: the row carries an error mark and says why.
      failed: indicator.failed === true,
      paneTop: layer.paneTops.get(indicator.instance.uid),
      // Off this interval: out of the legend too (the Layers panel still lists it).
      offscreen: !shown(indicator) || !isOnInterval(indicator.instance, layer.currentIntervalMs),
      ...(indicator.strategy ? { strategy: true } : {}),
      source: indicatorSource(indicator.definition) !== null,
    }
  })
}

/** An indicator's code, as the legend's { } shows it: its script's, or the function a custom indicator was made from;
 *  null when there is none to show. */
export function indicatorSource(definition: IndicatorDef | undefined): string | null {
  return definition?.script?.source ?? definition?.source ?? null
}
