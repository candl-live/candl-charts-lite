import { describe, expect, it } from 'vitest'
import { formatIndexed, indexedTicks, PriceScale } from './scales'
import { sanitizePriceScale } from './price-scale-state'

// the price axis's menu: Indexed to 100, Invert scale, and a chart's
// price scale as it's kept.

describe('Invert scale', () => {
  it('puts higher prices lower down, and reads them back', () => {
    const upright = new PriceScale(0, 400, 100, 200)
    const inverted = new PriceScale(0, 400, 100, 200, false, true)
    expect(upright.priceToY(200)).toBe(0)
    expect(inverted.priceToY(200)).toBe(400)
    expect(inverted.priceToY(150)).toBe(200)
    for (const price of [100, 123.45, 199]) expect(inverted.yToPrice(inverted.priceToY(price))).toBeCloseTo(price, 9)
    // On a log scale too.
    const log = new PriceScale(0, 400, 10, 1000, true, true)
    expect(log.priceToY(1000)).toBe(400)
    expect(log.priceToY(100)).toBeCloseTo(200, 9)
    expect(log.yToPrice(log.priceToY(55))).toBeCloseTo(55, 9)
  })

  it('keeps its ticks inside the scale', () => {
    const inverted = new PriceScale(0, 400, 100, 200, false, true)
    const ticks = inverted.ticks()
    expect(ticks.length).toBeGreaterThan(3)
    for (const tick of ticks) expect(inverted.priceToY(tick)).toBeGreaterThanOrEqual(8)
  })
})

describe('Indexed to 100', () => {
  it('the first bar on screen is 100; a bar 5% up reads 105', () => {
    expect(formatIndexed(200, 200)).toBe('100.00')
    expect(formatIndexed(210, 200)).toBe('105.00')
    expect(formatIndexed(190, 200)).toBe('95.00')
  })

  it('ticks fall on round index values', () => {
    const scale = new PriceScale(0, 400, 180, 220)
    const ticks = indexedTicks(scale, 200)
    expect(ticks.length).toBeGreaterThan(2)
    for (const tick of ticks) {
      const index = (tick / 200) * 100
      expect(Math.abs(index - Math.round(index * 2) / 2)).toBeLessThan(1e-9)
    }
    expect(ticks.map((tick) => formatIndexed(tick, 200))).toContain('100.00')
  })
})

describe('a chart’s kept price scale', () => {
  it('keeps only what isn’t the default, and only what’s valid', () => {
    expect(sanitizePriceScale({ mode: 'regular' })).toBeUndefined()
    expect(sanitizePriceScale(null)).toBeUndefined()
    expect(sanitizePriceScale({ mode: 'indexed', inverted: true, frozen: { min: 1, max: 2 }, lockRatio: 0.5, mainOnly: true })).toEqual({ mode: 'indexed', inverted: true, frozen: { min: 1, max: 2 }, lockRatio: 0.5, mainOnly: true })
    expect(sanitizePriceScale({ mode: 'sideways', inverted: 'yes', frozen: { min: 3, max: 2 }, lockRatio: -1 })).toBeUndefined()
  })

})
