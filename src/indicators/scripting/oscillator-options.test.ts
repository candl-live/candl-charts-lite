import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { sma, stdev } from './stdlib/ta'
import { boxedOutputs } from '../__fixtures__/series'

// Options of oscillators that the golden files (which run
// the defaults) don't reach.

const candles: Candle[] = Array.from({ length: 80 }, (_, i) => {
  const close = 100 + 10 * Math.sin(i / 5) + i * 0.3
  return { time: i * 60_000, open: close - 1 + (i % 3), high: close + 2, low: close - 2, close, volume: 10 + (i % 7) }
})

function run(id: string, params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  const outputs = boxedOutputs(def.compute(candles, { ...defaultParams(def), ...params }))
  return Object.fromEntries(outputs.map((output) => [output.name, output.values]))
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((param) => param.key === key)!.options!.find((entry) => entry.label === label)!.value

describe('RCI smoothing', () => {
  it('draws an SMA 14 of the RCI by default, and nothing extra with None', () => {
    const byName = run('rci')
    expect(Object.keys(byName)).toEqual(['rci', 'rci-based ma'])
    const want = sma(byName.rci, 14)
    byName['rci-based ma'].forEach((v, i) => (want[i] === null ? expect(v).toBeNull() : expect(v).toBeCloseTo(want[i]!, 9)))
    expect(Object.keys(run('rci', { maType: option('rci', 'maType', 'None') }))).toEqual(['rci'])
  })

  it('adds Bollinger Bands at k standard deviations of the RCI', () => {
    const byName = run('rci', { maType: option('rci', 'maType', 'SMA + Bollinger Bands'), bbMult: 1.5 })
    expect(Object.keys(byName)).toEqual(['rci', 'rci-based ma', 'upper bollinger band', 'lower bollinger band', 'bollinger bands fill'])
    const dev = stdev(byName.rci, 14)
    const i = 60
    expect(byName['upper bollinger band'][i]).toBeCloseTo(byName['rci-based ma'][i]! + 1.5 * dev[i]!, 9)
    expect(byName['lower bollinger band'][i]).toBeCloseTo(byName['rci-based ma'][i]! - 1.5 * dev[i]!, 9)
  })
})

describe('PPO moving-average types', () => {
  it('uses SMAs for the oscillator and the signal when chosen', () => {
    const byName = run('ppo', { oscType: option('ppo', 'oscType', 'SMA'), sigType: option('ppo', 'sigType', 'SMA') })
    const closes = candles.map((c) => c.close)
    const fast = sma(closes, 12)
    const slow = sma(closes, 26)
    const i = 50
    const ppo = (100 * (fast[i]! - slow[i]!)) / slow[i]!
    expect(byName.ppo[i]).toBeCloseTo(ppo, 9)
    expect(byName.signal[i]).toBeCloseTo(sma(byName.ppo, 9)[i]!, 9)
  })
})

describe('Advance/Decline Ratio (Bars)', () => {
  it('is the up count alone when the window has no down bars', () => {
    const up: Candle[] = Array.from({ length: 12 }, (_, i) => ({ time: i, open: 1, high: 2, low: 0.5, close: 1 + (i % 2), volume: 1 }))
    const def = getIndicator('adrbars')!
    const [ratio] = def.compute(up, defaultParams(def))
    expect(ratio.values[8]).toBe(9)
  })
})
