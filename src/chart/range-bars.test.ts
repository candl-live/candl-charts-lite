import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { rangeBars } from './series-model'

const candle = (minute: number, open: number, high: number, low: number, close: number, volume = 10): Candle => ({ time: minute * 60_000, open, high, low, close, volume })

describe('range bars', () => {
  it('every finished bar spans exactly the size, and the next opens where it closed', () => {
    const candles = [candle(0, 100, 103.5, 99.2, 103), candle(1, 103, 103.4, 97.1, 98), candle(2, 98, 104.9, 97.5, 104.2), candle(3, 104.2, 104.6, 101.3, 102)]
    const bars = rangeBars(candles, 2)
    const finished = bars.slice(0, -1)
    expect(finished.length).toBeGreaterThan(4)
    for (const bar of finished) expect(bar.high - bar.low).toBeCloseTo(2, 9)
    for (let index = 1; index < bars.length; index += 1) expect(bars[index].open).toBeCloseTo(bars[index - 1].close, 9)
    // The forming bar is short of the size.
    expect(bars[bars.length - 1].high - bars[bars.length - 1].low).toBeLessThan(2)
  })

  it('a steady rise makes one bar per size, each closing at its high', () => {
    const bars = rangeBars([candle(0, 100, 110, 100, 110)], 2)
    expect(bars.slice(0, -1).map((bar) => [bar.open, bar.close])).toEqual([[100, 102], [102, 104], [104, 106], [106, 108], [108, 110]])
    expect(new Set(bars.map((bar) => bar.time)).size).toBe(bars.length)
  })

  it('a falling candle is walked high first, then low', () => {
    // Open 100, up to 101, down to 96, close 97: with size 2 the first bar runs 99..101 and closes at 99.
    const bars = rangeBars([candle(0, 100, 101, 96, 97)], 2)
    expect(bars[0]).toMatchObject({ open: 100, high: 101, low: 99, close: 99 })
  })

  it('keeps the volume: shared out by the distance travelled in each bar', () => {
    const candles = [candle(0, 100, 106, 99, 105, 30), candle(1, 105, 105.5, 101, 102, 12)]
    const bars = rangeBars(candles, 1.5)
    const total = bars.reduce((sum, bar) => sum + bar.volume, 0)
    expect(total).toBeCloseTo(42, 9)
  })

  it('past the bar cap keeps the newest bars and finishes, instead of looping forever', () => {
    // A steady rise of 100 with size 1 makes 100 bars; capped at 10 it keeps
    // the last 10 (190..200) and the forming bar at 200.
    const bars = rangeBars([candle(0, 100, 200, 100, 200)], 1, 10)
    expect(bars).toHaveLength(11)
    expect(bars.slice(0, -1).map((bar) => bar.open)).toEqual([190, 191, 192, 193, 194, 195, 196, 197, 198, 199])
    expect(bars.at(-1)).toMatchObject({ open: 200, close: 200 })
  })

  it('a wild run over the cap still ends at the latest price', () => {
    const candles = []
    let close = 82_450
    for (let i = 0; i < 600; i += 1) {
      const open = close
      close = open + (i % 2 ? -300 : 300)
      candles.push(candle(i, open, Math.max(open, close) + 150, Math.min(open, close) - 150, close))
    }
    const started = performance.now()
    const bars = rangeBars(candles, 1, 50_000)
    expect(bars).toHaveLength(50_001)
    expect(bars.at(-1)?.close).toBe(close)
    expect(performance.now() - started).toBeLessThan(2_000)
  })
})
