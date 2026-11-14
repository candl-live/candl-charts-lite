import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import {
  BOX_DEFAULTS, atrBoxSize, boxHasBars, boxLegendText, boxMethodsOf, effectiveBox, isBoxChartType, resolveBox, sanitizeBoxSettings, sizeText, withBoxPatch,
} from './box-settings'
import { buildSeriesModel, kagiPoints, lineBreak, pointFigureColumns, renko } from './series-model'

// Renko, Range, Kagi and Point & Figure take their size by ATR (the
// default, length 14), a fixed size, or a share of the last price (three
// methods); Point & Figure has a reversal in boxes; Line break has
// its lines. Only what isn't the default is kept.

const bar = (time: number, open: number, high: number, low: number, close: number): Candle => ({ time, open, high, low, close, volume: 1 })
/** `count` bars each a true range of `range`, drifting a little. */
const ranged = (count: number, range: number, close = 1000): Candle[] =>
  Array.from({ length: count }, (_, index) => bar(index * 60_000, close, close + range / 2, close - range / 2, close))

describe('box chart types and their methods', () => {
  it('knows the five types, and which methods each takes', () => {
    expect(['renko', 'range', 'kagi', 'pnf', 'linebreak', 'candles'].filter(isBoxChartType)).toEqual(['renko', 'range', 'kagi', 'pnf', 'linebreak'])
    expect(boxMethodsOf('renko')).toEqual(['atr', 'traditional', 'percentage'])
    expect(boxMethodsOf('range')).toEqual(['atr', 'traditional', 'percentage'])
    expect(boxMethodsOf('kagi')).toEqual(['atr', 'traditional'])
    expect(boxMethodsOf('pnf')).toEqual(['atr', 'traditional'])
    expect(boxMethodsOf('linebreak')).toEqual([])
  })
})

describe('the ATR size', () => {
  it('is the average true range of the latest bars, up to 1, 2, 5 or 10 times a power of ten', () => {
    // Every bar's true range is 130: up to 200.
    expect(atrBoxSize(ranged(40, 130))).toBe(200)
    expect(atrBoxSize(ranged(40, 100))).toBe(100)
    expect(atrBoxSize(ranged(40, 101))).toBe(200)
    expect(atrBoxSize(ranged(40, 3))).toBe(5)
    // A cheap market: boxes of cents.
    expect(atrBoxSize(ranged(40, 0.04, 10), 14)).toBe(0.05)
  })

  it('averages the length asked for: the latest bars only', () => {
    // Quiet for 30 bars (range 10), then 14 wild ones (range 400): the last 14 are 400, the last 50 mostly 10.
    const bars = [...ranged(30, 10), ...ranged(14, 400).map((candle, index) => ({ ...candle, time: (30 + index) * 60_000 }))]
    expect(atrBoxSize(bars, 14)).toBe(500)
    expect(atrBoxSize(bars, 44)).toBe(200)
    expect(atrBoxSize(bars, 1)).toBe(500)
  })

  it('counts a gap from the previous close in the true range', () => {
    const bars = [bar(0, 100, 101, 99, 100), bar(60_000, 120, 121, 119, 120)]
    // High to low is 2, but the close before was 100 and the low 119: a true range of 21.
    expect(atrBoxSize(bars, 1)).toBe(50)
  })

  it('has a size for a single bar and for none', () => {
    expect(atrBoxSize([])).toBe(1)
    expect(atrBoxSize([bar(0, 100, 130, 100, 120)])).toBe(50)
  })
})

describe('the size a method gives', () => {
  const bars = ranged(40, 130, 5000)

  it('ATR: the default, length 14', () => {
    expect(resolveBox('renko', undefined, bars)).toMatchObject({ method: 'atr', atrLength: 14, size: 200, reversal: 3, lines: 3 })
  })

  it('Traditional: exactly the size given, down to the floor of a hundred-thousandth of the price; until one is, the ATR’s', () => {
    expect(resolveBox('renko', { renko: { method: 'traditional', size: 100 } }, bars).size).toBe(100)
    expect(resolveBox('renko', { renko: { method: 'traditional', size: 0.25 } }, bars).size).toBe(0.25)
    expect(resolveBox('renko', { renko: { method: 'traditional', size: 0.0025 } }, bars).size).toBeCloseTo(0.05, 9)
    expect(resolveBox('renko', { renko: { method: 'traditional' } }, bars).size).toBe(200)
  })

  it('Percentage LTP: that share of the last price', () => {
    expect(resolveBox('renko', { renko: { method: 'percentage' } }, bars).size).toBe(50)
    expect(resolveBox('range', { range: { method: 'percentage', percentage: 2.5 } }, bars).size).toBe(125)
  })

  it('each type keeps its own: a Renko size is not Kagi’s', () => {
    const settings = { renko: { method: 'traditional' as const, size: 100 }, kagi: { method: 'traditional' as const, size: 40 } }
    expect(resolveBox('renko', settings, bars).size).toBe(100)
    expect(resolveBox('kagi', settings, bars).size).toBe(40)
    expect(resolveBox('pnf', settings, bars).size).toBe(200)
  })

  it('knows when it had the bars to size from', () => {
    expect(boxHasBars('renko', undefined, 0)).toBe(false)
    expect(boxHasBars('renko', undefined, 14)).toBe(false)
    expect(boxHasBars('renko', undefined, 15)).toBe(true)
    expect(boxHasBars('renko', { renko: { atrLength: 30 } }, 20)).toBe(false)
    expect(boxHasBars('renko', { renko: { method: 'traditional', size: 100 } }, 1)).toBe(true)
    expect(boxHasBars('renko', { renko: { method: 'percentage' } }, 1)).toBe(true)
    expect(boxHasBars('renko', { renko: { method: 'traditional' } }, 5)).toBe(false)
  })
})

describe('saved box settings', () => {
  it('keep only what isn’t the default, inside its limits', () => {
    expect(sanitizeBoxSettings(undefined)).toBeUndefined()
    expect(sanitizeBoxSettings({})).toBeUndefined()
    expect(sanitizeBoxSettings({ renko: { method: 'atr', atrLength: 14, percentage: 1 }, pnf: { reversal: 3 }, linebreak: { lines: 3 } })).toBeUndefined()
    expect(sanitizeBoxSettings({ renko: { method: 'traditional', size: 100 }, pnf: { reversal: 5 }, linebreak: { lines: 4 } })).toEqual({
      renko: { method: 'traditional', size: 100 }, pnf: { reversal: 5 }, linebreak: { lines: 4 },
    })
    expect(sanitizeBoxSettings({ renko: { atrLength: 20.4, percentage: 0.5 } })).toEqual({ renko: { atrLength: 20, percentage: 0.5 } })
  })

  it('drop what doesn’t belong: other types, a method the type lacks, out-of-range numbers, junk', () => {
    expect(sanitizeBoxSettings({ candles: { size: 5 }, renko: { method: 'bogus', size: -1, atrLength: 0, percentage: 101, reversal: 4, lines: 5 } })).toBeUndefined()
    expect(sanitizeBoxSettings({ kagi: { method: 'percentage', size: 10 } })).toEqual({ kagi: { size: 10 } })
    expect(sanitizeBoxSettings({ linebreak: { lines: 11 }, pnf: { reversal: 0 } })).toBeUndefined()
    expect(sanitizeBoxSettings({ renko: { size: Number.NaN, atrLength: Infinity } })).toBeUndefined()
    for (const junk of ['x', 3, null, [], [{ renko: {} }]]) expect(sanitizeBoxSettings(junk)).toBeUndefined()
    expect(sanitizeBoxSettings({ renko: 'x', pnf: [1] })).toBeUndefined()
  })

  it('a patch sets one field of one type, and a field back at its default is gone', () => {
    const one = withBoxPatch(undefined, 'renko', { method: 'traditional', size: 250 })
    expect(one).toEqual({ renko: { method: 'traditional', size: 250 } })
    expect(withBoxPatch(one, 'renko', { size: 400 })).toEqual({ renko: { method: 'traditional', size: 400 } })
    expect(withBoxPatch(one, 'pnf', { reversal: 4 })).toEqual({ renko: { method: 'traditional', size: 250 }, pnf: { reversal: 4 } })
    expect(withBoxPatch(one, 'renko', { method: 'atr', size: undefined })).toBeUndefined()
  })

  it('read back as every setting with its default', () => {
    expect(effectiveBox('renko', undefined)).toEqual({ method: 'atr', atrLength: 14, size: null, percentage: 1, reversal: 3, lines: 3 })
    expect(effectiveBox('pnf', { pnf: { reversal: 5, method: 'traditional', size: 7 } })).toMatchObject({ method: 'traditional', size: 7, reversal: 5 })
    expect(BOX_DEFAULTS).toMatchObject({ method: 'atr', atrLength: 14, percentage: 1, reversal: 3, lines: 3 })
  })
})

describe('the legend after the market', () => {
  const box = (type: Parameters<typeof resolveBox>[0], settings: Parameters<typeof resolveBox>[1]) => boxLegendText(type, resolveBox(type, settings, ranged(40, 130, 5000)))

  it('names the type, the method and the size in use', () => {
    expect(box('renko', undefined)).toBe('Renko [ATR(14), 200]')
    expect(box('renko', { renko: { atrLength: 20 } })).toBe('Renko [ATR(20), 200]')
    expect(box('renko', { renko: { method: 'traditional', size: 100 } })).toBe('Renko [Traditional, 100]')
    expect(box('range', { range: { method: 'percentage', percentage: 0.5 } })).toBe('Range [0.5% LTP, 25]')
    expect(box('kagi', undefined)).toBe('Kagi [ATR(14), 200]')
    expect(box('pnf', undefined)).toBe('PnF [ATR(14), 200, 3]')
    expect(box('pnf', { pnf: { method: 'traditional', size: 50, reversal: 5 } })).toBe('PnF [Traditional, 50, 5]')
    expect(box('linebreak', { linebreak: { lines: 4 } })).toBe('Line break [4]')
  })

  it('writes sizes without noise', () => {
    expect(sizeText(250)).toBe('250')
    expect(sizeText(828.5)).toBe('828.5')
    expect(sizeText(0.0005)).toBe('0.0005')
    expect(sizeText(0.1 + 0.2)).toBe('0.3')
    expect(sizeText(1234567.891)).toBe('1234570')
  })
})

describe('the charts take the size, the reversal and the lines they’re given', () => {
  it('Renko bricks are exactly the size given', () => {
    const closes = [100, 130, 160, 190, 150, 100, 60]
    const bricks = renko(closes.map((close, index) => bar(index * 60_000, close, close, close, close)), 40)
    for (const brick of bricks) expect(Math.abs(brick.close - brick.open)).toBeCloseTo(40, 9)
    expect(bricks.every((brick) => Math.round(brick.open / 40) * 40 === brick.open)).toBe(true)
  })

  it('Kagi turns only on a move back of the size given', () => {
    const closes = [100, 110, 120, 112, 105, 125, 90]
    const candles = closes.map((close, index) => bar(index * 60_000, close, close, close, close))
    // A reversal of 10: 120 → 112 holds (8), then 105 turns (15 back); 125 turns up (20); 90 turns down.
    expect(kagiPoints(candles, 10).map((point) => `${point.direction}${point.price}`)).toEqual(['up100', 'up120', 'down105', 'up125', 'down90'])
    // A reversal of 25 keeps most of it in one line.
    expect(kagiPoints(candles, 25).map((point) => `${point.direction}${point.price}`)).toEqual(['up100', 'up125', 'down90'])
  })

  it('Point & Figure columns turn after the reversal in boxes asked for', () => {
    // Boxes of 10; up to 150, a slide to 130 with a bounce to 140, then 120: three boxes back from the top. Up again to 180.
    const path = [100, 120, 150, 140, 130, 140, 120, 150, 180]
    const candles = path.map((close, index) => bar(index * 60_000, close, close, close, close))
    const columns = (reversal?: number) => pointFigureColumns(candles, 10, reversal).map((column) => `${column.direction}${column.low}-${column.high}`)
    expect(columns()).toEqual(['up100-150', 'down120-140', 'up130-180'])
    // Reversing on one box turns on the bounce too; on five the move back never turns it here.
    expect(columns(1).length).toBeGreaterThan(columns().length)
    expect(columns(5)).toEqual(['up100-180'])
  })

  it('Line break turns on the number of lines asked for', () => {
    const closes = [100, 101, 102, 103, 104, 101, 100, 99]
    const candles = closes.map((close, index) => bar(index * 60_000, close, close, close, close))
    const closesOf = (lines: number) => lineBreak(candles, lines).map((line) => line.close)
    // Turning needs a close under the last 3 lines' low (101): 100 does, then 99 goes on down.
    expect(closesOf(3)).toEqual([100, 101, 102, 103, 104, 100, 99])
    // Under the last 4 lines' low (100): 101 and 100 don't, 99 does.
    expect(closesOf(4)).toEqual([100, 101, 102, 103, 104, 99])
  })

  it('the model is built with the box it’s given, and with the defaults when it isn’t', () => {
    const candles = ranged(60, 130, 5000)
    const given = resolveBox('renko', { renko: { method: 'traditional', size: 777 } }, candles)
    expect(buildSeriesModel('renko', candles, [], given).box).toEqual(given)
    expect(buildSeriesModel('renko', candles).box).toMatchObject({ method: 'atr', size: 200 })
    expect(buildSeriesModel('candles', candles).box).toBeNull()
    expect(buildSeriesModel('pnf', candles, [], given).pointFigure.every((column) => column.boxSize === 777)).toBe(true)
  })
})
