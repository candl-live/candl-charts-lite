import { isColor } from '../core/color'
import type { IndicatorInstance } from '../indicators/runtime'
import { plotKeys, type StyledParts } from '../indicators/style'
import { resolveIndicator, type IndicatorPane, type ResolvedIndicator } from './indicators'

export interface CreateIndicatorOptions {
  /** Its inputs, e.g. { length: 50 }; any left out keep their defaults. An on/off input takes true or false. */
  params?: IndicatorParams
  /** Draw over the price ('main') or in a pane of its own ('separate'); default: where the indicator belongs. */
  pane?: IndicatorPane
}

/** An indicator on a chart, as getIndicators lists it. */
export interface ChartIndicator {
  /** What removeIndicator takes. */
  id: string
  name: string
  params: Record<string, number>
  pane: IndicatorPane
  visible: boolean
  /** Line colours by line name, where they were changed with updateIndicator. */
  colors?: Record<string, string>
}

/** An indicator's inputs as given: numbers, or true/false for an on/off input. */
export type IndicatorParams = Record<string, number | boolean>

/** Line colours: in the order of the lines, or by line name, e.g. { K: '#2962ff' }. */
export type IndicatorColors = readonly string[] | Readonly<Record<string, string>>

/** What updateIndicator can change; what is left out stays as it is. */
export interface UpdateIndicatorOptions {
  params?: IndicatorParams
  colors?: IndicatorColors
  pane?: IndicatorPane
}

/** `current` with the inputs given, each checked against the indicator's own: an unknown one is named in a warning. */
export function mergedParams(current: Readonly<Record<string, number>>, given: IndicatorParams | undefined, definition: ResolvedIndicator, name: string): Record<string, number> {
  const next = { ...current }
  if (typeof given !== 'object' || given === null) return next
  for (const [key, value] of Object.entries(given)) {
    // A script's inputs are known once the script engine has looked at it: until then any is taken.
    if (!definition.params.some((param) => param.key === key) && !(definition.id.startsWith('script:') && definition.params.length === 0)) {
      const known = definition.params.map((param) => param.key).join(', ') || 'none'
      console.warn(`[candl-charts] ${name} has no input "${key}"; its inputs are: ${known}`)
    } else if (typeof value === 'boolean') next[key] = value ? 1 : 0
    else if (Number.isFinite(value)) next[key] = value
  }
  return next
}

/**
 * The copy with its lines recoloured. Colours by line name need nothing else;
 * colours in line order need the lines the indicator drew (`parts`), and give
 * null until it has drawn once.
 */
export function recoloured(instance: IndicatorInstance, colors: IndicatorColors, parts: StyledParts | null): IndicatorInstance | null {
  const styles = { ...(instance.styles ?? {}) }
  const paint = (key: string, color: unknown): void => {
    if (isColor(color)) styles[key] = { ...styles[key], color }
    else console.warn(`[candl-charts] updateIndicator: "${String(color)}" is not a colour`)
  }
  if (Array.isArray(colors)) {
    if (!parts) return null
    plotKeys(parts.outputs).forEach((key, index) => {
      if (index < colors.length) paint(key, colors[index])
    })
  } else {
    for (const [line, color] of Object.entries(colors as Record<string, string>)) paint(plotKeys([{ name: line }])[0], color)
  }
  return { ...instance, styles }
}

/** The colours set on an indicator's lines, by line name (a second line of the same name can't be named, so isn't listed). */
export function lineColors(styles: Readonly<Record<string, { color?: unknown }>> | undefined): Record<string, string> | undefined {
  if (!styles) return undefined
  const colors: Record<string, string> = {}
  for (const [key, style] of Object.entries(styles)) {
    if (key.startsWith('plot:') && !key.includes('#') && typeof style?.color === 'string') colors[key.slice(5)] = style.color
  }
  return Object.keys(colors).length > 0 ? colors : undefined
}

/** The indicators on a chart, as getIndicators lists them: `names` holds the name each was added by. */
export function listedIndicators(instances: readonly IndicatorInstance[], names: ReadonlyMap<string, string>): ChartIndicator[] {
  return instances.map((instance) => {
    const definition = resolveIndicator(names.get(instance.uid) ?? '')
    const placement = instance.placement ?? definition?.placement ?? 'overlay'
    const colors = lineColors(instance.styles as Record<string, { color?: unknown }> | undefined)
    return {
      id: instance.uid, name: names.get(instance.uid) ?? instance.id, params: { ...instance.params },
      pane: placement === 'overlay' ? 'main' : 'separate', visible: instance.hidden !== true, ...(colors ? { colors } : {}),
    }
  })
}
