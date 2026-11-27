// The API_PROVIDER_KEY store, as the data packages keep it: one saved provider and its fields under
// one storage key, in localStorage (this device) or sessionStorage (this session only), never both:
// saving in one removes the copy in the other. Reading takes this session's first. Every storage
// access is in try/catch (a private window, blocked site data or a sandboxed frame can throw on the
// property itself). The values are never logged and never sent anywhere: this file does no I/O
// beyond Web Storage.
import { API_PROVIDER_KEY_STORAGE, cleanApiProviderKey, readApiProviderKey } from '../api-provider-key'
import type { ApiProviderKey } from '../ui-options'

export type ApiProviderKeyStorage = 'local' | 'session'

function area(kind: ApiProviderKeyStorage): Storage | null {
  try {
    return (kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage) ?? null
  } catch {
    return null
  }
}

function has(kind: ApiProviderKeyStorage): boolean {
  try {
    const raw = area(kind)?.getItem(API_PROVIDER_KEY_STORAGE)
    return !!raw && cleanApiProviderKey(JSON.parse(raw)) !== null
  } catch {
    return false
  }
}

function remove(kind: ApiProviderKeyStorage): boolean {
  try {
    const storage = area(kind)
    if (!storage) return false
    storage.removeItem(API_PROVIDER_KEY_STORAGE)
    return true
  } catch {
    return false
  }
}

/** The saved key: this session's, else this device's; null when none. */
export const getApiProviderKey = (): ApiProviderKey | null => readApiProviderKey()

/** Where the saved key is: 'session', 'local', or null when nothing is saved. */
export function whereApiProviderKey(): ApiProviderKeyStorage | null {
  return has('session') ? 'session' : has('local') ? 'local' : null
}

/** Saves the key in one storage (default this device) and removes any copy in the other. False when the browser refused the write: nothing changed then. */
export function saveApiProviderKey(value: ApiProviderKey, storage: ApiProviderKeyStorage = 'local'): boolean {
  const kind: ApiProviderKeyStorage = storage === 'session' ? 'session' : 'local'
  const tidy = cleanApiProviderKey(value)
  if (!tidy) throw new TypeError('[candl-charts] an API_PROVIDER_KEY needs { provider, fields } with text values')
  try {
    const target = area(kind)
    if (!target) return false
    target.setItem(API_PROVIDER_KEY_STORAGE, JSON.stringify(tidy))
  } catch {
    return false
  }
  remove(kind === 'local' ? 'session' : 'local')
  return true
}

/** Removes the saved key from both storages. False when a storage refused. */
export function clearApiProviderKey(): boolean {
  const local = remove('local')
  const session = remove('session')
  return local && session
}
