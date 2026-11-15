import { afterEach, describe, expect, it, vi } from 'vitest'
import { scopeOfStorageKey, scopedStorageKey } from './storage-key'

describe('scopedStorageKey', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lower-cases the same way whatever the browser language', () => {
    // Stand in for a Turkish browser, where the locale-aware lower case of "I" is a dotless "ı".
    vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
      return this.replace(/I/g, 'ı').toLowerCase()
    })
    const key = scopedStorageKey('Example Futures:INJUSDT')
    expect(key).toBe('candl-charts-drawings:example%20futures%3Ainjusdt')
    expect(scopeOfStorageKey(key)).toBe('example futures:injusdt')
  })

  it('uses "default" for an empty scope', () => {
    expect(scopedStorageKey('  ')).toBe('candl-charts-drawings:default')
  })
})
