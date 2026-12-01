import { describe, expect, it, vi } from 'vitest'
import { ENGLISH } from '../top-bar/words'
import { clockText } from './bottom-bar'
import { DEFAULT_RANGES, goToTime, rangeLabel, rangeTitle, rangeWindow, usableRanges, utcFields } from './ranges'

const w = ENGLISH as never
const DAY = 86_400_000
const at = (iso: string): number => Date.parse(iso)

describe('the range buttons', () => {
  it('by default: 1D to All, each switching to its period', () => {
    expect(usableRanges({ ranges: {} }).map(({ range, period }) => `${range} ${period.span}${period.type}`)).toEqual([
      '1D 1minute', '5D 5minute', '1M 30minute', '3M 1hour', '6M 4hour', 'YTD 1day', '1Y 1day', '5Y 1week', 'All 1week',
    ])
    expect(DEFAULT_RANGES).toHaveLength(9)
  })

  it('takes the periods given, leaves out a range set to null, and warns of one that is not a period or not a range', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const ranges = usableRanges({ ranges: { '1D': { span: 5, type: 'minute' }, '5D': null, '1M': { span: 'x' } as never, '2W': { span: 1, type: 'day' } } as never })
    expect(ranges.map(({ range }) => range)).toEqual(['1D', '3M', '6M', 'YTD', '1Y', '5Y', 'All'])
    expect(ranges[0].period).toEqual({ span: 5, type: 'minute' })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('show their span ending with the latest bar, its whole width in view', () => {
    const last = at('2026-11-27T15:00:00Z')
    const minute = { span: 1, type: 'minute' } as const
    expect(rangeWindow('1D', 0, last, minute)).toEqual({ from: last + 60_000 - DAY, to: last + 60_000 })
    expect(rangeWindow('5D', 0, last, minute).from).toBe(last + 60_000 - 5 * DAY)
    const day = { span: 1, type: 'day' } as const
    const dayEnd = at('2026-11-28T00:00:00Z')
    expect(rangeWindow('1M', 0, at('2026-11-27T00:00:00Z'), day)).toEqual({ from: at('2026-10-28T00:00:00Z'), to: dayEnd })
    expect(rangeWindow('3M', 0, at('2026-11-27T00:00:00Z'), day).from).toBe(at('2026-08-28T00:00:00Z'))
    expect(rangeWindow('1Y', 0, at('2026-11-27T00:00:00Z'), day).from).toBe(at('2025-11-28T00:00:00Z'))
    expect(rangeWindow('5Y', 0, at('2026-11-27T00:00:00Z'), day).from).toBe(at('2021-11-28T00:00:00Z'))
  })

  it('a month back from the 31st lands on the last day of a shorter month', () => {
    const day = { span: 1, type: 'day' } as const
    expect(rangeWindow('1M', 0, at('2026-03-30T00:00:00Z'), day).from).toBe(at('2026-02-28T00:00:00Z'))
  })

  it('YTD starts on the 1st of January of the latest bar\'s year; All shows every bar', () => {
    const day = { span: 1, type: 'day' } as const
    expect(rangeWindow('YTD', 0, at('2026-11-27T00:00:00Z'), day).from).toBe(at('2026-01-01T00:00:00Z'))
    const first = at('2020-01-01T00:00:00Z')
    expect(rangeWindow('All', first, at('2026-11-23T00:00:00Z'), { span: 1, type: 'week' })).toEqual({ from: first, to: at('2026-11-30T00:00:00Z') })
  })

  it('are written short, with their full name as the tooltip, in the page\'s words', () => {
    expect(DEFAULT_RANGES.map(([range]) => rangeLabel(range, w))).toEqual(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'])
    expect(rangeTitle('5D', { span: 5, type: 'minute' }, w)).toBe('5 days in 5 minutes bars')
    expect(rangeTitle('1M', { span: 30, type: 'minute' }, w)).toBe('1 month in 30 minutes bars')
    expect(rangeTitle('YTD', { span: 1, type: 'day' }, w)).toBe('Year to date in 1 day bars')
    const german = { ...ENGLISH, rangeDay: 'T', rangeYear: 'J', rangeAll: 'Alle' } as never
    expect(rangeLabel('5D', german)).toBe('5T')
    expect(rangeLabel('1Y', german)).toBe('1J')
    expect(rangeLabel('All', german)).toBe('Alle')
  })
})

describe('Go to', () => {
  const first = at('2024-01-01T00:00:00Z')
  const last = at('2026-11-27T00:00:00Z')

  it('reads the date and time as UTC', () => {
    expect(goToTime('2025-03-14', '09:30', first, last)).toBe(at('2025-03-14T09:30:00Z'))
    expect(goToTime('2025-03-14', '', first, last)).toBe(at('2025-03-14T00:00:00Z'))
  })

  it('an earlier date goes to the first bar, a later one to the last; a date that is not one is NaN', () => {
    expect(goToTime('2001-01-01', '', first, last)).toBe(first)
    expect(goToTime('2030-01-01', '', first, last)).toBe(last)
    expect(goToTime('', '', first, last)).toBeNaN()
    expect(goToTime('2025-13-45', '', first, last)).toBeNaN()
  })

  it('fills its fields in UTC', () => {
    expect(utcFields(at('2025-03-14T09:30:59Z'))).toEqual({ date: '2025-03-14', time: '09:30' })
  })
})

describe('the clock', () => {
  it('says the time in UTC to the second', () => {
    expect(clockText(at('2026-11-25T15:49:54.900Z'))).toBe('15:49:54 UTC')
  })

  it('follows 12 or 24 hours', () => {
    expect(clockText(at('2026-11-25T03:04:05Z'), false)).toBe('03:04:05 UTC')
    expect(clockText(at('2026-11-25T15:49:54Z'), true)).toBe('3:49:54 PM UTC')
    expect(clockText(at('2026-11-25T00:00:00Z'), true)).toBe('12:00:00 AM UTC')
  })
})
