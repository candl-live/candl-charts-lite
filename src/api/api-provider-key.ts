import type { ApiProviderKey } from './ui-options'

/** The storage key every provider's API_PROVIDER_KEY is kept under: one key, in localStorage or sessionStorage. */
export const API_PROVIDER_KEY_STORAGE = 'candl-charts-data.provider.v1'

/** What is kept: each provider's key by its id, and which was saved last. */
export interface ProviderKeys {
  last: string
  keys: Record<string, Omit<ApiProviderKey, 'provider'>>
}

const texts = (value: unknown): Record<string, string> => {
  const out: Record<string, string> = {}
  if (value && typeof value === 'object') for (const [key, text] of Object.entries(value)) if (typeof text === 'string' && text.length <= 8192) out[key] = text
  return out
}

/** A well-formed copy of one provider's key (text values only, none past 8192 characters), or null. */
export function cleanApiProviderKey(value: unknown): ApiProviderKey | null {
  if (!value || typeof value !== 'object') return null
  const { provider, fields, session, user, expiresAt } = value as Record<string, unknown>
  if (typeof provider !== 'string' || provider === '' || provider.length > 64) return null
  return {
    provider, fields: texts(fields),
    ...(session && typeof session === 'object' ? { session: texts(session) } : {}),
    ...(typeof user === 'string' && user ? { user: user.slice(0, 200) } : {}),
    ...((expiresAt as number) > 0 ? { expiresAt: +(expiresAt as number) } : {}),
  }
}

/** The kept keys from what storage held: the current shape, or one key as it was kept before (`{ provider, fields }`). */
export function cleanProviderKeys(value: unknown): ProviderKeys | null {
  if (!value || typeof value !== 'object') return null
  const { keys, last } = value as { keys?: unknown; last?: unknown }
  if (!keys || typeof keys !== 'object') {
    const one = cleanApiProviderKey(value)
    if (!one) return null
    const { provider, ...rest } = one
    return { last: provider, keys: { [provider]: rest } }
  }
  const out: ProviderKeys = { last: typeof last === 'string' ? last : '', keys: {} }
  for (const [provider, entry] of Object.entries(keys)) {
    const clean = cleanApiProviderKey({ ...(entry as object), provider })
    if (clean) {
      const { provider: _id, ...rest } = clean
      out.keys[provider] = rest
    }
  }
  return out
}

/** The kept keys and where: this tab's (sessionStorage) first, then this device's; null when none, or when storage can't be read. */
export function readProviderKeys(): { keys: ProviderKeys; where: 'session' | 'local' } | null {
  for (const kind of ['sessionStorage', 'localStorage'] as const) {
    try {
      const raw = globalThis[kind]?.getItem(API_PROVIDER_KEY_STORAGE)
      const value = raw ? cleanProviderKeys(JSON.parse(raw)) : null
      if (value && Object.keys(value.keys).length > 0) return { keys: value, where: kind === 'sessionStorage' ? 'session' : 'local' }
    } catch {
      // Blocked storage, or text that isn't a key: the other storage, then none.
    }
  }
  return null
}

/** A provider's saved key, or the one saved last without an id; null when none. */
export function readApiProviderKey(provider?: string): ApiProviderKey | null {
  const kept = readProviderKeys()?.keys
  const id = provider ?? kept?.last ?? ''
  const entry = kept?.keys[id]
  return entry ? { provider: id, ...entry } : null
}
