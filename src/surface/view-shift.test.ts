import { describe, expect, it } from 'vitest'
import { countTimesBefore, viewShiftFor } from './view-shift'

// How the bar window moves when bars are added or taken away under it.

const times = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => (from + i) * 60_000)

describe('countTimesBefore', () => {
  it('counts the times before a boundary', () => {
    const series = times(10, 19)
    expect(countTimesBefore(series, 10 * 60_000)).toBe(0)
    expect(countTimesBefore(series, 13 * 60_000)).toBe(3)
    expect(countTimesBefore(series, 13 * 60_000 + 1)).toBe(4)
    expect(countTimesBefore(series, 99 * 60_000)).toBe(10)
    expect(countTimesBefore([], 5)).toBe(0)
  })
})

describe('how the window moves with the bars', () => {
  it('stays put for a live bar replacing the last one', () => {
    expect(viewShiftFor(times(0, 99), times(0, 99), true)).toEqual({ prepended: 0, dropped: 0, appended: 0, shift: 0 })
  })

  it('follows a new bar at the end when it is following the live edge, and stays when it is not', () => {
    expect(viewShiftFor(times(0, 99), times(0, 100), true)).toEqual({ prepended: 0, dropped: 0, appended: 1, shift: 1 })
    expect(viewShiftFor(times(0, 99), times(0, 100), false)).toEqual({ prepended: 0, dropped: 0, appended: 1, shift: 0 })
  })

  it('slides right with history paged in ahead of the first bar, following or not', () => {
    expect(viewShiftFor(times(100, 199), times(40, 199), false)).toEqual({ prepended: 60, dropped: 0, appended: 0, shift: 60 })
    expect(viewShiftFor(times(100, 199), times(40, 199), true)).toEqual({ prepended: 60, dropped: 0, appended: 0, shift: 60 })
  })

  it('slides left with far history let go from the front, so the bars on screen stay where they are', () => {
    // The bar that was at index 500 is at index 300 once 200 are gone.
    expect(viewShiftFor(times(0, 999), times(200, 999), false)).toEqual({ prepended: 0, dropped: 200, appended: 0, shift: -200 })
  })

  it('does both at once: bars dropped in front and a new one at the end', () => {
    expect(viewShiftFor(times(0, 999), times(200, 1000), true)).toEqual({ prepended: 0, dropped: 200, appended: 1, shift: -199 })
    expect(viewShiftFor(times(0, 999), times(200, 1000), false)).toEqual({ prepended: 0, dropped: 200, appended: 1, shift: -200 })
  })

  it('is not moved by a replay cut that takes bars off the end', () => {
    expect(viewShiftFor(times(0, 999), times(0, 500), true)).toEqual({ prepended: 0, dropped: 0, appended: 0, shift: 0 })
  })

  it('has nothing to move for an empty series on either side', () => {
    expect(viewShiftFor([], times(0, 9), true).shift).toBe(0)
    expect(viewShiftFor(times(0, 9), [], true).shift).toBe(0)
  })
})
