import { describe, expect, it } from 'vitest'
import { INDICATORS } from './index'
import { searchIndicators } from './search'

const top = (query: string, n = 1): string[] => searchIndicators(INDICATORS, query).slice(0, n).map((d) => d.id)

describe('indicator search', () => {
  it('an exact code comes first', () => {
    expect(top('rsi')).toEqual(['rsi'])
    expect(top('RSI')).toEqual(['rsi'])
    expect(top('bb')).toEqual(['bollinger'])
    expect(top('macd')).toEqual(['macd'])
    expect(top('ema')).toEqual(['ema'])
    expect(top('atr')).toEqual(['atr'])
    expect(top('vwap')).toEqual(['vwap'])
    expect(top('%r')).toEqual(['williamsr'])
    expect(top('cmf')).toEqual(['cmf'])
    expect(top('psar')).toEqual(['psar'])
  })

  it('codes that start with the query come before name matches', () => {
    expect(top('stoch', 2).sort()).toEqual(['stochastic', 'stochrsi'].sort())
    expect(searchIndicators(INDICATORS, 'rsi').map((d) => d.id).indexOf('ichimoku')).toBe(-1)
  })

  it('name initials and name words match', () => {
    expect(top('rvi')).toEqual(['rvi'])
    expect(top('ichi')).toEqual(['ichimoku'])
    expect(searchIndicators(INDICATORS, 'moving average').length).toBeGreaterThan(5)
    expect(top('parabolic')).toEqual(['psar'])
  })

  it('input descriptions are not searched', () => {
    expect(searchIndicators(INDICATORS, 'conversion').map((d) => d.id)).toEqual([])
  })

  it('an empty query matches nothing', () => {
    expect(searchIndicators(INDICATORS, '   ')).toEqual([])
  })
})
