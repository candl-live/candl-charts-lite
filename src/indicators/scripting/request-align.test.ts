import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { alignByClose, fieldValue } from './request-align'

// Another series on the chart's bars, as request() reads it: a value counts from the moment its bar
// closed, so nothing a script reads is from the future (ported with its tests from the classic engine).

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Bars with a distinct close each, so a forward fill can be seen. */
function bars(times: number[], closes: number[]): Candle[] {
  return times.map((time, i) => ({ time, open: closes[i]!, high: closes[i]! + 1, low: closes[i]! - 1, close: closes[i]!, volume: 1 }))
}
const asNull = (series: Float64Array): Array<number | null> => Array.from(series, (value) => (Number.isNaN(value) ? null : value))

describe('alignByClose: causal forward fill, no look ahead', () => {
  it('a higher time frame: a day’s value is hidden until the day has closed', () => {
    const chart = Array.from({ length: 48 }, (_, i) => i * HOUR) // two days of hours
    const out = asNull(alignByClose(chart, HOUR, bars([0, DAY], [100, 200]), DAY, 'close'))
    expect(out[0]).toBeNull()
    expect(out[22]).toBeNull() // hour 22 closes at 23:00, inside the first day
    expect(out[23]).toBe(100) // the hour that closes with the day sees it
    expect(out[24]).toBe(100)
    expect(out[46]).toBe(100) // the second day isn't done yet
    expect(out[47]).toBe(200)
    expect(out.slice(0, 47).every((value) => value !== 200)).toBe(true)
  })

  it('a lower time frame: a day’s bar shows the last hour that closed by its close', () => {
    const hours = Array.from({ length: 30 }, (_, i) => i * HOUR)
    const out = asNull(alignByClose([0, DAY], DAY, bars(hours, hours.map((_, i) => i)), HOUR, 'close'))
    expect(out[0]).toBe(23)
    expect(out[1]).toBeGreaterThanOrEqual(23)
  })

  it('leaves the bars before the first closed one without a value', () => {
    const chart = [0, MINUTE, 2 * MINUTE, 3 * MINUTE]
    expect(asNull(alignByClose(chart, MINUTE, bars([2 * MINUTE], [50]), MINUTE, 'close'))).toEqual([null, null, 50, 50])
  })

  it('the same market and time frame lines up one to one, with no lag', () => {
    expect(asNull(alignByClose([0, MINUTE, 2 * MINUTE], MINUTE, bars([0, MINUTE, 2 * MINUTE], [10, 20, 30]), MINUTE, 'close'))).toEqual([10, 20, 30])
  })

  it('a month ends where the next one begins, not after thirty days', () => {
    // January has 31 days. Its bar closes when February's opens, so the chart's day that closes at that instant sees it.
    const january = Date.UTC(2026, 0, 1)
    const february = Date.UTC(2026, 1, 1)
    const chart = [february - 2 * DAY, february - DAY, february, february + 10 * DAY]
    const out = asNull(alignByClose(chart, DAY, bars([january, february], [1, 2]), 30 * DAY, 'close'))
    expect(out).toEqual([null, 1, 1, 1])
  })

  it('has nothing to fill from when there are no bars of the other series', () => {
    expect(asNull(alignByClose([0, MINUTE], MINUTE, [], MINUTE, 'close'))).toEqual([null, null])
    expect(alignByClose([], MINUTE, bars([0], [1]), MINUTE, 'close')).toHaveLength(0)
  })

  it('reads the field asked for', () => {
    const bar: Candle = { time: 0, open: 10, high: 14, low: 8, close: 12, volume: 5 }
    expect([fieldValue(bar, 'open'), fieldValue(bar, 'high'), fieldValue(bar, 'low'), fieldValue(bar, 'close'), fieldValue(bar, 'volume')]).toEqual([10, 14, 8, 12, 5])
    expect([fieldValue(bar, 'hl2'), fieldValue(bar, 'hlc3'), fieldValue(bar, 'ohlc4')]).toEqual([11, (14 + 8 + 12) / 3, (10 + 14 + 8 + 12) / 4])
  })
})
