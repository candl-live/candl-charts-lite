/**
 * An indicator's own defaults (its settings' Defaults menu): "Save as
 * default" keeps a copy's inputs and look, and every new copy of that
 * indicator starts with them; "Reset settings" goes back to them, or to the
 * script's own when none are saved. Kept by indicator id.
 */
import { workspaceStorage } from '../core/storage'
import { displayFrom, type IndicatorDisplay } from './style'

export const INDICATOR_DEFAULTS_KEY = 'candl.indicator-defaults.v1'

export interface IndicatorDefaults extends IndicatorDisplay {
  params: Record<string, number>
}

function loadAll(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(workspaceStorage.getItem(INDICATOR_DEFAULTS_KEY) ?? '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/** The defaults saved for indicator `id`, kept only where valid; null when none are. */
export function loadIndicatorDefaults(id: string): IndicatorDefaults | null {
  const entry = loadAll()[id]
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  const raw = entry as Record<string, unknown>
  const params: Record<string, number> = {}
  if (raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params)) {
    for (const [key, value] of Object.entries(raw.params as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) params[key] = value
    }
  }
  return { params, ...displayFrom(raw) }
}

/** Saves what new copies of indicator `id` start with. */
export function saveIndicatorDefaults(id: string, defaults: IndicatorDefaults): void {
  const all = loadAll()
  all[id] = { params: { ...defaults.params }, ...displayFrom(defaults as unknown as Record<string, unknown>) }
  try {
    workspaceStorage.setItem(INDICATOR_DEFAULTS_KEY, JSON.stringify(all))
  } catch { /* storage unavailable */ }
}
