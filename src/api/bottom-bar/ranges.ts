import type { ChartWords } from '../../core/locale'
import { isPeriod, periodMs } from '../period'
import type { BottomBarRange, BottomBarSettings } from '../top-bar-options'
import type { Period } from '../types'
import { periodName, unitWord } from '../top-bar/periods'

type Words = Readonly<Required<ChartWords>>

const DAY = 86_400_000

/** The range buttons, in order, each with the period it switches to by default. */
export const DEFAULT_RANGES: ReadonlyArray<[BottomBarRange, Period]> = [
  ['1D', { span: 1, type: 'minute' }],
  ['5D', { span: 5, type: 'minute' }],
  ['1M', { span: 30, type: 'minute' }],
  ['3M', { span: 1, type: 'hour' }],
  ['6M', { span: 4, type: 'hour' }],
  ['YTD', { span: 1, type: 'day' }],
  ['1Y', { span: 1, type: 'day' }],
  ['5Y', { span: 1, type: 'week' }],
  ['All', { span: 1, type: 'week' }],
]

/** How far back each range reaches: a number of days, months or years. */
const SPANS: Partial<Record<BottomBarRange, [number, 'day' | 'month' | 'year']>> = {
  '1D': [1, 'day'], '5D': [5, 'day'], '1M': [1, 'month'], '3M': [3, 'month'], '6M': [6, 'month'], '1Y': [1, 'year'], '5Y': [5, 'year'],
}

/**
 * The buttons the bar shows, in order, each with its period: the defaults with
 * the ranges given laid over them. null leaves a button out; anything else that
 * isn't a period is left out too, with a warning.
 */
export function usableRanges(settings: Pick<BottomBarSettings, 'ranges'>): Array<{ range: BottomBarRange; period: Period }> {
  const out: Array<{ range: BottomBarRange; period: Period }> = []
  for (const [range, fallback] of DEFAULT_RANGES) {
    const given = settings.ranges[range]
    if (given === null) continue
    if (given !== undefined && !isPeriod(given)) {
      console.warn(`[candl-charts] bottomBar.ranges: ${range} takes a period, e.g. { span: 1, type: 'day' }, or null`)
      continue
    }
    const period = given ?? fallback
    out.push({ range, period: { span: period.span, type: period.type } })
  }
  for (const range of Object.keys(settings.ranges)) {
    if (!DEFAULT_RANGES.some(([known]) => known === range)) console.warn(`[candl-charts] bottomBar.ranges: no range is called "${range}"; they are: ${DEFAULT_RANGES.map(([known]) => known).join(', ')}`)
  }
  return out
}

/** `time` moved back by `count` calendar months (UTC), the day kept where the month has it, else its last day. */
function monthsBack(time: number, count: number): number {
  const date = new Date(time)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - count)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, last))
  return date.getTime()
}

/**
 * The window a range shows on bars from `first` to `last` (their open times) of
 * `period`: the span ending with the latest bar, its whole width in view;
 * YTD from the 1st of January (UTC) of the latest bar's year; All every bar.
 */
export function rangeWindow(range: BottomBarRange, first: number, last: number, period: Period): { from: number; to: number } {
  const to = last + (periodMs(period) ?? 0)
  if (range === 'All') return { from: first, to: Math.max(to, first + 1) }
  if (range === 'YTD') {
    const from = Date.UTC(new Date(last).getUTCFullYear(), 0, 1)
    return { from: Math.min(from, to - 1), to }
  }
  const [count, unit] = SPANS[range] ?? [1, 'day']
  const from = unit === 'day' ? to - count * DAY : monthsBack(to, unit === 'year' ? count * 12 : count)
  return { from, to }
}

/** What a range button says: '1D', '5D', '1M', '1Y' with the page's short units; YTD and All as the page writes them. */
export function rangeLabel(range: BottomBarRange, w: Words): string {
  if (range === 'YTD') return w.rangeYtd
  if (range === 'All') return w.rangeAll
  const [count, unit] = SPANS[range] ?? [1, 'day']
  return `${count}${unit === 'day' ? w.rangeDay : unit === 'month' ? w.rangeMonth : w.rangeYear}`
}

/** A range button's tooltip: '5 days in 5 minutes bars'. */
export function rangeTitle(range: BottomBarRange, period: Period, w: Words): string {
  const spanned = SPANS[range]
  const name = range === 'YTD' ? w.rangeYtdName : range === 'All' ? w.rangeAllName : `${spanned?.[0]} ${unitWord(w, spanned?.[1] ?? 'day', (spanned?.[0] ?? 1) !== 1)}`
  return w.rangeTitle.replace('{range}', name).replace('{period}', periodName(period, w))
}

/** Go to's time: the date ('2024-03-14') and time ('09:30', or '' for midnight) as UTC, kept within the bars from `first` to `last`. NaN when the date isn't one. */
export function goToTime(date: string, time: string, first: number, last: number): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN
  const at = Date.parse(`${date}T${/^\d{2}:\d{2}$/.test(time) ? time : '00:00'}:00Z`)
  return Number.isNaN(at) ? NaN : Math.min(Math.max(at, first), last)
}

/** A time as the date and time inputs take it, in UTC. */
export function utcFields(time: number): { date: string; time: string } {
  const iso = new Date(time).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}
