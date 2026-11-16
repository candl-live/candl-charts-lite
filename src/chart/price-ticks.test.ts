import { describe, expect, it } from 'vitest'
import { MAX_PRICE_TICKS, PriceScale, indexedTicks, percentTicks } from './scales'

// The price ticks are counted out, so no range of prices can keep the loop
// that makes them running.

describe('price ticks on ranges that used to spin', () => {
  it('end on prices near 1e17 a few apart, where a count no longer goes up by one', () => {
    // Bars at 1e17, 1e17 + 16 and 1e17 + 32.
    const scale = new PriceScale(0, 400, 1e17, 1e17 + 32)
    const started = performance.now()
    const ticks = scale.ticks(0.01)
    expect(performance.now() - started).toBeLessThan(200)
    expect(ticks.length).toBeLessThanOrEqual(MAX_PRICE_TICKS)
    // Each price shows once, in order.
    expect(new Set(ticks).size).toBe(ticks.length)
    expect([...ticks].sort((a, b) => a - b)).toEqual(ticks)
    for (const tick of ticks) expect(tick).toBeGreaterThanOrEqual(1e17)
  })

  it('end on the percent and indexed scales of the same prices', () => {
    const scale = new PriceScale(0, 400, 1e17, 1e17 + 32)
    expect(percentTicks(scale, 1e17).length).toBeLessThanOrEqual(MAX_PRICE_TICKS)
    expect(indexedTicks(scale, 1e17).length).toBeLessThanOrEqual(MAX_PRICE_TICKS)
  })

  it('end on a range with no end, one that is not a number, and a step far finer than the range', () => {
    for (const [min, max] of [[0, Infinity], [-Infinity, 0], [-1.5e308, 1.5e308], [NaN, 1], [0, NaN], [1e300, 1.0000001e300]]) {
      const ticks = new PriceScale(0, 400, min, max).ticks(1e-8)
      expect(ticks.length).toBeLessThanOrEqual(MAX_PRICE_TICKS)
    }
    // A step the caller forces far below the range: still counted out.
    expect(new PriceScale(0, 1e9, 0, 1e12).ticks(0, 1e-6).length).toBeLessThanOrEqual(MAX_PRICE_TICKS)
  })

  it('are the same round prices as ever on an everyday range', () => {
    expect(new PriceScale(0, 400, 100, 200).ticks()).toEqual([120, 140, 160, 180])
    expect(new PriceScale(0, 400, -0.3, 0.3).ticks(0.01)).toEqual([-0.2, -0.1, 0, 0.1, 0.2])
    expect(new PriceScale(0, 300, 64_000, 65_000).ticks(0.01)).toEqual([64_200, 64_400, 64_600, 64_800])
  })
})
