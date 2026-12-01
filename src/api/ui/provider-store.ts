// The API_PROVIDER_KEY store: every provider's key by its id, under one storage key, in
// localStorage (this device) or sessionStorage (this session only), never both: saving in one
// removes the copy in the other. Reading takes this session's first. Every storage access is in
// try/catch (a private window, blocked site data or a sandboxed frame can throw on the property
// itself). The values are never logged and never sent anywhere: this file does no I/O beyond Web Storage.
import { API_PROVIDER_KEY_STORAGE, cleanApiProviderKey, readApiProviderKey, readProviderKeys, type ProviderKeys } from '../api-provider-key'
import type { ApiProviderKey } from '../ui-options'

export type ApiProviderKeyStorage = 'local' | 'session'

function area(kind: ApiProviderKeyStorage): Storage | null {
  try {
    return (kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage) ?? null
  } catch {
    return null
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

function write(kind: ApiProviderKeyStorage, keys: ProviderKeys): boolean {
  try {
    const target = area(kind)
    if (!target) return false
    target.setItem(API_PROVIDER_KEY_STORAGE, JSON.stringify(keys))
  } catch {
    return false
  }
  remove(kind === 'local' ? 'session' : 'local')
  return true
}

/** A provider's saved key, or the one saved last; null when none. */
export const getApiProviderKey = (provider?: string): ApiProviderKey | null => readApiProviderKey(provider)

/** Where the saved keys are: 'session', 'local', or null when nothing is saved. */
export function whereApiProviderKey(): ApiProviderKeyStorage | null {
  return readProviderKeys()?.where ?? null
}

/**
 * Saves one provider's key next to the others, in one storage (default this device; the keys
 * already saved move with it), and removes any copy in the other. False when the browser refused
 * the write: nothing changed then.
 */
export function saveApiProviderKey(value: ApiProviderKey, storage: ApiProviderKeyStorage = 'local'): boolean {
  const kind: ApiProviderKeyStorage = storage === 'session' ? 'session' : 'local'
  const tidy = cleanApiProviderKey(value)
  if (!tidy) throw new TypeError('[candl-charts] an API_PROVIDER_KEY needs { provider, fields } with text values')
  const kept = readProviderKeys()?.keys ?? { last: '', keys: {} }
  const { provider, ...rest } = tidy
  return write(kind, { last: provider, keys: { ...kept.keys, [provider]: rest } })
}

/** Removes one provider's key, or (without an id) every key. False when a storage refused. */
export function clearApiProviderKey(provider?: string): boolean {
  const found = readProviderKeys()
  if (provider !== undefined && found) {
    const { [provider]: _gone, ...keys } = found.keys.keys
    if (Object.keys(keys).length > 0) return write(found.where, { last: found.keys.last === provider ? Object.keys(keys)[0]! : found.keys.last, keys })
  }
  const local = remove('local')
  const session = remove('session')
  return local && session
}
