import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { boxedOutputs } from '../__fixtures__/series'

// The moving averages follow the usual built-ins. These pin what a golden
// file can't: the optional Smoothing block of SMA/EMA, the MA Ribbon's
// switches and Median's two-coloured fill.

const HOUR = 3_600_000

/** Bars whose high = low = close = the price. */
function bars(prices: number[], volumes: number[] = prices.map(() => 1)): Candle[] {
  return prices.map((price, index) => ({ time: index * HOUR, open: price, high: price, low: price, close: price, volume: volumes[index] }))
}

function run(id: string, candles: Candle[], params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  const outputs = boxedOutputs(def.compute(candles, { ...defaultParams(def), ...params }))
  return { names: outputs.map((output) => output.name), byName: Object.fromEntries(outputs.map((output) => [output.name, output])) }
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((entry) => entry.key === key)!.options!.find((entry) => entry.label === label)!.value

describe('SMA and EMA smoothing (the "Smoothing" group)', () => {
  const candles = bars([1, 2, 3, 4, 5, 6])

  it('defaults to Length 9 and no smoothing line', () => {
    const def = getIndicator('sma')!
    expect(defaultParams(def).period).toBe(9)
    expect(run('sma', candles).names).toEqual(['sma'])
    expect(run('ema', candles).names).toEqual(['ema'])
  })

  it('an SMA smoothing line averages the SMA itself', () => {
    const { names, byName } = run('sma', candles, { period: 2, maType: option('sma', 'maType', 'SMA'), maLength: 2 })
    expect(names).toEqual(['sma', 'smoothing'])
    // sma(2) = [–, 1.5, 2.5, 3.5, 4.5, 5.5]; its sma(2) starts on bar 2.
    expect(byName.smoothing.values).toEqual([null, null, 2, 3, 4, 5])
  })

  it('"SMA + Bollinger Bands" adds bands at k population standard deviations of the SMA', () => {
    const { names, byName } = run('sma', candles, { period: 2, maType: option('sma', 'maType', 'SMA + Bollinger Bands'), maLength: 2, bbMult: 2 })
    expect(names).toEqual(['sma', 'smoothing', 'bb upper', 'bb lower', 'bb fill'])
    // Window [1.5, 2.5]: mean 2, population σ 0.5.
    expect(byName['bb upper'].values[2]).toBeCloseTo(3, 12)
    expect(byName['bb lower'].values[2]).toBeCloseTo(1, 12)
  })

  it('the offset shifts only the main line', () => {
    const { byName } = run('ema', candles, { period: 2, offset: 1 })
    expect(byName.ema.values.length).toBe(7)
    expect(byName.ema.values[1]).toBeNull()
    expect(byName.ema.values[2]).toBe(1.5)
  })
})

describe('MA Ribbon', () => {
  it('a switched-off MA keeps an empty plot', () => {
    const { names, byName } = run('maribbon', bars([1, 2, 3, 4]), { ma1Length: 2, ma2Show: 0 })
    expect(names).toEqual(['ma1', 'ma2', 'ma3', 'ma4'])
    expect(byName.ma1.values).toEqual([null, 1.5, 2.5, 3.5])
    expect(byName.ma2.values.every((value) => value === null)).toBe(true)
  })
})

describe('Median', () => {
  it('plots the median EMA and fills lime above it, fuchsia below', () => {
    // Median length 1: the median is hl2 itself; EMA(1) equals it, so nothing is above.
    const { names, byName } = run('median', bars([10, 12, 11, 15, 9]), { length: 1, atrLength: 1 })
    expect(names).toEqual(['median', 'upper', 'lower', 'median ema', 'fill above', 'fill below'])
    expect(byName['median ema'].values).toEqual([10, 12, 11, 15, 9])
    expect(byName['fill above'].values.every((value) => value === null)).toBe(true)
    expect(byName['fill below'].values).toEqual([10, 12, 11, 15, 9])
  })
})
