import { describe, expect, it } from 'vitest'
import { RANGES, addDays, goToClock, goToFields, isIntradayInterval, monthWeeks, rangeInterval, rangeStart, readCustomRange, readGoToTime } from './go-to'
import { UTC_CLOCK, clockFor } from './timezones'

const NEW_YORK = clockFor('America/New_York')
const KOLKATA = clockFor('Asia/Kolkata')
const DAY = 86_400_000

describe('the range buttons', () => {
  it('switch to their intervals, in order, with their names', () => {
    expect(RANGES.map((range) => `${range.id} ${range.interval}`)).toEqual(['1D 1m', '5D 5m', '1M 30m', '3M 1H', '6M 2H', 'YTD 1D', '1Y 1D', '5Y 1W', 'All 1M'])
    expect(RANGES[0].title).toBe('1 day in 1 minute intervals')
    expect(rangeInterval('6M')).toBe('2H')
  })

  it('reach back from now: days by the clock’s hours, months by its calendar', () => {
    const now = Date.UTC(2026, 9, 21, 15, 30)
    expect(rangeStart('1D', now, UTC_CLOCK)).toBe(now - DAY)
    expect(rangeStart('5D', now, UTC_CLOCK)).toBe(now - 5 * DAY)
    expect(rangeStart('1M', now, UTC_CLOCK)).toBe(Date.UTC(2026, 8, 21, 15, 30))
    expect(rangeStart('3M', now, UTC_CLOCK)).toBe(Date.UTC(2026, 6, 21, 15, 30))
    expect(rangeStart('6M', now, UTC_CLOCK)).toBe(Date.UTC(2026, 3, 21, 15, 30))
    expect(rangeStart('1Y', now, UTC_CLOCK)).toBe(Date.UTC(2025, 9, 21, 15, 30))
    expect(rangeStart('5Y', now, UTC_CLOCK)).toBe(Date.UTC(2021, 9, 21, 15, 30))
    expect(rangeStart('All', now, UTC_CLOCK)).toBeNull()
  })

  it('a month back from the 31st is the month’s last day', () => {
    expect(rangeStart('1M', Date.UTC(2026, 2, 31, 9), UTC_CLOCK)).toBe(Date.UTC(2026, 1, 28, 9))
    expect(rangeStart('1M', Date.UTC(2024, 2, 31, 9), UTC_CLOCK)).toBe(Date.UTC(2024, 1, 29, 9))
  })

  it('on an intraday chart, months follow its time zone', () => {
    // 21 Oct 02:00 UTC is still 20 Oct in New York (UTC-4).
    const now = Date.UTC(2026, 9, 21, 2)
    expect(rangeStart('1M', now, NEW_YORK)).toBe(Date.UTC(2026, 8, 20, 22) + 4 * 3_600_000)
  })

  it('YTD starts on 1 January of the clock’s year, even on 1 January itself', () => {
    expect(rangeStart('YTD', Date.UTC(2026, 9, 21, 12), UTC_CLOCK)).toBe(Date.UTC(2026, 0, 1))
    expect(rangeStart('YTD', Date.UTC(2026, 0, 1, 0, 5), UTC_CLOCK)).toBe(Date.UTC(2026, 0, 1))
    // 1 Jan 2026 03:00 UTC is still 31 Dec 2025 in New York: the year there began a year earlier.
    expect(rangeStart('YTD', Date.UTC(2026, 0, 1, 3), NEW_YORK)).toBe(Date.UTC(2025, 0, 1, 5))
  })

  it('dates are each bar’s UTC day from daily bars up, else the chart’s clock', () => {
    expect(goToClock(DAY, NEW_YORK)).toBe(UTC_CLOCK)
    expect(goToClock(7 * DAY, NEW_YORK)).toBe(UTC_CLOCK)
    expect(goToClock(3_600_000, NEW_YORK)).toBe(NEW_YORK)
    expect(isIntradayInterval(4 * 3_600_000)).toBe(true)
    expect(isIntradayInterval(DAY)).toBe(false)
  })
})

describe('the Go to date field', () => {
  it('reads a date and a time on the chart’s clock', () => {
    expect(readGoToTime('2025-03-14', '14:30', UTC_CLOCK)).toEqual({ ok: true, time: Date.UTC(2025, 2, 14, 14, 30) })
    // New York is UTC-4 in summer, UTC-5 in winter; Kolkata UTC+5:30.
    expect(readGoToTime('2025-07-04', '09:30', NEW_YORK)).toEqual({ ok: true, time: Date.UTC(2025, 6, 4, 13, 30) })
    expect(readGoToTime('2025-01-10', '09:30', NEW_YORK)).toEqual({ ok: true, time: Date.UTC(2025, 0, 10, 14, 30) })
    expect(readGoToTime('2025-03-14', '05:30', KOLKATA)).toEqual({ ok: true, time: Date.UTC(2025, 2, 14) })
  })

  it('no time is midnight, and single figures are fine', () => {
    expect(readGoToTime('2025-3-4', '', UTC_CLOCK)).toEqual({ ok: true, time: Date.UTC(2025, 2, 4) })
    expect(readGoToTime(' 2025-03-04 ', '9:05', UTC_CLOCK)).toEqual({ ok: true, time: Date.UTC(2025, 2, 4, 9, 5) })
  })

  it('says what’s wrong, and in which field', () => {
    expect(readGoToTime('', '', UTC_CLOCK)).toEqual({ ok: false, error: 'Pick a date.', field: 'date' })
    expect(readGoToTime('14/03/2025', '', UTC_CLOCK)).toEqual({ ok: false, error: 'Write the date as year, month and day: 2025-03-14.', field: 'date' })
    expect(readGoToTime('2025-02-30', '', UTC_CLOCK)).toEqual({ ok: false, error: 'That date doesn’t exist.', field: 'date' })
    expect(readGoToTime('1969-12-31', '', UTC_CLOCK)).toEqual({ ok: false, error: 'Pick a date from 1970 on.', field: 'date' })
    expect(readGoToTime('2025-03-14', '2pm', UTC_CLOCK)).toEqual({ ok: false, error: 'Write the time as hours and minutes: 14:30.', field: 'time' })
    expect(readGoToTime('2025-03-14', '24:00', UTC_CLOCK)).toEqual({ ok: false, error: 'That time doesn’t exist.', field: 'time' })
  })

  it('a custom range needs its end after its start, and says which end is wrong', () => {
    const at = (date: string, time = '') => ({ date, time })
    expect(readCustomRange(at('2025-03-01'), at('2025-03-14'), UTC_CLOCK)).toEqual({ ok: true, from: Date.UTC(2025, 2, 1), to: Date.UTC(2025, 2, 14) })
    expect(readCustomRange(at('2025-03-14'), at('2025-03-01'), UTC_CLOCK)).toEqual({ ok: false, error: 'The end has to come after the start.', end: 'to', field: 'date' })
    expect(readCustomRange(at('2025-03-14', '25:00'), at('2025-03-20'), UTC_CLOCK)).toMatchObject({ ok: false, end: 'from', field: 'time' })
    expect(readCustomRange(at('2025-03-14'), at(''), UTC_CLOCK)).toMatchObject({ ok: false, end: 'to', field: 'date' })
  })

  it('writes a time back as the fields show it', () => {
    expect(goToFields(Date.UTC(2025, 6, 4, 13, 30), NEW_YORK)).toEqual({ date: '2025-07-04', time: '09:30' })
    expect(goToFields(Date.UTC(2025, 2, 13, 20), KOLKATA)).toEqual({ date: '2025-03-14', time: '01:30' })
  })
})

describe('the Go to calendar', () => {
  it('lays a month out from Monday, blank outside it', () => {
    // 1 October 2026 is a Thursday; the 31st a Saturday.
    const weeks = monthWeeks(2026, 9)
    expect(weeks).toHaveLength(5)
    expect(weeks[0]).toEqual([null, null, null, '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'])
    expect(weeks[4]).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', null])
    // February 2027 starts on a Monday and fills four weeks exactly.
    expect(monthWeeks(2027, 1)).toHaveLength(4)
    expect(monthWeeks(2027, 1)[0][0]).toBe('2027-02-01')
  })

  it('moves by days across months and years', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2024-02-22', 7)).toBe('2024-02-29')
  })
})
