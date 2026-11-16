import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { boxedOutputs } from '../__fixtures__/series'

// VWAP: Σ(hlc3·v)/Σv since the start of the
// anchor period (a UTC day for "Session"), restarting on its first bar; bands
// at vwap ± k·σ, σ the volume-weighted standard deviation (or k% of vwap).

const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 8, 28, 22) // 22:00 UTC, two bars before midnight

/** Bars whose high = low = close, so hlc3 is that price. */
function bars(rows: Array<[number, number]>, start = T0, step = HOUR): Candle[] {
  return rows.map(([price, volume], index) => ({ time: start + index * step, open: price, high: price, low: price, close: price, volume }))
}

function run(candles: Candle[], params: Record<string, number> = {}) {
  const def = getIndicator('vwap')!
  const outputs = boxedOutputs(def.compute(candles, { ...defaultParams(def), ...params }))
  const byName = Object.fromEntries(outputs.map((output) => [output.name, output.values]))
  return { names: outputs.map((output) => output.name), byName }
}

const select = (key: string, option: string): number => {
  const param = getIndicator('vwap')!.params.find((entry) => entry.key === key)!
  return param.options!.find((entry) => entry.label === option)!.value
}

describe('VWAP', () => {
  // 22:00 and 23:00 on one day, then 00:00 and 01:00 on the next.
  const candles = bars([[100, 1], [110, 3], [200, 2], [210, 2]])

  it('averages hlc3 by volume, restarting at the start of each UTC day', () => {
    const { byName } = run(candles)
    expect(byName.vwap).toEqual([100, (100 + 330) / 4, 200, 205])
  })

  it('draws band #1 at one volume-weighted standard deviation by default', () => {
    const { names, byName } = run(candles)
    expect(names).toEqual(['vwap', 'upper band #1', 'lower band #1', 'bands fill #1'])
    // Bar 1: mean 107.5, E[x²] = (100² + 3·110²)/4 → σ² = 18.75.
    const sigma = Math.sqrt((100 * 100 + 3 * 110 * 110) / 4 - 107.5 * 107.5)
    expect(byName['upper band #1'][1]).toBeCloseTo(107.5 + sigma, 9)
    expect(byName['lower band #1'][1]).toBeCloseTo(107.5 - sigma, 9)
    // The first bar of a period has no spread yet.
    expect(byName['upper band #1'][0]).toBe(100)
  })

  it('percentage bands sit k% of vwap away', () => {
    const { byName } = run(candles, { calcMode: select('calcMode', 'Percentage'), bandMult1: 2 })
    expect(byName['upper band #1'][2]).toBeCloseTo(204, 9)
    expect(byName['lower band #1'][2]).toBeCloseTo(196, 9)
  })

  it('bands #2 and #3 are off until turned on', () => {
    expect(run(candles, { showBand2: 1, showBand3: 1 }).names).toEqual([
      'vwap', 'upper band #1', 'lower band #1', 'bands fill #1',
      'upper band #2', 'lower band #2', 'bands fill #2',
      'upper band #3', 'lower band #3', 'bands fill #3',
    ])
    expect(run(candles, { showBand1: 0 }).names).toEqual(['vwap'])
  })

  it('a week starts on Monday 00:00 UTC', () => {
    // Saturday 26 and Sunday 27 September 2026, then Monday 28: a bar a day.
    const weekly = bars([[100, 1], [200, 1], [300, 1]], Date.UTC(2026, 8, 26), DAY)
    expect(run(weekly, { anchor: select('anchor', 'Week') }).byName.vwap).toEqual([100, 150, 300])
  })

  it('a month anchor carries across days', () => {
    expect(run(candles, { anchor: select('anchor', 'Month') }).byName.vwap[3]).toBeCloseTo((100 + 330 + 400 + 420) / 8, 9)
  })

  it('a zero-volume bar leaves the value undefined until volume arrives', () => {
    expect(run(bars([[100, 0], [110, 2]])).byName.vwap).toEqual([null, 110])
  })

  it('can hide itself on daily charts and above', () => {
    const daily = bars([[100, 1], [200, 1]], Date.UTC(2026, 8, 1), DAY)
    expect(run(daily, { hideOnDWM: 1 }).byName.vwap).toEqual([null, null])
    expect(run(daily).byName.vwap).toEqual([100, 200])
  })
})
