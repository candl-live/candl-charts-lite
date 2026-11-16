import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import candleColumns from '../__fixtures__/candles-1500.json'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { ema, rma, sma, stdev, tr, wma } from './stdlib/ta'
import { boxedOutputs } from '../__fixtures__/series'

// The input modes the golden files (which run the defaults) don't reach, for
// the bands / trend / volatility built-ins.

const cols = candleColumns as Record<'time' | 'open' | 'high' | 'low' | 'close' | 'volume', number[]>
const candles: Candle[] = cols.close.map((close, i) => ({
  time: cols.time[i], open: cols.open[i], high: cols.high[i], low: cols.low[i], close, volume: cols.volume[i],
}))
const { high, low, close } = cols

function run(id: string, params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  const result = def.run!(candles, { ...defaultParams(def), ...params })
  const byName = Object.fromEntries(boxedOutputs(result.outputs).map((output) => [output.name, output]))
  return { names: result.outputs.map((output) => output.name), byName }
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((param) => param.key === key)!.options!.find((entry) => entry.label === label)!.value

function expectSeries(got: (number | null)[], want: (number | null)[]): void {
  expect(got.length).toBe(want.length)
  want.forEach((w, i) => {
    if (w === null) expect(got[i], `[${i}]`).toBeNull()
    else expect(got[i] as number, `[${i}]`).toBeCloseTo(w, 9)
  })
}

describe('Average True Range', () => {
  it('smooths the true range with the chosen MA', () => {
    const range = tr(high, low, close)
    expectSeries(run('atr', { smoothing: option('atr', 'smoothing', 'SMA') }).byName.atr.values, sma(range, 14))
    expectSeries(run('atr', { smoothing: option('atr', 'smoothing', 'EMA') }).byName.atr.values, ema(range, 14))
    expectSeries(run('atr', { smoothing: option('atr', 'smoothing', 'WMA') }).byName.atr.values, wma(range, 14))
  })
})

describe('Keltner Channels', () => {
  it('"Range" bands use the RMA of high − low over the basis length, around an SMA when EMA is off', () => {
    const { byName } = run('keltner', { useExp: 0, bandsStyle: option('keltner', 'bandsStyle', 'Range') })
    const basis = sma(close, 20)
    const range = rma(high.map((h, i) => h - low[i]), 20)
    expectSeries(byName.basis.values, basis)
    expectSeries(byName.upper.values, basis.map((b, i) => (b === null || range[i] === null ? null : b + 2 * range[i]!)))
  })

  it('"True Range" bands use the bar\'s own true range', () => {
    const { byName } = run('keltner', { bandsStyle: option('keltner', 'bandsStyle', 'True Range') })
    const basis = ema(close, 20)
    const range = tr(high, low, close)
    expectSeries(byName.lower.values, basis.map((b, i) => (b === null ? null : b - 2 * range[i]!)))
  })
})

describe('Bollinger Bands', () => {
  it('an EMA basis keeps the SMA-based standard deviation', () => {
    const { byName } = run('bollinger', { maType: option('bollinger', 'maType', 'EMA') })
    const basis = ema(close, 20)
    const dev = stdev(close, 20)
    expectSeries(byName.upper.values, basis.map((b, i) => (b === null || dev[i] === null ? null : b + 2 * dev[i]!)))
  })
})

describe('Relative Volatility Index', () => {
  it('draws an SMA of the RVI by default, nothing with "None", and bands with "SMA + Bollinger Bands"', () => {
    const base = run('rvi')
    expect(base.names).toEqual(['rvi', 'RVI-based MA'])
    expectSeries(base.byName['RVI-based MA'].values, sma(base.byName.rvi.values, 14))
    expect(run('rvi', { maType: option('rvi', 'maType', 'None') }).names).toEqual(['rvi'])
    const bb = run('rvi', { maType: option('rvi', 'maType', 'SMA + Bollinger Bands') })
    expect(bb.names).toEqual(['rvi', 'RVI-based MA', 'Upper Bollinger Band', 'Lower Bollinger Band', 'Bollinger Bands Background Fill'])
    const ma = bb.byName['RVI-based MA'].values
    const sd = stdev(bb.byName.rvi.values, 14)
    expectSeries(bb.byName['Upper Bollinger Band'].values, ma.map((m, i) => (m === null || sd[i] === null ? null : m + 2 * sd[i]!)))
  })
})

describe('Supertrend', () => {
  it('starts as a downtrend on the first ATR bar and draws nothing on the first bar', () => {
    const { byName } = run('supertrend', { period: 1 })
    expect(byName['up trend'].values[0]).toBeNull()
    expect(byName['down trend'].values[0]).toBeNull()
    // Bar 1 is the first with a previous ATR; every bar after bar 0 is on exactly one line.
    for (let i = 1; i < 50; i++) expect((byName['up trend'].values[i] === null) !== (byName['down trend'].values[i] === null)).toBe(true)
  })
})

describe('Chop Zone', () => {
  it('plots a yellow column of 1 while the angle has no value yet', () => {
    const { byName } = run('chopzone')
    expect(byName['chop zone'].values.slice(0, 3)).toEqual([1, 1, 1])
    expect(byName['chop zone'].colors!.slice(0, 3)).toEqual(['#FDD835', '#FDD835', '#FDD835'])
  })
})
