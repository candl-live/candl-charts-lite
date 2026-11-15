import { describe, expect, it } from 'vitest'
import { boxDrawing, boxToolChecks, renderTexts } from './box-tool-test-support'
import { volumeProfile } from './smart-math'
import { candles, frame, times } from './test-support'
import { cachedProfile, volumeXRayTool } from './volume-xray'

// Candles 0 to 2 over 280–304: 24 rows of 1.
//   candle 0: 278–296, 10 traded → 10/18 a unit over 280–296 (rows 0–15)
//   candle 1: 298–310, 11 traded → 11/12 a unit over 298–304 (rows 18–23)
//   candle 2: 289–307, 12 traded → 12/18 a unit over 289–304 (rows 9–23)
const FROM = { time: times[0], price: 280 }
const TO = { time: times[2], price: 304 }

describe('volume x-ray', () => {
  boxToolChecks(volumeXRayTool)

  it('profiles volume by price over the box', () => {
    const profile = volumeProfile(candles, times[0], times[2], 280, 304)
    const expected = [
      ...Array(9).fill(10 / 18),
      ...Array(7).fill(22 / 18),
      ...Array(2).fill(12 / 18),
      ...Array(6).fill(11 / 12 + 12 / 18),
    ]
    expect(profile.rows).toHaveLength(24)
    profile.rows.forEach((volume, row) => expect(volume, `row ${row}`).toBeCloseTo(expected[row], 10))
    // The first of the busiest rows is the point of control.
    expect(profile.poc).toBe(18)
    expect(profile.max).toBeCloseTo(11 / 12 + 12 / 18, 10)
    expect(profile.total).toBeCloseTo((10 * 16) / 18 + (11 * 6) / 12 + (12 * 15) / 18, 10)
  })

  it('puts a candle with no range in its close’s row, and nothing in an empty box', () => {
    const flat = [{ time: times[0], open: 290, high: 290, low: 290, close: 290, volume: 5 }]
    expect(volumeProfile(flat, times[0], times[0], 280, 304).rows[10]).toBe(5)
    expect(volumeProfile(candles, times[0], times[2], 300, 300).poc).toBe(-1)
  })

  it('reads its point of control and total', () => {
    // POC row 18: 298–299, its middle 298.5; total 8.889 + 5.5 + 10 = 24.39.
    expect(renderTexts(volumeXRayTool, boxDrawing(volumeXRayTool, FROM, TO))).toEqual(['POC 298.50', 'Σ 24.39'])
  })

  it('is hit over a volume bar, not in the box past it', () => {
    // Candles 0 to 30 over 280–304: x 10–610, y 296–320; row 12 (292–293) is at y 307.5.
    const wide = boxDrawing(volumeXRayTool, FROM, { time: times[30], price: 304 })
    const surface = frame()
    const data = { candles }
    const profile = cachedProfile(wide, candles)
    const barEnd = 10 + (profile.rows[12] / profile.max) * 600
    expect(barEnd).toBeLessThan(560)
    expect(volumeXRayTool.hitTest(wide, surface, barEnd - 2, 307.5, data)).toBe(true)
    expect(volumeXRayTool.hitTest(wide, surface, barEnd + 2 * 8 + 1, 307.5, data)).toBe(false)
    // Without the candles it can't see the bars, so all of the box counts.
    expect(volumeXRayTool.hitTest(wide, surface, barEnd + 2 * 8 + 1, 307.5)).toBe(true)
  })

  it('profiles once, until its box or the candles change', () => {
    const drawing = boxDrawing(volumeXRayTool, FROM, TO)
    const first = cachedProfile(drawing, candles)
    expect(cachedProfile(drawing, candles)).toBe(first)
    expect(cachedProfile(drawing, [...candles, { ...candles[39], time: times[39] + 3_600_000 }])).not.toBe(first)
    drawing.a = { ...FROM, price: 279 }
    expect(cachedProfile(drawing, candles)).not.toBe(first)
  })
})
