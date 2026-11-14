import { workspaceStorage } from '../core/storage'
/**
 * A user's edits of built-in indicators. An override replaces the shipped
 * original for every instance of that indicator for this user; deleting it
 * ("Revert to original") brings the original back byte for byte, because the
 * original itself is never touched.
 */
export const INDICATOR_OVERRIDES_KEY = 'candl.indicator-overrides.v1'
const MAX_SOURCE_LENGTH = 40_000

export interface ScriptOverride {
  /** The built-in it replaces, e.g. 'rsi'. */
  builtinId: string
  /** The original's version it was edited from. */
  baseVersion: number
  source: string
  updatedAt: number
}

export function normalizeScriptOverride(value: unknown): ScriptOverride | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.builtinId !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(record.builtinId)) return null
  if (typeof record.source !== 'string' || record.source.length > MAX_SOURCE_LENGTH) return null
  const baseVersion = typeof record.baseVersion === 'number' && Number.isInteger(record.baseVersion) && record.baseVersion > 0 ? record.baseVersion : 1
  return {
    builtinId: record.builtinId,
    baseVersion,
    source: record.source,
    updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : Date.now(),
  }
}

export function loadScriptOverrides(): ScriptOverride[] {
  try {
    const stored: unknown = JSON.parse(workspaceStorage.getItem(INDICATOR_OVERRIDES_KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.map(normalizeScriptOverride).filter((entry): entry is ScriptOverride => entry !== null)
  } catch {
    return []
  }
}

export function saveScriptOverrides(overrides: readonly ScriptOverride[]): void {
  try {
    if (overrides.length === 0) workspaceStorage.removeItem(INDICATOR_OVERRIDES_KEY)
    else workspaceStorage.setItem(INDICATOR_OVERRIDES_KEY, JSON.stringify(overrides))
  } catch {
    // Storage can be unavailable in embedded/private browser contexts.
  }
}
