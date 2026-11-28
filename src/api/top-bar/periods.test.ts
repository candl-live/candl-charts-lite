import { describe, expect, it } from 'vitest'
import { defaultTopBar } from '../top-bar-options'
import { chartTypeName, CHART_TYPE_GROUPS } from './chart-types'
import { customPeriod, customUnits, periodLabel, periodName, periodSections } from './periods'
import { uiWords } from './words'
import { CHART_TYPES } from '../styles'

const w = uiWords()

describe('the time frame menu', () => {
  it('lists the default periods by section, shortest first, each written out', () => {
    const sections = periodSections(defaultTopBar().periods)
    expect(sections.map(({ section, entries }) => [section, entries.map(({ period }) => periodName(period, w))])).toEqual([
      ['minute', ['1 minute', '3 minutes', '5 minutes', '15 minutes', '30 minutes']],
      ['hour', ['1 hour', '4 hours']],
      ['day', ['1 day', '1 week', '1 month']],
    ])
  })

  it('gives seconds and years sections of their own, sorts what was given out of order, and keeps where each was', () => {
    const periods = [{ span: 1, type: 'year' }, { span: 2, type: 'hour' }, { span: 30, type: 'second' }, { span: 90, type: 'minute' }, { span: 2, type: 'week', label: 'Fortnight' }] as const
    const sections = periodSections(periods)
    expect(sections.map(({ section }) => section)).toEqual(['second', 'minute', 'hour', 'day', 'year'])
    expect(sections.map(({ entries }) => entries.map(({ at }) => at))).toEqual([[2], [3], [1], [4], [0]])
    expect(periodName(periods[4], w)).toBe('Fortnight')
    expect(periodName(periods[0], w)).toBe('1 year')
    expect(periodName(periods[2], w)).toBe('30 seconds')
  })

  it('writes the period short on the bar: 1m, 4h, 1D, 1W, 1M, 1Y, or its label', () => {
    expect((['minute', 'hour', 'day', 'week', 'month', 'year', 'second'] as const).map((type) => periodLabel({ span: 1, type }))).toEqual(['1m', '1h', '1D', '1W', '1M', '1Y', '1s'])
    expect(periodLabel({ span: 4, type: 'hour', label: 'H4' })).toBe('H4')
  })

  it('takes a custom period of a whole number from 1 to 999 in one of its units', () => {
    expect(customPeriod('45', 'minute')).toEqual({ span: 45, type: 'minute' })
    expect(customPeriod(' 2 ', 'week')).toEqual({ span: 2, type: 'week' })
    for (const [span, unit] of [['0', 'minute'], ['1000', 'hour'], ['1.5', 'day'], ['', 'day'], ['-3', 'day'], ['abc', 'day'], ['5', 'second'], ['5', 'year'], ['5', 'fortnight']]) {
      expect(customPeriod(span, unit)).toBeNull()
    }
  })

  it('offers the units customPeriodUnits names, in their usual order, and takes only those', () => {
    expect(customUnits(undefined)).toEqual(['minute', 'hour', 'day', 'week', 'month'])
    expect(customUnits(['month', 'day', 'week'])).toEqual(['day', 'week', 'month'])
    expect(customUnits(['second', 'year'])).toEqual(['minute', 'hour', 'day', 'week', 'month'])
    expect(customUnits([])).toEqual(['minute', 'hour', 'day', 'week', 'month'])
    const units = customUnits(['day', 'week', 'month'])
    expect(customPeriod('2', 'day', units)).toEqual({ span: 2, type: 'day' })
    expect(customPeriod('45', 'minute', units)).toBeNull()
  })
})

describe('the chart type menu', () => {
  it('lists every chart type once, each with a name', () => {
    const listed = CHART_TYPE_GROUPS.flatMap(({ types }) => types)
    expect([...listed].sort()).toEqual([...CHART_TYPES].sort())
    for (const type of CHART_TYPES) expect(chartTypeName(w, type)).toMatch(/^\S/)
    expect(chartTypeName(w, 'pnf')).toBe('Point & Figure')
  })
})
