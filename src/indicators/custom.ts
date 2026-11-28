import type { IndicatorDef } from './types'
import { declaredFor } from './scripting/declarations'
import { hashSource } from './scripting/engine'
import { workspaceStorage } from '../core/storage'

export { CUSTOM_INDICATOR_PREFIX, customIndicatorId, customScriptId, type CustomIndicatorScript, type CustomIndicatorStatus } from './custom-ids'
import { customIndicatorId, type CustomIndicatorScript } from './custom-ids'
export const CUSTOM_INDICATOR_STORAGE_KEY = 'candl.custom-indicators.v1'

export function createCustomIndicatorScript(): CustomIndicatorScript {
  return {
    id: `script-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: 'Custom Moving Average',
    placement: 'overlay',
    source: DEFAULT_CUSTOM_INDICATOR_SOURCE,
    updatedAt: Date.now(),
  }
}

/**
 * The def for a user script. Its inputs come from the declare pass, which runs
 * in the worker pool: until that lands (or if it fails) the script has no
 * editable inputs, and its `input.*` calls run with their defaults.
 */
export function customIndicatorDefinition(script: CustomIndicatorScript): IndicatorDef {
  const declaration = declaredFor(script.source)
  return {
    id: customIndicatorId(script.id),
    label: script.name,
    shortLabel: shortLabel(script.name),
    placement: script.placement,
    params: declaration?.params ?? [],
    ...(declaration?.header.range ? { range: declaration.header.range } : {}),
    ...(declaration?.header.needsVolume ? { needsVolume: true } : {}),
    compute: () => [],
  }
}

export function normalizeCustomIndicatorScript(value: unknown): CustomIndicatorScript | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length < 1 || record.id.length > 120) return null
  // At most 80 characters, counted as code points (: an emoji is one), as names are cut (cutText).
  if (typeof record.name !== 'string' || record.name.trim().length < 1 || [...record.name.trim()].length > 80) return null
  if (record.placement !== 'overlay' && record.placement !== 'pane') return null
  if (typeof record.source !== 'string' || record.source.length > 40_000) return null
  return {
    id: record.id,
    name: record.name.trim(),
    placement: record.placement,
    source: record.source,
    updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : Date.now(),
  }
}

export function loadCustomIndicatorScripts(): CustomIndicatorScript[] {
  try {
    const stored: unknown = JSON.parse(workspaceStorage.getItem(CUSTOM_INDICATOR_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.map(normalizeCustomIndicatorScript).filter((script): script is CustomIndicatorScript => script !== null)
  } catch {
    return []
  }
}

export function saveCustomIndicatorScripts(scripts: readonly CustomIndicatorScript[]): void {
  try {
    workspaceStorage.setItem(CUSTOM_INDICATOR_STORAGE_KEY, JSON.stringify(scripts))
  } catch {
    // Storage can be unavailable in embedded/private browser contexts.
  }
}

export const DEFAULT_CUSTOM_INDICATOR_SOURCE = `// Series: open, high, low, close, volume, time, hl2, hlc3, ohlc4
// Math: ta.sma, ta.ema, ta.rma, ta.wma, ta.hma, ta.stdev, ta.rsi, ta.atr,
//       ta.highest, ta.lowest, ta.change, nz, na, math.*
// Inputs: input.int(key, title, default), input.float, input.source…
// Outputs: plot, histogram, fill

const period = input.int("period", "Length", 20, { min: 1, max: 500 });
const average = ta.sma(close, period);

plot(average, {
  name: "Custom MA",
  color: "#f2b84b",
  lineWidth: 2
});`

function shortLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length > 1) return words.slice(0, 4).map((word) => word[0]?.toUpperCase() ?? '').join('')
  return name.trim().slice(0, 8).toUpperCase() || 'SCRIPT'
}

/** A saved script's indicator (the chart's `script:` ids) with what the script engine found in it: its inputs, its scale. */
export function scriptDefinition(script: { source: string }, base: IndicatorDef): IndicatorDef {
  const hash = hashSource(script.source)
  const declaration = declaredFor(script.source, hash)
  return {
    ...base,
    script: { source: script.source, hash },
    ...(declaration ? { params: declaration.params } : {}),
    ...(declaration?.header.range ? { range: declaration.header.range } : {}),
    ...(declaration?.header.needsVolume ? { needsVolume: true } : {}),
  }
}
