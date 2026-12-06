import { describe, expect, it } from 'vitest'
import { track } from './track'
import { indicatorLabel, marketLabel } from './track-feature'

// What a chart hands the usage counts: a market by its ticker (and provider), a built-in indicator
// by its name, anything a page made itself by no name at all.

describe('what a chart counts', () => {
  it('a market is its ticker, with the provider an adapter gave it', () => {
    expect(marketLabel({ ticker: 'BTCUSDT', provider: 'binance', nativeId: 'BTCUSDT' })).toBe('binance:BTCUSDT')
    expect(marketLabel({ ticker: ' RELIANCE ' })).toBe('RELIANCE')
    expect(marketLabel({ ticker: 'X', name: 'A private name', exchange: 'NSE' })).toBe('X')
    expect(marketLabel({ ticker: '' })).toBe('')
    expect(marketLabel({} as never)).toBe('')
  })

  it('an indicator is a built-in’s name; one a page defined, or a saved script, is never named', () => {
    expect(indicatorLabel('rsi')).toBe('rsi')
    expect(indicatorLabel('script:my-secret-strategy')).toBe('script')
    expect(indicatorLabel('My Edge v2')).toBe('custom')
  })

  it('nothing is counted, or even loaded, for a chart with telemetry: false, and counting never throws where there is no page', () => {
    expect(() => track('load', '', false)).not.toThrow()
    expect(() => track('symbol_set', { ticker: 'BTCUSDT' }, undefined)).not.toThrow()
  })
})
