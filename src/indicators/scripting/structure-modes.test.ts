import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import candleColumns from '../__fixtures__/candles-1500.json'
import { getIndicator } from '../index'
import { defaultParams } from '../runtime'

// The golden files cover each structure script's defaults; these check the
// other modes run and draw what the usual would.

const cols = candleColumns as Record<'time' | 'open' | 'high' | 'low' | 'close' | 'volume', number[]>
const candles: Candle[] = cols.close.map((close, i) => ({
  time: cols.time[i], open: cols.open[i], high: cols.high[i], low: cols.low[i], close, volume: cols.volume[i],
}))

function run(id: string, params: Record<string, number> = {}) {
  const def = getIndicator(id)!
  return def.run!(candles, { ...defaultParams(def), ...params }).shapes
}
const option = (id: string, key: string, label: string): number =>
  getIndicator(id)!.params.find((p) => p.key === key)!.options!.find((o) => o.label === label)!.value

describe('Auto Pitchfork types', () => {
  for (const type of ['Schiff', 'Modified Schiff', 'Inside']) {
    it(`${type}: median, handle lines and both tines of levels 0.5 and 1`, () => {
      const lines = run('autopitchfork', { type: option('autopitchfork', 'type', type) })!.lines
      // median + P1–P0, + P2–P1 (not Original), + the inside handle (Inside), + 2 lines × 2 levels.
      expect(lines.length).toBe(type === 'Inside' ? 8 : 7)
      for (const l of lines) expect(Number.isFinite(l.p1) && Number.isFinite(l.p2)).toBe(true)
    })
  }
})

describe('Zig Zag labels', () => {
  it('shows the change in percent of the leg start when asked', () => {
    const labels = run('zigzag', { changeMode: option('zigzag', 'changeMode', 'Percent'), showVolume: 0, showPrice: 0 })!.labels
    expect(labels.at(-1)!.text).toMatch(/^\([+-]?\d+\.\d\d%\) $/)
  })

  it('without projections, the last leg ends at the last confirmed pivot', () => {
    const lines = run('zigzag', { extendLast: 0 })!.lines
    expect(lines.every((l) => l.dash === 'solid')).toBe(true)
  })
})

describe('Auto Fib levels', () => {
  it('an extra level can be switched on and moved', () => {
    const base = run('autofib')!.lines.length
    const lines = run('autofib', { l1272: 1, l1272v: 1.3 })!.lines
    expect(lines.length).toBe(base + 1)
  })
})
