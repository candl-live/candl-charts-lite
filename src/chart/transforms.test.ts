import { describe, expect, it } from 'vitest'
import { PriceScale, TimeScale } from './scales'

const MINUTE = 60_000

describe('price to pixel and back', () => {
  const scale = new PriceScale(10, 400, 100, 200)

  it('puts the top of the range at the top, the bottom at the bottom, and the middle in the middle', () => {
    expect(scale.priceToY(200)).toBeCloseTo(10)
    expect(scale.priceToY(100)).toBeCloseTo(410)
    expect(scale.priceToY(150)).toBeCloseTo(210)
  })

  it('reads a pixel back as the price drawn there', () => {
    for (const price of [100, 123.45, 150, 199.99, 250, 50]) {
      expect(scale.yToPrice(scale.priceToY(price))).toBeCloseTo(price, 9)
    }
    expect(scale.yToPrice(10)).toBeCloseTo(200)
    expect(scale.yToPrice(410)).toBeCloseTo(100)
  })

  it('on a log scale, equal ratios get equal distances and still read back', () => {
    const log = new PriceScale(0, 300, 10, 1000, true)
    expect(log.priceToY(100)).toBeCloseTo(150)
    expect(log.priceToY(10) - log.priceToY(100)).toBeCloseTo(log.priceToY(100) - log.priceToY(1000))
    for (const price of [10, 31.6, 100, 777]) expect(log.yToPrice(log.priceToY(price))).toBeCloseTo(price, 6)
  })

  it('upside down, the high is at the bottom and still reads back', () => {
    const flipped = new PriceScale(0, 200, 0, 100, false, true)
    expect(flipped.priceToY(100)).toBeCloseTo(200)
    expect(flipped.yToPrice(flipped.priceToY(42))).toBeCloseTo(42)
  })
})

describe('time to pixel and back', () => {
  const times = Array.from({ length: 100 }, (_, i) => 1_700_000_000_000 + i * MINUTE)
  const scale = new TimeScale()
  scale.setTimes(times)
  scale.plotWidth = 800
  scale.view = { start: 20, end: 60 }

  it('puts each bar’s time on the middle of its slot', () => {
    const spacing = scale.barSpacing()
    expect(spacing).toBeCloseTo(20)
    expect(scale.timeToX(times[20])).toBeCloseTo(spacing / 2)
    expect(scale.timeToX(times[30])).toBeCloseTo(10.5 * spacing)
  })

  it('reads a pixel back as the time drawn there, inside the bars and past either end', () => {
    for (const time of [times[20], times[45], times[99], times[0], times[99] + 5 * MINUTE, times[0] - 3 * MINUTE]) {
      expect(scale.xToTime(scale.timeToX(time))).toBe(time)
    }
  })

  it('a time between two bars lands between their slots', () => {
    const half = times[40] + MINUTE / 2
    const x = scale.timeToX(half)
    expect(x).toBeGreaterThan(scale.timeToX(times[40]))
    expect(x).toBeLessThan(scale.timeToX(times[41]))
    expect(scale.xToTime(x)).toBe(half)
  })

  it('follows the view as it pans and zooms', () => {
    const panned = new TimeScale()
    panned.setTimes(times)
    panned.plotWidth = 800
    panned.view = { start: 30, end: 50 }
    expect(panned.barSpacing()).toBeCloseTo(40)
    expect(panned.xToTime(panned.timeToX(times[37]))).toBe(times[37])
    expect(panned.timeToX(times[30])).toBeCloseTo(20)
  })
})
