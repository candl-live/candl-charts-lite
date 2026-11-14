import { describe, expect, it } from 'vitest'
import { TimeScale } from './scales'

// Percent and Indexed start from the first bar seen right of the drawing toolbar.

function scale(): TimeScale {
  const ts = new TimeScale()
  ts.setTimes(Array.from({ length: 200 }, (_, i) => i * 900_000))
  // 100 bars across 600 px: 6 px a bar, from bar 100.
  ts.plotWidth = 600
  ts.view = { start: 100, end: 200 }
  return ts
}

describe('TimeScale.firstBarRightOf', () => {
  it('is the first bar on screen when nothing covers the left edge', () => {
    expect(scale().firstBarRightOf(0)).toBe(scale().visibleRange().from)
    expect(scale().firstBarRightOf(0)).toBe(100)
  })

  it('skips the bars under the toolbar: the first whose middle is right of it', () => {
    // 48 px covers bars 100–107 (their middles at 3 … 45 px); bar 108's is at 51.
    expect(scale().firstBarRightOf(48)).toBe(108)
    // A middle exactly at the edge counts as seen.
    expect(scale().firstBarRightOf(51)).toBe(108)
  })

  it('stays within the bars there are', () => {
    const ts = scale()
    ts.view = { start: 195, end: 295 }
    expect(ts.firstBarRightOf(600)).toBe(199)
  })
})
