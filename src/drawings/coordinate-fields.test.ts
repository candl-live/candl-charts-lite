import { describe, expect, it } from 'vitest'
import { clockFor } from '../chart/timezones'
import { coordinatesInUtc, parseTimeField, timeFieldMarkup, timeFieldValue } from './coordinate-fields'

describe('coordinate fields', () => {
  it('dates daily bars and up by their UTC day, intraday on the chart’s clock', () => {
    expect(coordinatesInUtc(86_400_000)).toBe(true)
    expect(coordinatesInUtc(7 * 86_400_000)).toBe(true)
    expect(coordinatesInUtc(3_600_000)).toBe(false)
  })

  it('shows a time to the minute, and reads it back', () => {
    const time = Date.UTC(2026, 9, 8, 20, 0, 0)
    expect(timeFieldValue(time, true)).toBe('2026-10-08')
    expect(parseTimeField('2026-10-08', true)).toBe(Date.UTC(2026, 9, 8))
    // UTC unless the chart reads another zone.
    const late = Date.UTC(2026, 9, 8, 20, 5, 42)
    expect(timeFieldValue(late, false)).toBe('2026-10-08T20:05')
    expect(parseTimeField('2026-10-08T20:05', false)).toBe(Date.UTC(2026, 9, 8, 20, 5))
    expect(parseTimeField('2026-10-08T20:05:09', false)).toBe(Date.UTC(2026, 9, 8, 20, 5, 9))
  })

  it('writes and reads intraday times on the chart’s zone (Kolkata: half past five ahead)', () => {
    const kolkata = clockFor('Asia/Kolkata')
    const time = Date.UTC(2026, 9, 8, 20, 5)
    expect(timeFieldValue(time, false, kolkata)).toBe('2026-10-09T01:35')
    expect(parseTimeField('2026-10-09T01:35', false, kolkata)).toBe(time)
    // A daily bar's date stays its own, whatever the zone.
    expect(timeFieldValue(Date.UTC(2026, 9, 8), true, kolkata)).toBe('2026-10-08')
  })

  it('refuses what isn’t a date between 1970 and 2100', () => {
    expect(parseTimeField('', false)).toBeNull()
    expect(parseTimeField('8 Oct 20:00', false)).toBeNull()
    expect(parseTimeField('1969-12-31', true)).toBeNull()
    expect(parseTimeField('2101-01-01T00:00', false)).toBeNull()
    expect(parseTimeField('275760-09-13', true)).toBeNull()
  })

  it('makes a date field from daily bars up, a date-and-time field below', () => {
    expect(timeFieldMarkup(0, Date.UTC(2026, 9, 8), true)).toContain('type="date"')
    expect(timeFieldMarkup(0, Date.UTC(2026, 9, 8), true)).toContain('aria-label="Point 1 date (UTC)"')
    expect(timeFieldMarkup(1, Date.UTC(2026, 9, 8), false)).toContain('type="datetime-local"')
    expect(timeFieldMarkup(1, Date.UTC(2026, 9, 8), false)).toContain('aria-label="Point 2 time"')
  })
})
