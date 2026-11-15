import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { boxDrawing, boxToolChecks, renderTexts } from './box-tool-test-support'
import { cachedSigmaTapeStats, ordinal, sigmaLine, sigmaTapeTool } from './sigma-tape'
import { averageTrueRange, barMoveStats, SIGMA_MOVES, sigmaTapeStats } from './smart-math'
import { candles, renderContext, times } from './test-support'

// Candle 20 closes at 299 and candle 25 at 294: a 5-bar move of −5, −1.672%.
const FROM = { time: times[20], price: 299 }
const TO = { time: times[25], price: 294 }

describe('sigma tape', () => {
  boxToolChecks(sigmaTapeTool)

  it('reads the move, its bars and time, and how big it is for this chart', () => {
    expect(renderTexts(sigmaTapeTool, boxDrawing(sigmaTapeTool, FROM, TO))).toEqual([
      '−5.00 (−1.67%)',
      '5 bars, 5h',
      '−0.58σ · 0.3× ATR · 46th %ile',
    ])
  })

  it('leaves the σ line off when the history is too short to rank the move', () => {
    // 12 bars: only 28 moves of 12 bars in 40 candles, and no 14-bar ATR at candle 12.
    const short = boxDrawing(sigmaTapeTool, { time: times[0], price: 283 }, { time: times[12], price: 290 })
    expect(renderTexts(sigmaTapeTool, short)).toEqual(['+7.00 (+2.47%)', '12 bars, 12h'])
  })

  it('takes the ATR indicator\'s value (RMA 14) at the later end', () => {
    // Wilder's average, as the ATR indicator: the first bar's true range is high − low,
    // the mean of the first 14 seeds it, then each bar moves it 1/14 of the way.
    const ranges = candles.map((candle, index) => index === 0
      ? candle.high - candle.low
      : Math.max(candle.high - candle.low, Math.abs(candle.high - candles[index - 1].close), Math.abs(candle.low - candles[index - 1].close)))
    let expected = ranges.slice(0, 14).reduce((sum, range) => sum + range, 0) / 14
    for (let index = 14; index <= 25; index += 1) expected += (ranges[index] - expected) / 14
    expect(averageTrueRange(candles, 25)).toBeCloseTo(expected, 10)
    expect(averageTrueRange(candles, 13)).not.toBeNull()
    expect(averageTrueRange(candles, 12)).toBeNull()
    expect(sigmaTapeStats(candles, TO, FROM).atrs).toBeCloseTo(5 / expected, 10)
  })

  it('measures σ over the latest moves only, so loading older bars changes nothing', () => {
    const series = (count: number, seed: number): Candle[] => Array.from({ length: count }, (_, index) => {
      const close = 100 + 10 * Math.sin(index * 0.7 + seed) + 3 * Math.cos(index * 1.3)
      return { time: index * 3_600_000, open: close, high: close + 1, low: close - 1, close, volume: 1 }
    })
    const recent = series(SIGMA_MOVES + 5, 0)
    const older = series(500, 2).map((candle, index) => ({ ...candle, time: (index - 500) * 3_600_000 }))
    expect(barMoveStats([...older, ...recent], 5, 1)).toEqual(barMoveStats(recent, 5, 1))
  })

  it('ranks the move among every move over as many bars', () => {
    // Two-pass σ of the 35 five-bar close-to-close moves in percent, and the
    // 16 of them no bigger than 1.672%.
    const moves = Array.from({ length: 35 }, (_, index) => (candles[index + 5].close / candles[index].close - 1) * 100)
    const mean = moves.reduce((sum, move) => sum + move, 0) / moves.length
    const sigma = Math.sqrt(moves.reduce((sum, move) => sum + (move - mean) ** 2, 0) / moves.length)
    expect(sigma).toBeCloseTo(2.876222, 5)
    const stats = barMoveStats(candles, 5, -500 / 299)
    expect(stats?.sigma).toBeCloseTo(sigma, 10)
    expect(stats?.percentile).toBe(Math.round((100 * 16) / 35))
    const tape = sigmaTapeStats(candles, FROM, TO)
    expect(tape).toMatchObject({ bars: 5, percentile: 46 })
    expect(tape.percent).toBeCloseTo(-500 / 299, 10)
    expect(tape.sigmas).toBeCloseTo(-500 / 299 / sigma, 10)
    expect(barMoveStats(candles, 12, 1)).toBeNull()
  })

  it('prints its σ line and ordinals', () => {
    expect(sigmaLine({ bars: 1, percent: 1, sigmas: 2, atrs: null, percentile: null })).toBe('+2.00σ')
    expect(sigmaLine({ bars: 1, percent: 1, sigmas: null, atrs: null, percentile: null })).toBeNull()
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 87, 100].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '87th', '100th'])
  })

  it('ranks the move once, until its ends or the candles change', () => {
    const drawing = boxDrawing(sigmaTapeTool, FROM, TO)
    const first = cachedSigmaTapeStats(drawing, candles)
    expect(cachedSigmaTapeStats(drawing, candles)).toBe(first)
    renderTexts(sigmaTapeTool, drawing, renderContext())
    expect(cachedSigmaTapeStats(drawing, candles)).toBe(first)
    // A new candle, then the newest one ticking.
    const next: Candle = { ...candles[39], time: times[39] + 3_600_000, close: 303 }
    const grown = cachedSigmaTapeStats(drawing, [...candles, next])
    expect(grown).not.toBe(first)
    expect(cachedSigmaTapeStats(drawing, [...candles, next])).toBe(grown)
    expect(cachedSigmaTapeStats(drawing, [...candles, { ...next, close: 304 }])).not.toBe(grown)
    // A moved end.
    drawing.b = { ...TO, price: 290 }
    expect(cachedSigmaTapeStats(drawing, candles)).not.toBe(first)
  })
})
