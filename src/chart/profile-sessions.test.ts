import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { placeOf } from '../core/candle-place'
import { groupSessions } from './profile'

// Sessions are the days of the New York clock (the months, for daily bars and
// longer), worked out from the zone's offset and not by formatting each bar.

const HOUR = 3_600_000
const DAY = 24 * HOUR
const NEW_YORK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
const bar = (time: number): Candle => ({ time, open: 1, high: 2, low: 0, close: 1, volume: 1 })

/** The session a time is in, read off the calendar the slow way. */
function calendarKey(time: number, monthly: boolean): string {
  const parts = NEW_YORK.formatToParts(time)
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? ''
  return monthly ? `${get('year')}-${get('month')}` : `${get('year')}-${get('month')}-${get('day')}`
}

function expected(candles: Candle[], from: number, to: number, monthly: boolean): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = []
  let start = from
  while (start > 0 && calendarKey(candles[start - 1].time, monthly) === calendarKey(candles[from].time, monthly)) start -= 1
  for (let index = from + 1; index <= to; index += 1) {
    if (calendarKey(candles[index].time, monthly) !== calendarKey(candles[index - 1].time, monthly)) {
      out.push({ from: start, to: index - 1 })
      start = index
    }
  }
  out.push({ from: start, to })
  return out
}

describe('sessions', () => {
  it('break where the New York day does, across both clock changes of a year', () => {
    // Hourly bars from late February to late November 2026: the clocks go forward on 8 March and back on 1 November.
    const start = Date.UTC(2026, 1, 20)
    const candles = Array.from({ length: 280 * 24 }, (_, i) => bar(start + i * HOUR))
    for (const [from, to] of [[0, candles.length - 1], [17, 900], [placeOf(candles, Date.UTC(2026, 2, 7)), placeOf(candles, Date.UTC(2026, 2, 10))], [placeOf(candles, Date.UTC(2026, 9, 30)), placeOf(candles, Date.UTC(2026, 10, 3))]]) {
      expect(groupSessions(candles, from, to, HOUR)).toEqual(expected(candles, from, to, false))
    }
  })

  it('are months for daily bars', () => {
    const start = Date.UTC(2025, 10, 3)
    const candles = Array.from({ length: 200 }, (_, i) => bar(start + i * DAY))
    expect(groupSessions(candles, 0, candles.length - 1, DAY)).toEqual(expected(candles, 0, candles.length - 1, true))
    expect(groupSessions(candles, 40, 120, DAY)).toEqual(expected(candles, 40, 120, true))
  })

  it('are none for an empty range', () => {
    expect(groupSessions([bar(0)], 1, 0, HOUR)).toEqual([])
  })
})
