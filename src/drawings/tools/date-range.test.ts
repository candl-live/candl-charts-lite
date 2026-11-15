import { describe, expect, it } from 'vitest'
import { boxDrawing, boxToolChecks, renderTexts } from './box-tool-test-support'
import { dateRangeTool } from './date-range'
import { rangeStats } from './range-shared'
import { candles, frame, recordingContext, renderContext, times, type Trace } from './test-support'

describe('date range', () => {
  boxToolChecks(dateRangeTool)

  it('reads the bars and time between, and the volume over them', () => {
    // Candles 10 to 20: 10 bars an hour apart; volumes 20 + 21 + … + 30 = 275.
    expect(renderTexts(dateRangeTool, boxDrawing(dateRangeTool))).toEqual(['10 bars, 10h', 'Vol 275'])
    const oneBar = boxDrawing(dateRangeTool, { time: times[3], price: 300 }, { time: times[4], price: 300 })
    // Candles 3 and 4: 13 + 14.
    expect(renderTexts(dateRangeTool, oneBar)).toEqual(['1 bar, 1h', 'Vol 27.00'])
  })

  it('draws in its line colour', () => {
    const trace: Trace = []
    dateRangeTool.render(recordingContext(trace), frame(), { ...boxDrawing(dateRangeTool), lineColor: '#ff9800' }, renderContext())
    expect(trace).toContainEqual(['=', 'fillStyle', '#ff9800'])
  })

  it('sums the volume once until its ends or the candles change', () => {
    const drawing = boxDrawing(dateRangeTool)
    const first = rangeStats(drawing, candles)
    expect(rangeStats(drawing, candles)).toBe(first)
    drawing.b = { ...drawing.b, time: times[21] }
    const moved = rangeStats(drawing, candles)
    expect(moved).not.toBe(first)
    expect(moved.volume).toBe(275 + 31)
    const newCandle = { ...candles[39], time: times[39] + 3_600_000 }
    expect(rangeStats(drawing, [...candles, newCandle])).not.toBe(moved)
  })
})
