/**
 * Go to and the range buttons. A range shows
 * that much history up to now, on the interval that suits it; Go to reads a
 * date (and, intraday, a time) or a custom range in the chart's time zone,
 * and from daily bars up in each bar's own UTC day, as the time axis dates them.
 */
import { UTC_CLOCK, fromWallTime, type ZoneClock } from './timezones'

export type RangeId = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'All'

/** Each range button, in its order, with the interval it switches to and its full name. */
export const RANGES: ReadonlyArray<{ id: RangeId; interval: string; title: string }> = [
  { id: '1D', interval: '1m', title: '1 day in 1 minute intervals' },
  { id: '5D', interval: '5m', title: '5 days in 5 minute intervals' },
  { id: '1M', interval: '30m', title: '1 month in 30 minute intervals' },
  { id: '3M', interval: '1H', title: '3 months in 1 hour intervals' },
  { id: '6M', interval: '2H', title: '6 months in 2 hour intervals' },
  { id: 'YTD', interval: '1D', title: 'Year to date in 1 day intervals' },
  { id: '1Y', interval: '1D', title: '1 year in 1 day intervals' },
  { id: '5Y', interval: '1W', title: '5 years in 1 week intervals' },
  { id: 'All', interval: '1M', title: 'All data in 1 month intervals' },
]

export function isRangeId(value: unknown): value is RangeId {
  return RANGES.some((range) => range.id === value)
}

/** The interval a range button switches to. */
export function rangeInterval(id: RangeId): string {
  return RANGES.find((range) => range.id === id)!.interval
}

const DAY_MS = 86_400_000

/** Bars shorter than a day: Go to asks for a time as well as a date. */
export const isIntradayInterval = (intervalMs: number): boolean => intervalMs < DAY_MS

/** The clock dates are read on: the chart's own, but from daily bars up each bar's UTC day, as on the time axis. */
export function goToClock(intervalMs: number, clock: ZoneClock): ZoneClock {
  return intervalMs >= DAY_MS ? UTC_CLOCK : clock
}

/** A wall time (the clock's reading, as if UTC) moved back whole calendar months, the day kept where the month has it. */
function monthsBack(wall: number, months: number): number {
  const date = new Date(wall)
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1, date.getUTCHours(), date.getUTCMinutes()))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay))
  return target.getTime()
}

/** The time a range starts from at `now` on the chart's clock (null: all of it). */
export function rangeStart(id: RangeId, now: number, clock: ZoneClock): number | null {
  if (id === 'All') return null
  if (id === '1D') return now - DAY_MS
  if (id === '5D') return now - 5 * DAY_MS
  const wall = now + clock.offsetMs(now)
  if (id === 'YTD') return fromWallTime(clock, Date.UTC(new Date(wall).getUTCFullYear(), 0, 1))
  const months = id === '1M' ? 1 : id === '3M' ? 3 : id === '6M' ? 6 : id === '1Y' ? 12 : 60
  return fromWallTime(clock, monthsBack(wall, months))
}

/** Which of a date's two fields a mistake is in. */
export type GoToField = 'date' | 'time'

export type GoToResult = { ok: true; time: number } | { ok: false; error: string; field: GoToField }

/** A date field's "YYYY-MM-DD" and a time field's "HH:MM" (empty: midnight), read on the chart's clock. */
export function readGoToTime(date: string, time: string, clock: ZoneClock): GoToResult {
  if (date.trim() === '') return { ok: false, error: 'Pick a date.', field: 'date' }
  const day = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date.trim())
  if (!day) return { ok: false, error: 'Write the date as year, month and day: 2025-03-14.', field: 'date' }
  const clockTime = time.trim() === '' ? ['', '0', '0'] : /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!clockTime) return { ok: false, error: 'Write the time as hours and minutes: 14:30.', field: 'time' }
  const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])]
  const [hours, minutes] = [Number(clockTime[1]), Number(clockTime[2])]
  if (hours > 23 || minutes > 59) return { ok: false, error: 'That time doesn’t exist.', field: 'time' }
  if (year < 1970) return { ok: false, error: 'Pick a date from 1970 on.', field: 'date' }
  const wall = Date.UTC(year, month - 1, dayOfMonth, hours, minutes)
  const check = new Date(wall)
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== dayOfMonth) return { ok: false, error: 'That date doesn’t exist.', field: 'date' }
  return { ok: true, time: fromWallTime(clock, wall) }
}

export type CustomRangeResult = { ok: true; from: number; to: number } | { ok: false; error: string; end: 'from' | 'to'; field: GoToField }

/** A custom range's two ends, read as readGoToTime reads one, the start first. */
export function readCustomRange(from: { date: string; time: string }, to: { date: string; time: string }, clock: ZoneClock): CustomRangeResult {
  const start = readGoToTime(from.date, from.time, clock)
  if (!start.ok) return { ...start, end: 'from' }
  const end = readGoToTime(to.date, to.time, clock)
  if (!end.ok) return { ...end, end: 'to' }
  if (end.time <= start.time) return { ok: false, error: 'The end has to come after the start.', end: 'to', field: 'date' }
  return { ok: true, from: start.time, to: end.time }
}

/** A time as a date field and a time field read it, on the chart's clock. */
export function goToFields(time: number, clock: ZoneClock): { date: string; time: string } {
  const iso = new Date(time + clock.offsetMs(time)).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** A day as the date field writes it. */
export const dayKey = (year: number, month: number, day: number): string => `${year}-${pad(month + 1)}-${pad(day)}`

/** A month (0 = January) as the calendar shows it: weeks from Monday, each
 *  day as dayKey writes it, null outside the month. */
export function monthWeeks(year: number, month: number): Array<Array<string | null>> {
  const first = new Date(Date.UTC(year, month, 1))
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  // Monday first: Sunday (0) is the week's last.
  const lead = (first.getUTCDay() + 6) % 7
  const cells: Array<string | null> = [...Array<null>(lead).fill(null)]
  for (let day = 1; day <= days; day += 1) cells.push(dayKey(year, month, day))
  while (cells.length % 7 !== 0) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}

/** A day moved by whole days (the calendar's arrow keys). */
export function addDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return dayKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}
