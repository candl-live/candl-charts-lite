import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import candleColumns from '../__fixtures__/candles-1500.json'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { boxedOutputs } from '../__fixtures__/series'

// Hand-checked behaviour of the oscillators ported from the usual
// built-ins that the golden files (default inputs only) don't cover.

const HOUR = 3_600_000

/** Bars whose high = low = close = open, one an hour. */
function bars(closes: number[]): Candle[] {
  return closes.map((price, index) => ({ time: index * HOUR, open: price, high: price, low: price, close: price, volume: 1 }))
}

function run(id: string, candles: Candle[], params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  const result = def.run!(candles, { ...defaultParams(def), ...params })
  const byName = Object.fromEntries(boxedOutputs(result.outputs).map((output) => [output.name, output]))
  return { names: result.outputs.map((output) => output.name), byName, shapes: result.shapes }
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((entry) => entry.key === key)!.options!.find((entry) => entry.label === label)!.value

describe('RSI', () => {
  it('reads 100 with no losses (even when nothing moved) and 0 with no gains', () => {
    expect(run('rsi', bars([1, 2, 3, 4]), { period: 2 }).byName.rsi.values.slice(2)).toEqual([100, 100])
    expect(run('rsi', bars([5, 5, 5, 5]), { period: 2 }).byName.rsi.values.slice(2)).toEqual([100, 100])
    expect(run('rsi', bars([4, 3, 2, 1]), { period: 2 }).byName.rsi.values.slice(2)).toEqual([0, 0])
  })

  it('draws an SMA(14) of itself by default, nothing with "None", and bands with "SMA + Bollinger Bands"', () => {
    const candles = bars(Array.from({ length: 60 }, (_, i) => 100 + 10 * Math.sin(i / 3)))
    expect(run('rsi', candles).names).toEqual(['rsi', 'overbought fill', 'oversold fill', 'rsi-based ma'])
    expect(run('rsi', candles, { maType: option('rsi', 'maType', 'None') }).names).toEqual(['rsi', 'overbought fill', 'oversold fill'])

    const bb = run('rsi', candles, { maType: option('rsi', 'maType', 'SMA + Bollinger Bands'), maLength: 5, bbMult: 2 })
    expect(bb.names).toEqual(['rsi', 'overbought fill', 'oversold fill', 'rsi-based ma', 'upper bollinger band', 'lower bollinger band', 'bollinger bands fill'])
    const rsi = bb.byName.rsi.values as number[]
    const i = 40
    const window = rsi.slice(i - 4, i + 1)
    const mean = window.reduce((a, b) => a + b, 0) / 5
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / 5)
    expect(bb.byName['rsi-based ma'].values[i]).toBeCloseTo(mean, 9)
    expect(bb.byName['upper bollinger band'].values[i]).toBeCloseTo(mean + 2 * sd, 9)
    expect(bb.byName['lower bollinger band'].values[i]).toBeCloseTo(mean - 2 * sd, 9)
  })

  it('marks the same regular divergences as the RSI Divergence Indicator, only when asked', () => {
    const cols = candleColumns as Record<'time' | 'open' | 'high' | 'low' | 'close' | 'volume', number[]>
    const candles: Candle[] = cols.close.map((close, i) => ({ time: cols.time[i], open: cols.open[i], high: cols.high[i], low: cols.low[i], close, volume: cols.volume[i] }))
    expect(run('rsi', candles).shapes?.lines ?? []).toEqual([])
    const lines = run('rsi', candles, { calculateDivergence: 1 }).shapes?.lines ?? []
    const reference = run('rsidivergence', candles).shapes?.lines ?? []
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.map((l) => [l.i1, l.p1, l.i2, l.p2])).toEqual(reference.map((l) => [l.i1, l.p1, l.i2, l.p2]))
  })
})

describe('MACD', () => {
  const candles = bars(Array.from({ length: 80 }, (_, i) => 100 + 5 * Math.sin(i / 5) + i * 0.1))

  it('can use SMAs for the oscillator and the signal', () => {
    const sma = (values: number[], end: number, len: number) => values.slice(end - len + 1, end + 1).reduce((a, b) => a + b, 0) / len
    const closes = candles.map((c) => c.close)
    const { byName } = run('macd', candles, { oscType: option('macd', 'oscType', 'SMA'), sigType: option('macd', 'sigType', 'SMA') })
    const macd = byName.macd.values as number[]
    expect(macd[40]).toBeCloseTo(sma(closes, 40, 12) - sma(closes, 40, 26), 9)
    expect(macd[24]).toBeNull()
    expect(byName.signal.values[40]).toBeCloseTo(sma(macd, 40, 9), 9)
    expect(byName.signal.values[32]).toBeNull()
  })

  it('colors the histogram by sign and direction', () => {
    const { byName } = run('macd', candles)
    const hist = byName.histogram.values
    for (let i = 1; i < hist.length; i++) {
      const h = hist[i]
      if (h === null) continue
      const rising = hist[i - 1] !== null && h > (hist[i - 1] as number)
      expect(byName.histogram.colors![i]).toBe(h >= 0 ? (rising ? '#26A69A' : '#B2DFDB') : (rising ? '#FFCDD2' : '#FF5252'))
    }
  })
})

describe('Stochastic', () => {
  it('defaults to the fast %K (smoothing 1) and has no value on a flat window', () => {
    const def = getIndicator('stochastic')!
    expect(def.params.map((p) => [p.key, p.label, p.default])).toEqual([['kPeriod', '%K Length', 14], ['smooth', '%K Smoothing', 1], ['dPeriod', '%D Smoothing', 3]])
    const { byName } = run('stochastic', bars([1, 1, 1, 2]), { kPeriod: 2, dPeriod: 1 })
    expect(byName.k.values).toEqual([null, null, null, 100])
  })
})
