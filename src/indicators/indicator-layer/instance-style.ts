import { contrastRatio, ensureContrast } from '../../chart/contrast'
import type { ComputedIndicator, IndicatorInstance } from '../runtime'
import { isColorsOnly, type IndicatorOutput } from '../types'
import { applyStyles } from '../style'

/** The built-in Volume's default teal and red: drawn in the chart's own
 *  candle colours instead, so volume bars match the candles above them. A
 *  colour changed in the script's source is kept. */
export const VOLUME_DEFAULTS: Record<string, 'up' | 'down'> = { '#26a69a': 'up', '#ef5350': 'down' }

export function candleColour(color: string | undefined, indicator: ComputedIndicator, colors: { up: string; down: string } | undefined): string | undefined {
  if (!color || !colors || indicator.definition.id !== 'volume') return color
  const side = VOLUME_DEFAULTS[color.toLowerCase()]
  return side ? colors[side] : color
}

/**
 * On a light chart, pale default lines (RSI's yellow MA, white levels) are
 * deepened until they stand out (3:1, the contrast lines need); on a dark
 * chart they're drawn as they are.
 */
export function onBackground(indicator: ComputedIndicator, background: string): ComputedIndicator {
  if (contrastRatio(background, '#000000') < contrastRatio(background, '#ffffff')) return indicator
  let changed = false
  const outputs = indicator.outputs.map((output) => {
    if (!output.color || output.style === 'fill' || isColorsOnly(output.style)) return output
    const color = ensureContrast(output.color, background, 3)
    if (color === output.color) return output
    changed = true
    return { ...output, color }
  })
  return changed ? { ...indicator, outputs } : indicator
}

export function inCandleColours(indicator: ComputedIndicator, colors: { up: string; down: string }): ComputedIndicator {
  if (indicator.definition.id !== 'volume') return indicator
  return { ...indicator, outputs: indicator.outputs.map((output) => ({ ...output, color: candleColour(output.color, indicator, colors) ?? output.color })) }
}

/** Palette override for repeat instances: only when the indicator is a single
 *  line; multi-output indicators keep their structural colors. */
/** What makes the scripts run again: an indicator added, removed or swapped, or its inputs changed. */
export function computeKey(instances: readonly IndicatorInstance[]): string {
  return instances.map((instance) => `${instance.uid}|${instance.id}|${JSON.stringify(instance.params)}`).join('\n')
}

/** A run as `instance` has it drawn: its copy's colour, then its Style tab, and
 *  its legend label with or without its inputs. */
export function styled(result: ComputedIndicator, instance: IndicatorInstance): ComputedIndicator {
  const parts = applyStyles({ outputs: applyInstanceColor(result.outputs, instance), levels: result.levels ?? [], levelFills: result.levelFills ?? [] }, instance.styles)
  const label = instance.legendInputs === false ? (result.definition.shortLabel || result.label) : result.label
  return { ...result, instance, label, ...parts }
}

/** A copy's palette colour on its one line (a second SMA in the next colour).
 *  New outputs: the run as the script drew it is kept for the Style tab. */
export function applyInstanceColor(outputs: IndicatorOutput[], instance: IndicatorInstance): IndicatorOutput[] {
  const color = instance.color
  if (!color) return outputs
  const lines = outputs.filter((output) => (output.style ?? 'line') === 'line')
  if (lines.length !== 1) return outputs
  return outputs.map((output) => (output === lines[0] ? { ...output, color } : output))
}
