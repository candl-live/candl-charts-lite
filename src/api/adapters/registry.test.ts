import { afterEach, describe, expect, it, vi } from 'vitest'
import { activeProvider, iconKind, keyOn, loginState, providerIcon, providerLetter, providersOf, searchOn, takesKey } from './registry'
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

describe('a provider\'s icon', () => {
  it('is SVG markup, an image address, or, without either, a letter on a badge', () => {
    expect(iconKind('<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg>')).toBe('svg')
    expect(iconKind('  <svg></svg>')).toBe('svg')
    expect(iconKind('https://example.test/mark.png')).toBe('url')
    expect(iconKind('data:image/png;base64,AAAA')).toBe('url')
    expect(iconKind('/icons/mark.svg')).toBe('url')
    expect(iconKind(undefined)).toBe('letter')
    expect(iconKind('')).toBe('letter')
    expect(iconKind('javascript:alert(1)')).toBe('letter')
    expect(iconKind('not an icon')).toBe('letter')
    expect(iconKind(42)).toBe('letter')
  })

  it('falls back to the first letter or digit of the name, upper case', () => {
    expect(providerLetter('test zeta')).toBe('T')
    expect(providerLetter('  (9) Nine')).toBe('9')
    expect(providerLetter('—')).toBe('?')
    // No document here: the markup is the badge, its letter escaped.
    expect(providerIcon(provider('test-a', { name: '<x>' }))).toBe('<span class="candl-pi is-letter" data-letter="X" aria-hidden="true"></span>')
    expect(providerIcon(provider('test-a', { icon: 'https://example.test/a"b.png' }))).toBe('<span class="candl-pi" aria-hidden="true"><img src="https://example.test/a&#34;b.png" alt=""></span>')
  })

  it('is on the key button while the chart\'s provider is in use: public, logged in, or with its fields saved', () => {
    const keys: Record<string, unknown> = {}
    const store = { getItem: () => JSON.stringify({ last: 'test-b', keys }), setItem: () => undefined, removeItem: () => undefined }
    vi.stubGlobal('localStorage', store)
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined })
    const options = { adapters: [{ id: 'a', providers: [
      provider('test-a'),
      provider('test-b', { login: async () => ({ session: {} }) }),
      provider('test-c', { fields: [{ key: 'token', label: 'Token' }] }),
    ] }] }
    const now = 1_000_000
    expect(activeProvider(options, 'test-a', now)?.provider.id).toBe('test-a')
    expect(activeProvider(options, 'test-b', now)).toBeNull()
    expect(activeProvider(options, 'test-c', now)).toBeNull()
    expect(activeProvider(options, undefined, now)).toBeNull()
    expect(activeProvider(options, 'test-z', now)).toBeNull()
    keys['test-b'] = { fields: {}, session: { token: 't' }, user: 'Tester', expiresAt: now + 1000 }
    keys['test-c'] = { fields: { token: 'x' } }
    expect(activeProvider(options, 'test-b', now)).toMatchObject({ user: 'Tester' })
    expect(activeProvider(options, 'test-c', now)?.provider.id).toBe('test-c')
    // Its session ended: the key again.
    expect(activeProvider(options, 'test-b', now + 2000)).toBeNull()
    vi.unstubAllGlobals()
  })
})
