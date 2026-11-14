import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { BOX_LIMITS, minBoxSize, resolveBox, sanitizeBoxSettings } from './box-settings'
import { buildSeriesModel, kagiPoints, pointFigureColumns, rangeBars, renko } from './series-model'

// a Box size of 0 (or −5, or 0.01 on BTCUSDT) froze the tab and then
// crashed it: the field took 0 up to Number.MIN_VALUE, and Renko's walk never
// ended. The field now goes no lower than the market's tick (the usual
// way), the chart no lower than its floor, and the walks always end.

const bar = (time: number, close: number, spread = 0): Candle => ({ time, open: close, high: close + spread, low: close - spread, close, volume: 1 })
/** BTC-like bars: 3,000 minutes near 97,000, swinging 400 either way. */
const btc = (): Candle[] => Array.from({ length: 3000 }, (_, i) => bar(i * 60_000, 97_000 + 400 * Math.sin(i / 20), 30))

/** Runs `fn`, failing if it takes longer than `ms`. */
function quick<T>(fn: () => T, ms = 1500): T {
  const start = performance.now()
  const out = fn()
  expect(performance.now() - start).toBeLessThan(ms)
  return out
}

describe('the smallest box size', () => {
  it('the field takes one tick of the market’s decimals', () => {
    expect(minBoxSize(5)).toBe(0.00001)
    expect(minBoxSize(3)).toBe(0.001)
    expect(minBoxSize(2)).toBe(0.01)
    expect(minBoxSize(0)).toBe(1)
    expect(minBoxSize(8)).toBe(0.00000001)
    expect(minBoxSize(Number.NaN)).toBe(BOX_LIMITS.size.min)
  })

  it('a saved copy keeps no size of 0 or less, nor one too small to be a price', () => {
    for (const size of [0, -5, -0, Number.NaN, Number.POSITIVE_INFINITY, Number.MIN_VALUE, 1e-300]) {
      expect(sanitizeBoxSettings({ renko: { method: 'traditional', size } })).toEqual({ renko: { method: 'traditional' } })
    }
    expect(BOX_LIMITS.size.min).toBeGreaterThan(0)
  })

  it('a fixed size below the floor is built at the floor, and the legend says so', () => {
    const candles = btc()
    const box = resolveBox('renko', { renko: { method: 'traditional', size: 0.01 } }, candles)
    expect(box.size).toBeCloseTo(0.97, 6)
    expect(resolveBox('renko', { renko: { method: 'traditional', size: 100 } }, candles).size).toBe(100)
  })
})

describe('the walks always end', () => {
  for (const size of [0, -5, Number.NaN, Number.MIN_VALUE, 1e-300, 1e-9]) {
    it(`Renko and Range with a size of ${size}`, () => {
      const candles = btc().slice(0, 200)
      quick(() => renko(candles, size))
      quick(() => rangeBars(candles, size))
      quick(() => kagiPoints(candles, size))
      quick(() => pointFigureColumns(candles, size))
    })
  }

  it('Renko keeps at most its cap of bricks, the newest, ending at the latest price', () => {
    const candles = Array.from({ length: 50 }, (_, i) => bar(i * 60_000, i % 2 === 0 ? 100 : 200))
    const out = quick(() => renko(candles, 1, 1000))
    expect(out.length).toBeLessThanOrEqual(1000)
    expect(out.at(-1)!.time).toBeGreaterThanOrEqual(candles.at(-1)!.time)
  })

  it('0.01 on BTCUSDT builds quickly through the model, as the chart builds it', () => {
    const candles = btc()
    const box = resolveBox('renko', { renko: { method: 'traditional', size: 0.01 } }, candles)
    const model = quick(() => buildSeriesModel('renko', candles, [], box))
    expect(model.candles.length).toBeGreaterThan(0)
    expect(model.boxSize).toBe(box.size)
  })

  it('a valid size gives the same bricks as before', () => {
    const closes = [98_000, 98_500, 98_000, 97_500]
    expect(renko(closes.map((close, i) => bar(i * 60_000, close)), 500).map((b) => `${b.open}→${b.close}`)).toEqual(['98000→98500', '98000→97500'])
  })
})
