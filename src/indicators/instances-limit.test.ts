import { describe, expect, it } from 'vitest'
import { INDICATOR_LIMIT_NOTE, MAX_INDICATORS_PER_CHART } from './instances'

// a chart carries at most 25 indicators, as the original's does.

describe('the most indicators a chart carries', () => {
  it('is 25, and the chart says so when a 26th is asked for', () => {
    expect(MAX_INDICATORS_PER_CHART).toBe(25)
    expect(INDICATOR_LIMIT_NOTE).toBe('A chart can have up to 25 indicators. Remove one to add another.')
  })
})
