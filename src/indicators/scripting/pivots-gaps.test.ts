import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'

// Pivot Points Standard and Gaps follow the usual built-ins; these check
// the period aggregation (UTC days and Monday weeks), the level formulas and
// the gap boxes on hand-made candles.

const HOUR = 3_600_000
const DAY = 24 * HOUR
const MON = Date.UTC(2026, 8, 28) // Monday 28 September 2026, 00:00 UTC

function run(id: string, candles: Candle[], params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  return def.run!(candles, { ...defaultParams(def), ...params })
}

const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((p) => p.key === key)!.options!.find((o) => o.label === label)!.value

/**
 * Hourly candles for consecutive days. Each day: open `o` on its first bar,
 * one bar touching `h`, one touching `l`, close `c` on its last bar.
 */
function days(specs: Array<{ o: number; h: number; l: number; c: number }>, start = MON): Candle[] {
  const out: Candle[] = []
  specs.forEach(({ o, h, l, c }, d) => {
    for (let k = 0; k < 24; k++) {
      const price = k === 0 ? o : k === 23 ? c : (o + c) / 2
      out.push({
        time: start + d * DAY + k * HOUR,
        open: price, close: price,
        high: k === 5 ? h : Math.max(price, o),
        low: k === 9 ? l : Math.min(price, o),
        volume: 1,
      })
    }
  })
  return out
}

const near = (values: number[]) => values.map((x) => expect.closeTo(x, 9))

const DAY1 = { o: 95, h: 110, l: 90, c: 100 }
const DAY2 = { o: 102, h: 108, l: 96, c: 104 }

/** The level of each line drawn from the first bar of `day`, in drawing order. */
function levelsAt(id: string, candles: Candle[], params: Record<string, number>, day: number): number[] {
  const lines = run(id, candles, params).shapes?.lines ?? []
  return lines.filter((l) => l.i1 === day * 24).map((l) => l.p1)
}

describe('Pivot Points Standard', () => {
  const candles = days([DAY1, DAY2, DAY2])
  const daily = { timeframe: option('pivotpoints', 'timeframe', 'Daily') }
  const type = (name: string) => ({ ...daily, type: option('pivotpoints', 'type', name) })

  it('Traditional levels come from the previous UTC day', () => {
    // P = (110 + 90 + 100) / 3 = 100, H − L = 20.
    expect(levelsAt('pivotpoints', candles, daily, 1)).toEqual(near([100, 110, 90, 120, 80, 130, 70, 140, 60, 150, 50]))
  })

  it('each day’s lines end where the next day starts; the newest run one day on', () => {
    const lines = run('pivotpoints', candles, daily).shapes!.lines
    expect(lines.filter((l) => l.i1 === 24).every((l) => l.i2 === 48)).toBe(true)
    // The last day starts on bar 48 and its 24 hours end on bar 72, one past the last candle.
    expect(lines.filter((l) => l.i1 === 48).every((l) => l.i2 === 72)).toBe(true)
  })

  it('Fibonacci, Classic, DM and Camarilla', () => {
    expect(levelsAt('pivotpoints', candles, type('Fibonacci'), 1)).toEqual(near([100, 107.64, 92.36, 112.36, 87.64, 120, 80]))
    expect(levelsAt('pivotpoints', candles, type('Classic'), 1)).toEqual(near([100, 110, 90, 120, 80, 140, 60, 160, 40]))
    // Close 100 above open 95: X = 2·110 + 90 + 100 = 410.
    expect(levelsAt('pivotpoints', candles, type('DM'), 1)).toEqual(near([102.5, 115, 95]))
    const cam = levelsAt('pivotpoints', candles, type('Camarilla'), 1)
    const k = 1.1 * 20
    const [r3, s3, r4, s4] = [100 + k / 4, 100 - k / 4, 100 + k / 2, 100 - k / 2]
    expect(cam).toEqual(near([100, 100 + k / 12, 100 - k / 12, 100 + k / 6, 100 - k / 6, r3, s3, r4, s4, r4 + 1.168 * (r4 - r3), s4 - 1.168 * (s3 - s4)]))
  })

  it('Woodie weights this day’s open', () => {
    // P = (110 + 90 + 2 · 102) / 4 = 101.
    const [p, r1, s1, r2, s2, r3, s3, r4, s4] = levelsAt('pivotpoints', candles, type('Woodie'), 1)
    expect([p, r1, s1, r2, s2]).toEqual(near([101, 112, 92, 121, 81]))
    expect([r3, s3, r4, s4]).toEqual(near([110 + 2 * (101 - 90), 90 - 2 * (110 - 101), 132 + 20, 72 - 20]))
  })

  it('labels show the name and price on the left by default', () => {
    const labels = run('pivotpoints', candles, daily).shapes!.labels.filter((l) => l.index === 24)
    expect(labels.slice(0, 2).map((l) => [l.text, l.anchor])).toEqual([['P (100.00)', 'left'], ['R1 (110.00)', 'left']])
  })

  it('a day the chart starts in the middle of gives no levels with daily-based values', () => {
    const late = days([DAY1, DAY2, DAY2]).slice(3)
    expect(run('pivotpoints', late, daily).shapes?.lines.filter((l) => l.i1 === 21)).toEqual([])
    // Chart-based values use whatever bars there are.
    expect(run('pivotpoints', late, { ...daily, dailyBased: 0 }).shapes!.lines.filter((l) => l.i1 === 21).length).toBe(11)
  })

  it('a week starts on Monday 00:00 UTC', () => {
    // Daily candles from Saturday: Saturday and Sunday close one week, Monday opens the next.
    const bars: Candle[] = [[100, 120, 80, 110], [110, 115, 105, 112], [112, 113, 111, 112]].map(([o, h, l, c], d) => ({
      time: MON - 2 * DAY + d * DAY, open: o, high: h, low: l, close: c, volume: 1,
    }))
    const weekly = { timeframe: option('pivotpoints', 'timeframe', 'Weekly'), dailyBased: 0 }
    const lines = run('pivotpoints', bars, weekly).shapes!.lines
    // From Saturday + Sunday: H 120, L 80, C 112 → P = 104.
    expect(lines[0]).toMatchObject({ i1: 2, p1: 104 })
  })
})

describe('Gaps', () => {
  const bars = (rows: Array<[number, number]>): Candle[] =>
    rows.map(([high, low], i) => ({ time: MON + i * HOUR, open: low, high, low, close: high, volume: 1 }))
  const boxes = (rows: Array<[number, number]>, params: Record<string, number> = {}) =>
    (run('gaps', bars(rows), params).shapes?.boxes ?? []).map((b) => [b.i1, b.p1, b.i2, b.p2])

  it('an up gap is boxed until price comes back into it', () => {
    // Bar 1 opens a gap 10–11 above bar 0; bar 3 dips into it.
    expect(boxes([[10, 9], [12, 11], [13, 12], [12.5, 10.5], [13, 12]])).toEqual([[0, 11, 3, 10]])
  })

  it('an open gap runs to the last bar', () => {
    expect(boxes([[10, 9], [12, 11], [13, 12], [13, 12]])).toEqual([[0, 11, 3, 10]])
  })

  it('a down gap closes when price rises into it', () => {
    expect(boxes([[10, 9], [8, 7], [7.8, 7], [9.5, 7.5]])).toEqual([[0, 9, 3, 8]])
  })

  it('closing partially leaves the unfilled part, and drops the last remainder once filled', () => {
    // Bar 3 fills 11 → 10.5; bar 4 fills the rest: the box it would have
    // carried on is deleted (fullClose), the earlier ones stay.
    expect(boxes([[10, 9], [12, 11], [13, 12], [12.5, 10.5], [12, 9.5]], { closePartially: 1 })).toEqual([[0, 11, 3, 10], [3, 10.5, 4, 10]])
    // Two partial fills: each stops the previous box and starts a smaller one.
    expect(boxes([[10, 9], [12, 11], [13, 12], [12.5, 10.5], [12, 10.4]], { closePartially: 1 })).toEqual([[0, 11, 3, 10], [3, 10.5, 4, 10], [4, 10.4, 4, 10]])
  })

  it('keeps only the newest gaps', () => {
    const rows: Array<[number, number]> = [[10, 9], [12, 11], [14, 13], [16, 15]]
    expect(boxes(rows, { maxGaps: 2 }).map(([i1]) => i1)).toEqual([1, 2])
  })
})

describe('Multi-Time Period Charts', () => {
  const candles = days([DAY1, DAY2, DAY2])
  const boxes = (params: Record<string, number> = {}) =>
    (run('mtpc', candles, params).shapes?.boxes ?? []).map((b) => [b.i1, b.p1, b.i2, b.p2, b.border])
  const calc = (label: string) => ({ calculation: option('mtpc', 'calculation', label) })

  it('boxes each UTC day after the first on an hourly chart (Auto)', () => {
    expect(boxes()).toEqual([[24, 108, 47, 96, '#009688'], [48, 108, 71, 96, '#009688']])
  })

  it('open/close, OHLC and true range modes', () => {
    expect(boxes(calc('Open/Close Range'))[0]).toEqual([24, 104, 47, 102, '#009688'])
    expect(boxes(calc('OHLC')).slice(0, 2)).toEqual([[24, 108, 47, 96, '#009688'], [24, 102, 47, 104, '#009688']])
    // Day 1 closed at 100, inside day 2's range.
    expect(boxes(calc('True Range'))[0]).toEqual([24, 108, 47, 96, '#009688'])
  })

  it('Heikin Ashi values chain from period to period', () => {
    // Day 2: HA open (102 + 104) / 2 = 103, HA close (102 + 108 + 96 + 104) / 4 = 102.5, a down bar.
    // Day 3: HA open (103 + 102.5) / 2.
    const ha = run('mtpc', candles, { heikinAshi: 1, ...calc('Open/Close Range') }).shapes!.boxes
    expect(ha.map((b) => [b.p1, b.p2, b.border])).toEqual([[102.5, 103, '#F44336'], [102.5, 102.75, '#F44336']])
  })
})
