import type { ApiProviderKey } from './ui-options'

/** The storage key the data packages save the API_PROVIDER_KEY under too: one key, in localStorage or sessionStorage. */
export const API_PROVIDER_KEY_STORAGE = 'candl-charts-data.provider.v1'

/** A well-formed copy of a saved key (text values only, none past 8192 characters), or null. */
export function cleanApiProviderKey(value: unknown): ApiProviderKey | null {
  if (!value || typeof value !== 'object') return null
  const { provider, fields } = value as { provider?: unknown; fields?: unknown }
  if (typeof provider !== 'string' || provider === '' || provider.length > 64) return null
  const out: Record<string, string> = {}
  if (fields && typeof fields === 'object') {
    for (const [key, field] of Object.entries(fields)) if (typeof field === 'string' && field.length <= 8192) out[key] = field
  }
  return { provider, fields: out }
}

/** The saved key: this tab's (sessionStorage) first, then this device's; null when none, or when storage can't be read. */
export function readApiProviderKey(): ApiProviderKey | null {
  for (const kind of ['sessionStorage', 'localStorage'] as const) {
    try {
      const raw = globalThis[kind]?.getItem(API_PROVIDER_KEY_STORAGE)
      const value = raw ? cleanApiProviderKey(JSON.parse(raw)) : null
      if (value) return value
    } catch {
      // Blocked storage, or text that isn't a key: the other storage, then none.
    }
  }
  return null
}
