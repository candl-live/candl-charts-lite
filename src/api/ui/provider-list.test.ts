import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROVIDERS, resolveProviders } from './provider-list'

afterEach(() => vi.restoreAllMocks())

describe('the providers the picker lists', () => {
  it('defaults to the data packages\' seven, with their fields', () => {
    const list = resolveProviders(undefined)
    expect(list.map((info) => info.id)).toEqual(['kite', 'dhan', 'groww', 'binance', 'kraken', 'coinbase', 'hyperliquid'])
    expect(list.find((info) => info.id === 'kite')!.fields.map((field) => field.key)).toEqual(['api_key', 'access_token'])
    expect(list.find((info) => info.id === 'dhan')!.fields.map((field) => field.key)).toEqual(['client_id', 'access_token'])
    expect(list.find((info) => info.id === 'groww')!.fields.map((field) => field.key)).toEqual(['access_token'])
    expect(list.filter((info) => info.fields.length === 0).map((info) => info.id)).toEqual(['binance', 'kraken', 'coinbase', 'hyperliquid'])
    expect(list).toEqual([...DEFAULT_PROVIDERS])
  })

  it('takes a list of its own, leaving out bad and repeated providers with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const list = resolveProviders([
      { id: 'mine', name: 'Mine', fields: [{ key: 'token', label: 'Token', hint: 'From your account' }], note: 'A note' },
      { id: 'Bad Id', name: 'x', fields: [] },
      { id: 'noname', name: ' ', fields: [] },
      { id: 'twice', name: 'Twice', fields: [{ key: 'a', label: 'A' }, { key: 'a', label: 'A again' }] },
      { id: 'badkey', name: 'Bad key', fields: [{ key: 'Not-ok', label: 'x' }] },
      { id: 'mine', name: 'Mine again', fields: [] },
      { id: 'nofields', name: 'No fields' } as never,
    ])
    expect(list).toEqual([{ id: 'mine', name: 'Mine', fields: [{ key: 'token', label: 'Token', hint: 'From your account' }], note: 'A note' }])
    expect(warn).toHaveBeenCalledTimes(6)
    expect(Object.isFrozen(list[0])).toBe(true)
  })

  it('uses the defaults, with a warning, for something that is not a list', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(resolveProviders({} as never)).toHaveLength(7)
    expect(warn).toHaveBeenCalledOnce()
  })
})
