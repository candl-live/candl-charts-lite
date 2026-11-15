/**
 * Where an instrument's drawings are stored: one key per `broker:symbol`
 * scope, lower-cased and URI-encoded. Its own module so the sync layer can map
 * keys to markets and back without loading the drawing layer.
 */
export const DRAWINGS_STORAGE_PREFIX = 'candl-charts-drawings'

export function scopedStorageKey(scope: string): string {
  // Not toLocaleLowerCase: in a Turkish browser "INJUSDT" would become "ınjusdt",
  // a key no other browser language finds.
  const normalized = scope.trim().toLowerCase() || 'default'
  return `${DRAWINGS_STORAGE_PREFIX}:${encodeURIComponent(normalized)}`
}

/** The (lower-cased) scope a drawings key is for, or null when it isn't one. */
export function scopeOfStorageKey(key: string): string | null {
  const prefix = `${DRAWINGS_STORAGE_PREFIX}:`
  if (!key.startsWith(prefix)) return null
  try {
    return decodeURIComponent(key.slice(prefix.length))
  } catch {
    return null
  }
}
