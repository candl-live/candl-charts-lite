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
    expect(saveApiProviderKey({ provider: 'test-a', fields: { api_key: 'k' } })).toBe(true)
    expect(getApiProviderKey()).toEqual({ provider: 'test-a', fields: { api_key: 'k' } })
    expect(whereApiProviderKey()).toBe('local')
    expect(session.map.size).toBe(0)
  })

  it('keeps each provider its own key: saving one leaves the others', () => {
    saveApiProviderKey({ provider: 'test-a', fields: { api_key: 'a' }, session: { token: 't' }, user: 'U1', expiresAt: 5_000 })
    saveApiProviderKey({ provider: 'test-b', fields: { client: 'b' } })
    expect(getApiProviderKey('test-a')).toEqual({ provider: 'test-a', fields: { api_key: 'a' }, session: { token: 't' }, user: 'U1', expiresAt: 5_000 })
    expect(getApiProviderKey('test-b')).toEqual({ provider: 'test-b', fields: { client: 'b' } })
    // Without an id: the one saved last.
    expect(getApiProviderKey()?.provider).toBe('test-b')
    expect(getApiProviderKey('test-c')).toBeNull()
  })

  it('reads a key kept in the earlier shape, one provider and its fields', () => {
    local.map.set('candl-charts-data.provider.v1', JSON.stringify({ provider: 'test-a', fields: { client_id: '100' } }))
    expect(API_PROVIDER_KEY_STORAGE).toBe('candl-charts-data.provider.v1')
    expect(getApiProviderKey()).toEqual({ provider: 'test-a', fields: { client_id: '100' } })
    expect(readApiProviderKey('test-a')).toEqual(getApiProviderKey())
  })

  it('writes every provider under one key, as JSON', () => {
    saveApiProviderKey({ provider: 'test-a', fields: { api_key: 'x' } }, 'session')
    expect(JSON.parse(session.map.get('candl-charts-data.provider.v1')!)).toEqual({ last: 'test-a', keys: { 'test-a': { fields: { api_key: 'x' } } } })
  })

  it("takes this session's keys over this device's", () => {
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'test-a', fields: { api_key: 'a' } }))
    session.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'test-b', fields: {} }))
    expect(getApiProviderKey()?.provider).toBe('test-b')
    expect(whereApiProviderKey()).toBe('session')
  })

  it('saving in one storage moves the keys there and removes the other copy', () => {
    saveApiProviderKey({ provider: 'test-a', fields: { api_key: 'a' } }, 'local')
    saveApiProviderKey({ provider: 'test-b', fields: { client_id: '1' } }, 'session')
    expect(local.map.has(API_PROVIDER_KEY_STORAGE)).toBe(false)
    expect(session.map.has(API_PROVIDER_KEY_STORAGE)).toBe(true)
    expect(getApiProviderKey('test-a')?.fields).toEqual({ api_key: 'a' })
    saveApiProviderKey({ provider: 'test-c', fields: {} }, 'local')
    expect(session.map.has(API_PROVIDER_KEY_STORAGE)).toBe(false)
    expect(getApiProviderKey()).toEqual({ provider: 'test-c', fields: {} })
  })

  it('clears one provider, or every one', () => {
    saveApiProviderKey({ provider: 'test-a', fields: { api_key: 'a' } })
    saveApiProviderKey({ provider: 'test-b', fields: { api_key: 'b' } })
    expect(clearApiProviderKey('test-b')).toBe(true)
    expect(getApiProviderKey('test-b')).toBeNull()
    expect(getApiProviderKey()?.provider).toBe('test-a')
    session.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'test-a', fields: {} }))
    expect(clearApiProviderKey()).toBe(true)
    expect(getApiProviderKey()).toBeNull()
    expect(whereApiProviderKey()).toBeNull()
  })

  it('reads text that is not a key as none', () => {
    local.map.set(API_PROVIDER_KEY_STORAGE, '{not json')
    expect(getApiProviderKey()).toBeNull()
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: '', fields: {} }))
    expect(getApiProviderKey()).toBeNull()
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'test-a', fields: { api_key: 7, token: 'ok' } }))
    expect(getApiProviderKey()).toEqual({ provider: 'test-a', fields: { token: 'ok' } })
  })

  it('a storage that throws reads as none, and refuses saves and clears', () => {
    local.broken = true
    session.broken = true
    expect(getApiProviderKey()).toBeNull()
    expect(whereApiProviderKey()).toBeNull()
    expect(saveApiProviderKey({ provider: 'test-a', fields: {} })).toBe(false)
    expect(clearApiProviderKey()).toBe(false)
  })

  it('falls back to the other storage when one throws', () => {
    session.broken = true
    local.map.set(API_PROVIDER_KEY_STORAGE, JSON.stringify({ provider: 'test-c', fields: {} }))
    expect(getApiProviderKey()?.provider).toBe('test-c')
  })

  it('refuses a value that is not a key', () => {
    expect(() => saveApiProviderKey({ provider: '', fields: {} })).toThrow(TypeError)
  })
})
