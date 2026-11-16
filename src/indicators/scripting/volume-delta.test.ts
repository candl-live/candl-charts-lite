import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { boxedOutputs } from '../__fixtures__/series'

// The volume-delta family (Net Volume, Volume Delta, Up/Down Volume, CVD)
// follows the usual ta library: each bar's volume is up or down by its
// candle (close vs open, then close vs previous close, else the previous
// bar's side), or split by taker buy volume where the feed has it. CVD sums
// the deltas and restarts each anchor period; TWAP restarts the same way.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 28, 22) // 22:00 UTC, two bars before midnight

type Row = [open: number, close: number, volume: number, buyVolume?: number]

function bars(rows: Row[], start = T0, step = HOUR): Candle[] {
  return rows.map(([open, close, volume, buyVolume], index) => ({
    time: start + index * step,
    open,
    high: Math.max(open, close),
    low: Math.min(open, close),
    close,
    volume,
    ...(buyVolume === undefined ? {} : { buyVolume }),
  }))
}

function run(id: string, candles: Candle[], params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  const outputs = boxedOutputs(def.compute(candles, { ...defaultParams(def), ...params }))
  return Object.fromEntries(outputs.map((output) => [output.name, output]))
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((entry) => entry.key === key)!.options!.find((entry) => entry.label === label)!.value

describe('volume delta family', () => {
  // up candle, down candle, doji above the previous close, doji at the same close (keeps "up").
  const candles = bars([[10, 11, 5], [11, 10, 3], [10, 12, 2], [12, 12, 4]])
  candles[2] = { ...candles[2], open: 12 } // a doji that closed above the previous close

  it('net volume signs each bar by its candle, then by close vs previous close, else the last side', () => {
    expect(run('netvolume', candles)['net volume'].values).toEqual([5, -3, 2, 4])
  })

  it('up/down volume splits the same way; volume delta is their sum', () => {
    const out = run('updownvolume', candles)
    expect(out['up volume'].values).toEqual([5, 0, 2, 4])
    expect(out['down volume'].values).toEqual([0, -3, 0, 0])
    expect(run('volumedelta', candles)['volume delta'].values).toEqual([5, -3, 2, 4])
  })

  it('uses taker buy volume where the feed has it, unless asked for the candle rule', () => {
    const withBuy = bars([[10, 11, 10, 4], [11, 10, 10]])
    expect(run('netvolume', withBuy)['net volume'].values).toEqual([-2, -10])
    expect(run('netvolume', withBuy, { deltaFrom: option('netvolume', 'deltaFrom', 'Candle direction') })['net volume'].values).toEqual([10, -10])
    expect(run('netvolume', withBuy, { deltaFrom: option('netvolume', 'deltaFrom', 'Taker buy volume') })['net volume'].values).toEqual([-2, null])
  })

  it('CVD restarts at 0 on the first bar of each UTC day and colours by the bar\'s change', () => {
    // 22:00, 23:00, then 00:00 and 01:00 the next day.
    const cvd = run('cvd', candles).cvd
    expect(cvd.values).toEqual([5, 2, 2, 6])
    expect(cvd.colors).toEqual(['#089981', '#F23645', '#089981', '#089981'])
  })

  it('CVD with a 1-hour anchor is each bar\'s own delta', () => {
    expect(run('cvd', candles, { anchor: option('cvd', 'anchor', '1 hour') }).cvd.values).toEqual([5, -3, 2, 4])
  })
})

describe('TWAP', () => {
  it('averages the source since the start of the anchor period', () => {
    const candles = bars([[100, 100, 1], [110, 110, 1], [200, 200, 1], [210, 210, 1]])
    expect(run('twap', candles).twap.values).toEqual([100, 105, 200, 205])
    expect(run('twap', candles, { anchor: option('twap', 'anchor', '1 month') }).twap.values).toEqual([100, 105, 410 / 3, 155])
    expect(run('twap', candles, { anchor: option('twap', 'anchor', '2 hours') }).twap.values).toEqual([100, 105, 200, 205])
    expect(run('twap', candles, { anchor: option('twap', 'anchor', '1 hour') }).twap.values).toEqual([100, 110, 200, 210])
  })
})
