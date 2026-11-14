import { describe, expect, it } from 'vitest'
import { computeTimeTicks, DEFAULT_TIME_STYLE, formatClockTime, formatDate, formatFullTime, formatTimeTickLabel, TimeScale, type TimeStyle } from './scales'
import {
  CITY_ZONES, EXCHANGE_ZONE, LOCAL_ZONE, UTC_CLOCK, UTC_ZONE, clockFor, exchangeTimeZone, fromWallTime, isTimeZoneSetting,
  offsetText, settingClock, timeOfWallInput, timeZoneChoices, timeZoneLabel, wallInputValue,
} from './timezones'

// a chart reads its times on one clock — UTC by default, the
// exchange's, this computer's or one of the 97 listed cities.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const style = (zone: string, more: Partial<TimeStyle> = {}): TimeStyle => ({ ...DEFAULT_TIME_STYLE, clock: clockFor(zone), ...more })

describe('the zone list', () => {
  it('is UTC, Exchange and This computer, then 97 cities by today’s offset', () => {
    expect(CITY_ZONES).toHaveLength(97)
    const choices = timeZoneChoices(Date.UTC(2026, 9, 20, 12))
    expect(choices).toHaveLength(100)
    expect(choices.slice(0, 4).map((choice) => choice.label)).toEqual(['UTC', 'Exchange', 'This computer', '(UTC-10) Honolulu'])
    expect(choices.at(-1)?.label).toBe('(UTC+13:45) Chatham Islands')
    // Daylight saving moves a city along: Los Angeles in October and in January.
    expect(choices.find((choice) => choice.value === 'America/Los_Angeles')?.label).toBe('(UTC-7) Los Angeles')
    expect(timeZoneLabel('America/Los_Angeles', Date.UTC(2026, 0, 15))).toBe('(UTC-8) Los Angeles')
    expect(timeZoneLabel('Atlantic/Azores', Date.UTC(2026, 9, 20))).toBe('(UTC) Azores')
    expect(timeZoneLabel('Asia/Kolkata')).toBe('(UTC+5:30) Kolkata')
  })

  it('knows its settings and nothing else', () => {
    for (const value of [UTC_ZONE, EXCHANGE_ZONE, LOCAL_ZONE, 'Asia/Kolkata', 'Europe/London']) expect(isTimeZoneSetting(value)).toBe(true)
    for (const value of ['Mars/Olympus', '', null, 5, 'UTC+5']) expect(isTimeZoneSetting(value)).toBe(false)
  })

  it('writes offsets as (UTC+5:30) City', () => {
    expect(offsetText(0)).toBe('UTC')
    expect(offsetText(5.5 * HOUR)).toBe('UTC+5:30')
    expect(offsetText(-7 * HOUR)).toBe('UTC-7')
    expect(offsetText(13.75 * HOUR)).toBe('UTC+13:45')
  })
})

describe('a clock', () => {
  it('Kolkata is half an hour off the hour all year', () => {
    const kolkata = clockFor('Asia/Kolkata')
    expect(kolkata.offsetMs(Date.UTC(2026, 0, 1))).toBe(5.5 * HOUR)
    expect(kolkata.offsetMs(Date.UTC(2026, 6, 1))).toBe(5.5 * HOUR)
  })

  it('London moves an hour on the last Sunday of March, at 01:00 UTC', () => {
    const london = clockFor('Europe/London')
    expect(london.offsetMs(Date.UTC(2026, 2, 29, 0, 59))).toBe(0)
    expect(london.offsetMs(Date.UTC(2026, 2, 29, 1, 0))).toBe(HOUR)
    expect(formatFullTime(Date.UTC(2026, 2, 29, 0, 30), HOUR, style('Europe/London'))).toBe("Sun 29 Mar '26  00:30")
    expect(formatFullTime(Date.UTC(2026, 2, 29, 1, 30), HOUR, style('Europe/London'))).toBe("Sun 29 Mar '26  02:30")
  })

  it('New York moves back on the first Sunday of November, at 06:00 UTC', () => {
    const newYork = clockFor('America/New_York')
    expect(newYork.offsetMs(Date.UTC(2026, 10, 1, 5, 59))).toBe(-4 * HOUR)
    expect(newYork.offsetMs(Date.UTC(2026, 10, 1, 6, 0))).toBe(-5 * HOUR)
    // 01:30 comes twice that night.
    expect(formatFullTime(Date.UTC(2026, 10, 1, 5, 30), HOUR, style('America/New_York'))).toBe("Sun 01 Nov '26  01:30")
    expect(formatFullTime(Date.UTC(2026, 10, 1, 6, 30), HOUR, style('America/New_York'))).toBe("Sun 01 Nov '26  01:30")
  })

  it('reads a wall time back to UTC, a skipped one as the hour after', () => {
    const kolkata = clockFor('Asia/Kolkata')
    const time = Date.UTC(2026, 9, 20, 10, 15)
    expect(fromWallTime(kolkata, time + kolkata.offsetMs(time))).toBe(time)
    // 02:30 on 8 Mar 2026 doesn't happen in New York: it reads as 03:30 EDT.
    const newYork = clockFor('America/New_York')
    expect(fromWallTime(newYork, Date.UTC(2026, 2, 8, 2, 30))).toBe(Date.UTC(2026, 2, 8, 7, 30))
  })

  it('writes a time into a date-and-time field on its clock, and reads the field back', () => {
    const kolkata = clockFor('Asia/Kolkata')
    const time = Date.UTC(2099, 10, 11, 17, 25)
    expect(wallInputValue(time, kolkata)).toBe('2099-11-11T22:55')
    expect(wallInputValue(time, UTC_CLOCK)).toBe('2099-11-11T17:25')
    expect(timeOfWallInput('2099-11-11T22:55', kolkata)).toBe(time)
    // New York's skipped hour reads as the hour after, as the axis reads it; what isn't a time is NaN.
    expect(timeOfWallInput('2026-03-08T02:30', clockFor('America/New_York'))).toBe(Date.UTC(2026, 2, 8, 7, 30))
    expect(timeOfWallInput('', kolkata)).toBeNaN()
    expect(timeOfWallInput('soon', kolkata)).toBeNaN()
  })

  it('Exchange reads the market’s exchange; anything unknown reads UTC', () => {
    expect(settingClock(EXCHANGE_ZONE, 'Asia/Tokyo').zone).toBe('Asia/Tokyo')
    expect(settingClock('Europe/Paris', 'Asia/Tokyo').zone).toBe('Europe/Paris')
    expect(settingClock('nowhere', 'Asia/Tokyo')).toBe(UTC_CLOCK)
  })

  it('the clock under the chart reads hours, minutes and seconds', () => {
    const time = Date.UTC(2026, 9, 20, 16, 44, 34)
    expect(formatClockTime(time, clockFor('Asia/Kolkata'), false)).toBe('22:14:34')
    expect(formatClockTime(time, clockFor('Asia/Kolkata'), true)).toBe('10:14:34 PM')
    expect(formatClockTime(time, UTC_CLOCK, false)).toBe('16:44:34')
  })
})

describe('the exchange’s zone', () => {
  it('a listing runs on its exchange’s clock; a plain symbol on the zone given, UTC by default', () => {
    expect(exchangeTimeZone('BTCUSDT')).toBe(UTC_ZONE)
    expect(exchangeTimeZone('AAPL', 'America/New_York')).toBe('America/New_York')
    expect(exchangeTimeZone('VOD:LSE')).toBe('Europe/London')
    expect(exchangeTimeZone('RELIANCE:NSE', 'America/New_York')).toBe('Asia/Kolkata')
    expect(exchangeTimeZone('ABC:NOWHERE')).toBe(UTC_ZONE)
  })
})

describe('times on a chart in a zone', () => {
  function hourly(start: number, hours: number, visible: number): TimeScale {
    const ts = new TimeScale()
    ts.setTimes(Array.from({ length: hours }, (_, i) => start + i * HOUR))
    ts.plotWidth = 1000
    ts.view = { start: hours - visible, end: hours }
    return ts
  }

  it('the time axis marks whole hours and days on the zone’s clock (Kolkata: 18:30 UTC starts a day)', () => {
    // Half-hourly bars, so Kolkata's midnight (18:30 UTC) has a bar.
    const ts = new TimeScale()
    const start = Date.UTC(2026, 9, 3)
    ts.setTimes(Array.from({ length: 48 * 6 }, (_, i) => start + i * 30 * MINUTE))
    ts.plotWidth = 1000
    ts.view = { start: 48 * 2, end: 48 * 6 }
    const kolkata = clockFor('Asia/Kolkata')
    const ticks = computeTimeTicks(ts, kolkata)
    const labels = ticks.map((tick, i) => formatTimeTickLabel(tick.time, i > 0 ? ticks[i - 1].time : null, 30 * MINUTE, { clock: kolkata, hour12: false }))
    // Every tick is on a whole hour of the clock in Kolkata.
    for (const tick of ticks) expect((tick.time + kolkata.offsetMs(tick.time)) % HOUR).toBe(0)
    // A day's label sits on the bar at Kolkata's midnight.
    const days = ticks.filter((_, i) => /^\d+ [A-Z][a-z]{2}$/.test(labels[i]) && i > 0)
    expect(days.length).toBeGreaterThan(0)
    for (const tick of days) expect(new Date(tick.time).getUTCHours() * 60 + new Date(tick.time).getUTCMinutes()).toBe(18 * 60 + 30)
  })

  it('in New York, the same bars read four hours earlier in October', () => {
    const ts = hourly(Date.UTC(2026, 9, 10), 24 * 3, 24)
    const clock = clockFor('America/New_York')
    const ticks = computeTimeTicks(ts, clock)
    for (const tick of ticks) expect((tick.time + clock.offsetMs(tick.time)) % HOUR).toBe(0)
    expect(formatTimeTickLabel(Date.UTC(2026, 9, 12, 14), Date.UTC(2026, 9, 12, 13), HOUR, { clock, hour12: false })).toBe('10:00')
  })

  it('a daily bar keeps its own day, whatever the zone', () => {
    const time = Date.UTC(2026, 9, 8)
    expect(formatFullTime(time, DAY, style('America/Los_Angeles'))).toBe("Thu 08 Oct '26")
    expect(formatFullTime(time, DAY, style('Asia/Tokyo'))).toBe("Thu 08 Oct '26")
    expect(formatTimeTickLabel(time, Date.UTC(2026, 9, 7), DAY, { clock: clockFor('America/Los_Angeles'), hour12: false })).toBe('8')
  })

  it('the date format and the day of the week are the settings’', () => {
    const time = Date.UTC(1997, 8, 29, 14, 5)
    expect(formatFullTime(time, HOUR, style(UTC_ZONE))).toBe("Mon 29 Sep '97  14:05")
    expect(formatFullTime(time, HOUR, style(UTC_ZONE, { dayOfWeek: false, dateFormat: 'yyyy-MM-dd', hour12: true }))).toBe('1997-09-29  2:05 PM')
    const d = new Date(time)
    expect(formatDate(d, "QQ 'yy")).toBe("Q3 '97")
    expect(formatDate(d, 'MMM dd, yyyy')).toBe('Sep 29, 1997')
    expect(formatDate(d, 'MM/dd/yy')).toBe('09/29/97')
    expect(formatDate(d, 'dd-MM-yyyy')).toBe('29-09-1997')
  })
})
