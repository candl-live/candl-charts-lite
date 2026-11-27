import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_PROVIDER_KEY_STORAGE, readApiProviderKey } from '../api-provider-key'
import { clearApiProviderKey, getApiProviderKey, saveApiProviderKey, whereApiProviderKey } from './provider-store'

/** A Web Storage in memory; `broken` makes every call throw, as a blocked one does. */
class MemoryStorage {
  map = new Map<string, string>()
  broken = false
  getItem(key: string): string | null {
    if (this.broken) throw new Error('blocked')
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    if (this.broken) throw new Error('blocked')
    this.map.set(key, String(value))
  }
  removeItem(key: string): void {
    if (this.broken) throw new Error('blocked')
    this.map.delete(key)
  }
}

let local: MemoryStorage
let session: MemoryStorage

beforeEach(() => {
  local = new MemoryStorage()
  session = new MemoryStorage()
  vi.stubGlobal('localStorage', local)
  vi.stubGlobal('sessionStorage', session)
})
afterEach(() => vi.unstubAllGlobals())

describe('the API_PROVIDER_KEY store', () => {
  it('saves and reads back a key, on this device by default', () => {
    expect(saveApiProviderKey({ provider: 'kite', fields: { api_key: 'k', access_token: 't' } })).toBe(true)
    expect(getApiProviderKey()).toEqual({ provider: 'kite', fields: { api_key: 'k', access_token: 't' } })
    expect(whereApiProviderKey()).toBe('local')
    expect(session.map.size).toBe(0)
  })

  it('reads a key written exactly as the data packages write it', () => {
    // candl-charts-data's store: JSON.stringify of { provider, fields } under the shared key.
    local.map.set('candl-charts-data.provider.v1', JSON.stringify({ provider: 'dhan', fields: { client_id: '100', access_token: 'abc' } }))
    expect(API_PROVIDER_KEY_STORAGE).toBe('candl-charts-data.provider.v1')
    expect(getApiProviderKey()).toEqual({ provider: 'dhan', fields: { client_id: '100', access_token: 'abc' } })
    expect(readApiProviderKey()).toEqual(getApiProviderKey())
  })

  it('writes what the data packages read: the same key and JSON', () => {
    saveApiProviderKey({ provider: 'groww', fields: { access_token: 'x' } }, 'session')
    expect(JSON.parse(session.map.get('candl-charts-data.provider.v1')!)).toEqual({ provider: 'groww', fields: { access_token: 'x' } })
  })

  it("takes this session's key over this device's", () => {
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'kite', fields: { api_key: 'a', access_token: 'b' } }))
    session.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'binance', fields: {} }))
    expect(getApiProviderKey()?.provider).toBe('binance')
    expect(whereApiProviderKey()).toBe('session')
  })

  it('saving in one storage removes the copy in the other', () => {
    saveApiProviderKey({ provider: 'kite', fields: { api_key: 'a', access_token: 'b' } }, 'local')
    saveApiProviderKey({ provider: 'dhan', fields: { client_id: '1', access_token: '2' } }, 'session')
    expect(local.map.has(API_PROVIDER_KEY_STORAGE)).toBe(false)
    expect(session.map.has(API_PROVIDER_KEY_STORAGE)).toBe(true)
    saveApiProviderKey({ provider: 'kraken', fields: {} }, 'local')
    expect(session.map.has(API_PROVIDER_KEY_STORAGE)).toBe(false)
    expect(getApiProviderKey()).toEqual({ provider: 'kraken', fields: {} })
  })

  it('clears both storages', () => {
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'kite', fields: {} }))
    session.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'kite', fields: {} }))
    expect(clearApiProviderKey()).toBe(true)
    expect(getApiProviderKey()).toBeNull()
    expect(whereApiProviderKey()).toBeNull()
  })

  it('reads text that is not a key as none', () => {
    local.map.set(API_PROVIDER_KEY_STORAGE, '{not json')
    expect(getApiProviderKey()).toBeNull()
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: '', fields: {} }))
    expect(getApiProviderKey()).toBeNull()
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'kite', fields: { api_key: 7, access_token: 'ok' } }))
    expect(getApiProviderKey()).toEqual({ provider: 'kite', fields: { access_token: 'ok' } })
  })

  it('a storage that throws reads as none, and refuses saves and clears', () => {
    local.broken = true
    session.broken = true
    expect(getApiProviderKey()).toBeNull()
    expect(whereApiProviderKey()).toBeNull()
    expect(saveApiProviderKey({ provider: 'kite', fields: {} })).toBe(false)
    expect(clearApiProviderKey()).toBe(false)
  })

  it('falls back to the other storage when one throws', () => {
    session.broken = true
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'coinbase', fields: {} }))
    expect(getApiProviderKey()?.provider).toBe('coinbase')
  })

  it('refuses a value that is not a key', () => {
    expect(() => saveApiProviderKey({ provider: '', fields: {} })).toThrow(TypeError)
  })
})
