import { describe, expect, it } from 'vitest'
import { A, B, boxDrawing, boxToolChecks, renderTexts } from './box-tool-test-support'
import { datePriceRangeTool } from './date-price-range'
import { drawMeasure } from './measure'
import { frame, recordingContext, renderContext, candles, type Trace } from './test-support'

describe('date & price range', () => {
  boxToolChecks(datePriceRangeTool)

  it('reads the price change, the bars and time, and the volume', () => {
    // 290 → 330 over candles 10 to 20 (volumes 20 … 30).
    expect(renderTexts(datePriceRangeTool, boxDrawing(datePriceRangeTool))).toEqual(['+40.00 (+13.79%)', '10 bars, 10h', 'Vol 275'])
  })

  it('reads what Measure reads over the same box', () => {
    const trace: Trace = []
    drawMeasure(recordingContext(trace), frame(), { a: A, b: B, active: false, quick: false }, candles, 2)
    const measured = trace.filter((call) => call[0] === 'fillText').map((call) => call[1])
    expect(renderTexts(datePriceRangeTool, boxDrawing(datePriceRangeTool), renderContext())).toEqual(measured)
  })
})
