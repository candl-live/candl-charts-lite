import { isIntervalVisibility, isIntervalVisible, type IntervalVisibility } from '../chart/interval-visibility'
import { isResolutionVisible, type ResolutionVisibility } from '../chart/resolution-visibility'
import { displayFrom, type IndicatorDisplay } from './style'
import type { IndicatorAlertCondition, IndicatorDef, IndicatorLevel, IndicatorLevelFill, IndicatorOutput, IndicatorParam, IndicatorPlacement, IndicatorShapes, IndicatorStrategy, PlotStyleOverride } from './types'

export interface IndicatorInstance {
  /** Unique per applied instance — the same indicator can be added many times. */
  uid: string
  /** Indicator definition id. */
  id: string
  params: Record<string, number>
  /** Kept in the legend but not plotted. */
  hidden?: boolean
  /** Palette override so repeat instances of a line indicator stay tellable apart. */
  color?: string
  /** Moved off its own placement: a pane indicator over the price chart, or
   *  an overlay in a pane of its own. Absent: where its definition puts it. */
  placement?: IndicatorPlacement
  /** For one drawn in a pane: above or below the price chart (absent: below). */
  paneSide?: PaneSide
  /** Which chart intervals it shows on (absent: all). */
  intervalVisibility?: IntervalVisibility
  /** The interval `intervalVisibility` is relative to: the chart's when it was chosen. */
  visibilityIntervalMs?: number
  /** Which intervals it shows on, kind by kind (the settings' Visibility tab).
   *  Takes over from `intervalVisibility` while set. */
  resolutionVisibility?: ResolutionVisibility
  /** How each plot, level and level fill is drawn (the Style tab), keyed as style.ts keys them. */
  styles?: Record<string, PlotStyleOverride>
  /** Decimals its values show (0–8); absent: as many as the market's prices. */
  precision?: number
  /** False: no value tags on the price scale. */
  scaleLabels?: boolean
  /** False: the legend leaves out its values. */
  legendValues?: boolean
  /** False: the legend leaves out its inputs. */
  legendInputs?: boolean
}

export type PaneSide = 'above' | 'below'

/** Which side of the price chart an instance's pane is on. */
export function paneSideOf(instance: IndicatorInstance): PaneSide {
  return instance.paneSide ?? 'below'
}

/** Where an instance draws: its own placement, or its definition's. */
export function effectivePlacement(instance: IndicatorInstance, definition: Pick<IndicatorDef, 'placement'> | undefined): IndicatorPlacement {
  return instance.placement ?? definition?.placement ?? 'overlay'
}

/** Whether an instance shows on a chart at `intervalMs`: under its Visibility
 *  tab's ranges when it has them, else under its interval rule. */
export function isOnInterval(instance: IndicatorInstance, intervalMs: number): boolean {
  if (instance.resolutionVisibility) return isResolutionVisible(instance.resolutionVisibility, intervalMs)
  return isIntervalVisible(instance.intervalVisibility, instance.visibilityIntervalMs, intervalMs)
}

export type InstanceExtras = Pick<IndicatorInstance, 'placement' | 'paneSide' | 'intervalVisibility' | 'visibilityIntervalMs'> & IndicatorDisplay

/** The optional per-instance fields (placement, interval visibility, style)
 *  read back from storage or a template, kept only when valid. */
export function instanceExtras(source: Record<string, unknown>): InstanceExtras {
  const extras: InstanceExtras = { ...displayFrom(source) }
  if (source.placement === 'overlay' || source.placement === 'pane') extras.placement = source.placement
  if (source.paneSide === 'above') extras.paneSide = 'above'
  if (isIntervalVisibility(source.intervalVisibility) && source.intervalVisibility !== 'all'
    && typeof source.visibilityIntervalMs === 'number' && Number.isFinite(source.visibilityIntervalMs)) {
    extras.intervalVisibility = source.intervalVisibility
    extras.visibilityIntervalMs = source.visibilityIntervalMs
  }
  return extras
}

export interface ComputedIndicator {
  instance: IndicatorInstance
  definition: IndicatorDef
  label: string
  outputs: IndicatorOutput[]
  levels?: IndicatorLevel[]
  levelFills?: IndicatorLevelFill[]
  shapes?: IndicatorShapes
  /** Shown in the legend instead of values, e.g. "No volume data". */
  notice?: string
  /** The notice is a script's failure: the legend marks the row as failed. */
  failed?: boolean
  /** How many candles it was computed from: a result for more bars than are
   *  loaded now (just after a replay cut) is drawn only up to the last bar. */
  bars?: number
  /** The conditions the script raises (alertcondition): New alert offers them. */
  alerts?: IndicatorAlertCondition[]
  /** The backtest, when the script places orders: its report. */
  strategy?: IndicatorStrategy
}

export function defaultParams(definition: IndicatorDef): Record<string, number> {
  return Object.fromEntries(definition.params.map((param) => [param.key, param.default]))
}

/** What an input's typed text applies as: whole numbers for whole-number
 *  inputs, kept within its range; null while it isn't a number yet (empty,
 *  "-", "1e"). The settings field then shows this applied value. */
export function parseParamValue(param: IndicatorParam, raw: string): number | null {
  if (raw.trim() === '') return null
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return null
  return clampParamValue(param, parsed)
}

/** A value kept to its input's rules (range, whole numbers). */
export function clampParamValue(param: IndicatorParam, value: number): number {
  let next = Number.isFinite(value) ? value : param.default
  if (param.step === 1) next = Math.round(next)
  if (param.min !== undefined) next = Math.max(param.min, next)
  if (param.max !== undefined) next = Math.min(param.max, next)
  return next
}

/** Every known input of `params` kept to its rules: what a template or a
 *  synced copy holds is applied (and shown) as the scripts will run it. */
export function clampParams(definition: IndicatorDef, params: Record<string, number>): Record<string, number> {
  const next = { ...params }
  for (const param of definition.params) {
    if (param.key in next && !param.options) next[param.key] = clampParamValue(param, next[param.key])
  }
  return next
}

export function indicatorLabel(definition: IndicatorDef, params: Record<string, number>): string {
  // The price source stays out of it: "SMA 20", not "SMA 20 Close".
  const values = definition.params.filter((param) => !param.source && param.legend !== false).map((param) => {
    const value = params[param.key] ?? param.default
    return param.options?.find((option) => option.value === value)?.label ?? value
  })
  return values.length > 0 ? `${definition.shortLabel} ${values.join(' ')}` : definition.shortLabel
}
