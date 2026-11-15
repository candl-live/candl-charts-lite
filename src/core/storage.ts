/**
 * Where the engine keeps what it saves (indicator settings and the like).
 * By default an in-memory store, so a chart never writes to the page's
 * storage unasked; a host can hand in its own store with setStorage().
 */

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  /** Every key this store holds. */
  keys(): string[]
}

/** A store that lives as long as the page. */
export function memoryStore(): KeyValueStore {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    keys: () => [...data.keys()],
  }
}

/** The browser's localStorage as a store (for a host that wants settings kept across visits). */
export function browserStore(): KeyValueStore {
  const local = (): Storage | null => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage
    } catch {
      return null
    }
  }
  return {
    getItem: (key) => local()?.getItem(key) ?? null,
    setItem(key, value) {
      const storage = local()
      if (!storage) throw new Error('Storage is unavailable.')
      storage.setItem(key, value)
    },
    removeItem: (key) => local()?.removeItem(key),
    keys() {
      const storage = local()
      if (!storage) return []
      const keys: string[] = []
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (key !== null) keys.push(key)
      }
      return keys
    },
  }
}

let store: KeyValueStore = memoryStore()

/** Use another store from now on. */
export function setStorage(next: KeyValueStore): void {
  store = next
}

/** The store in use. */
export const workspaceStorage: KeyValueStore = {
  getItem: (key) => store.getItem(key),
  setItem: (key, value) => store.setItem(key, value),
  removeItem: (key) => store.removeItem(key),
  keys: () => store.keys(),
}

/** What every chart on the page shares (the drawing clipboard): the same store. */
export const sharedStorage: KeyValueStore = workspaceStorage
