import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import candleColumns from '../__fixtures__/candles-1500.json'
import { INDICATORS } from '../index'
import { defaultParams } from '../runtime'
import { candlesToColumns, compileScript, runScript } from './engine'
import { ScriptDataset } from './pool'

// on a live tick the dataset takes in only the newest bars, and the indicators run on what it holds. Every
// built-in gives the values it gives over a full rebuild of the same bars, through a bar changing, a bar added, and a
// long run of ticks; cumulative ones (OBV, VWAP and the like) too; and bars let go of and loaded again give the same
// values they gave.

const cols = candleColumns as Record<'time' | 'open' | 'high' | 'low' | 'close' | 'volume', number[]>
const all: Candle[] = cols.close.map((close, i) => ({ time: cols.time[i], open: cols.open[i], high: cols.high[i], low: cols.low[i], close, volume: cols.volume[i] }))

/** Every built-in over `columns`, by name: what each plots and levels and shapes. */
function runAll(columns: ReturnType<typeof candlesToColumns>): Map<string, unknown> {
  const results = new Map<string, unknown>()
  for (const def of INDICATORS) {
    if (!def.script) continue
    results.set(def.id, runScript(compileScript(def.script.source), defaultParams(def), columns))
  }
  return results
}

/** A live price moving the last bar. */
const moved = (bar: Candle, step: number): Candle => {
  const close = bar.close * (1 + (step % 5 - 2) * 0.0007)
  return { ...bar, close, high: Math.max(bar.high, close), low: Math.min(bar.low, close), volume: bar.volume + step }
}

describe('every built-in on a dataset that took in only the newest bars', () => {
  const start = 1_400
  const candles = all.slice(0, start)
  const dataset = new ScriptDataset()
  dataset.update(candles)
  // 100 live ticks: the last bar moves a few times, then a new one begins.
  for (let tick = 0; tick < 100; tick++) {
    if (tick % 4 === 3) candles.push(all[candles.length])
    else candles[candles.length - 1] = moved(candles[candles.length - 1], tick)
    dataset.updateTail(candles)
  }
  const full = candlesToColumns(candles)

  it('holds the very columns a rebuild gives', () => {
    for (const key of Object.keys(full) as Array<keyof typeof full>) expect(dataset.columns[key], key).toEqual(full[key])
    expect(dataset.length).toBeGreaterThan(start)
  })

  const patched = runAll(dataset.columns)
  const rebuilt = runAll(full)

  it('has run all of them', () => {
    expect(patched.size).toBeGreaterThan(100)
    expect([...patched.keys()]).toEqual([...rebuilt.keys()])
  })

  for (const def of INDICATORS) {
    if (!def.script) continue
    it(`${def.id}: the same values as over a full rebuild`, () => {
      expect(patched.get(def.id)).toEqual(rebuilt.get(def.id))
    })
  }
})

describe('far history let go of and loaded again', () => {
  it('gives the same values for the same bars, and the cumulative built-ins add up from the bars they have', () => {
    const before = runAll(candlesToColumns(all.slice(0, 1_000)))
    // 400 oldest bars let go of: what is held starts later.
    const trimmed = candlesToColumns(all.slice(400, 1_000))
    const held = runAll(trimmed)
    // Loaded again: identical to what it was.
    const again = runAll(candlesToColumns(all.slice(0, 1_000)))
    expect(again).toEqual(before)
    // A cumulative one counts from the first bar it holds (it is what a fresh chart that started there would show).
    const obv = (held.get('obv') as { outputs: Array<{ values: Array<number | null> }> }).outputs[0].values
    const obvBefore = (before.get('obv') as { outputs: Array<{ values: Array<number | null> }> }).outputs[0].values
    expect(obv).toHaveLength(600)
    // Its steps are the same wherever it starts.
    for (let i = 1; i < 600; i++) expect(obv[i]! - obv[i - 1]!).toBeCloseTo(obvBefore[i + 400]! - obvBefore[i + 399]!, 6)
  })
})
