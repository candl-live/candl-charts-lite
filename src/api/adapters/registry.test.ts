import { afterEach, describe, expect, it, vi } from 'vitest'
import { keyOn, loginState, providersOf, searchOn, takesKey } from './registry'
import { decimalsOf, symbolOf, usable } from '../ui/symbol-search/symbol-search'
import type { ProviderAdapter } from './types'

const provider = (id: string, extra: Partial<ProviderAdapter> = {}): ProviderAdapter => ({
  id, name: id.toUpperCase(), market: 'Test', search: async () => [], loader: () => ({ getBars: () => undefined }), ...extra,
})

afterEach(() => vi.restoreAllMocks())

describe('the adapters\' providers', () => {
  it('lists every adapter\'s providers in order; a bad one or a repeated id is left out with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const adapters = [
      { id: 'one', providers: [provider('test-a'), provider('Bad Id'), provider('test-b')] },
      { id: 'two', providers: [provider('test-a'), { ...provider('test-c'), search: undefined } as unknown as ProviderAdapter, provider('test-d', { fields: [{ key: 'x', label: 'X', secret: true }] })] },
    ]
    expect(providersOf({ adapters }).map((entry) => entry.id)).toEqual(['test-a', 'test-b'])
    expect(warn).toHaveBeenCalledTimes(4)
    // Checked once per adapters array.
    providersOf({ adapters })
    expect(warn).toHaveBeenCalledTimes(4)
    expect(providersOf({})).toEqual([])
  })

  it('the key button: on when a provider takes a key, as the option says otherwise', () => {
    const open = [{ id: 'a', providers: [provider('test-a')] }]
    const keyed = [{ id: 'b', providers: [provider('test-a'), provider('test-b', { fields: [{ key: 'token', label: 'Token' }] })] }]
    expect(takesKey(provider('test-a'))).toBe(false)
    expect(takesKey(provider('test-a', { login: async () => ({ session: {} }) }))).toBe(true)
    expect(keyOn({ adapters: open })).toBe(false)
    expect(keyOn({ adapters: keyed })).toBe(true)
    expect(keyOn({ adapters: keyed, apiProviderKey: false })).toBe(false)
    expect(keyOn({ adapters: open, apiProviderKey: true })).toBe(true)
    expect(keyOn({})).toBe(false)
  })

  it('the search: on with adapters unless turned off', () => {
    const adapters = [{ id: 'a', providers: [provider('test-a')] }]
    expect(searchOn({ adapters })).toBe(true)
    expect(searchOn({ adapters, symbolSearch: false })).toBe(false)
    expect(searchOn({ adapters, symbolSearch: { show: false } })).toBe(false)
    expect(searchOn({})).toBe(false)
  })

  it('a session: in until expiresAt, ended after it (or once its session is gone), out without one', () => {
    expect(loginState(null, 10)).toEqual({ state: 'out' })
    expect(loginState({ provider: 'p', fields: { a: '1' } }, 10)).toEqual({ state: 'out' })
    expect(loginState({ provider: 'p', fields: {}, session: { t: 'x' }, user: 'U', expiresAt: 20 }, 10)).toEqual({ state: 'in', user: 'U', expiresAt: 20 })
    expect(loginState({ provider: 'p', fields: {}, session: { t: 'x' } }, 10)).toEqual({ state: 'in', user: '', expiresAt: null })
    expect(loginState({ provider: 'p', fields: {}, session: { t: 'x' }, expiresAt: 10 }, 10)).toEqual({ state: 'ended' })
    expect(loginState({ provider: 'p', fields: {}, expiresAt: 5 }, 10)).toEqual({ state: 'ended' })
  })
})

describe('a pick from the search', () => {
  it('becomes the symbol, with the provider\'s id and its price decimals', () => {
    expect(decimalsOf(0.01)).toBe(2)
    expect(decimalsOf(0.25)).toBe(2)
    expect(decimalsOf(5)).toBe(0)
    expect(decimalsOf(undefined)).toBeUndefined()
    expect(symbolOf({ id: 'X-1', ticker: 'XONE', name: 'X One', exchange: 'Ex', tickSize: 0.005, type: 'spot', segment: 'S1', logo: 'http://not-https' }, 'test-a'))
      .toEqual({ ticker: 'XONE', name: 'X One', exchange: 'Ex', pricePrecision: 3, provider: 'test-a', nativeId: 'X-1', segment: 'S1', instrumentType: 'spot' })
  })

  it('keeps the rows it can show, at most 100, in the order given', () => {
    const rows = [{ id: 7, ticker: 'B' }, { id: 'x', ticker: '' }, { ticker: 'NOID' }, { id: 'a', ticker: 'A' }, ...Array.from({ length: 150 }, (_, i) => ({ id: `n${i}`, ticker: `N${i}` }))]
    const shown = usable(rows, 'test-a')
    expect(shown.slice(0, 2)).toEqual([{ id: '7', ticker: 'B', provider: 'test-a' }, { id: 'a', ticker: 'A', provider: 'test-a' }])
    expect(shown).toHaveLength(100)
    expect(usable(null, 'test-a')).toEqual([])
  })
})
