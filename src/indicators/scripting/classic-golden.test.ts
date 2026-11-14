import { describe, expect, it } from 'vitest'
import { candlesToColumns, compileScript, runScript, TA } from './engine'
import { bb, bbw, cross, macd, valuewhen, variance } from './stdlib/ta'
import { boundTa, type EngineTa } from './stdlib/classic'
import { crossover, sma } from './stdlib/ta'

// The classic ta functions give the numbers they always gave: the golden file
// holds what they computed for these bars, and each must reproduce it exactly.

interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
interface Golden { candles: Candle[]; results: Record<string, unknown> }

async function load(): Promise<Golden> {
  const fsModule = 'node:fs'
  const { readFileSync } = await import(/* @vite-ignore */ fsModule) as { readFileSync(path: URL, encoding: 'utf8'): string }
  return JSON.parse(readFileSync(new URL('./classic-ta-golden.json', import.meta.url), 'utf8')) as Golden
}

const golden = await load()
const candles = golden.candles
const columns = candlesToColumns(candles)
const close = candles.map((c) => c.close)
// The same closes with a gap in the middle: the classic engine's averages start again after it.
const gappy = close.map((v, i) => (i >= 120 && i < 126 ? null : v))
const bound = boundTa(columns, TA as unknown as EngineTa)
const want = (name: string): unknown => {
  const value = golden.results[name]
  if (value === undefined) throw new Error(`The golden file has no ${name}`)
  return value
}

describe('ta functions ported from the classic engine', () => {
  it('has bars to check them on, with volume', () => {
    expect(candles).toHaveLength(180)
    expect(candles.every((c) => c.volume > 0 && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close))).toBe(true)
  })

  it('macd: the line, the signal and the histogram, with a gap in its input', () => {
    expect(macd(close, 12, 26, 9)).toEqual(want('macd(close,12,26,9)'))
    expect(macd(gappy, 5, 10, 4)).toEqual(want('macd(gappy,5,10,4)'))
  })

  it('bb and bbw: the basis and the bands around it, and their width', () => {
    expect(bb(close, 20, 2)).toEqual(want('bb(close,20,2)'))
    expect(bb(gappy, 10, 1.5)).toEqual(want('bb(gappy,10,1.5)'))
    expect(bbw(close, 20, 2)).toEqual(want('bbw(close,20,2)'))
  })

  it('cross, variance and valuewhen', () => {
    const quick = sma(close, 5)
    const slow = sma(close, 20)
    expect(cross(quick, slow)).toEqual(want('cross(sma5,sma20)'))
    expect(variance(close, 14)).toEqual(want('variance(close,14)'))
    const over = crossover(quick, slow)
    expect(valuewhen(over, close, 0)).toEqual(want('valuewhen(over,close,0)'))
    expect(valuewhen(over, close, 2)).toEqual(want('valuewhen(over,close,2)'))
  })

  it('the ones on the chart’s own bars: vwap, mfi, obv, psar and the pivots', () => {
    expect(bound.vwap()).toEqual(want('vwap()'))
    expect(bound.mfi(14)).toEqual(want('mfi(14)'))
    expect(bound.obv()).toEqual(want('obv()'))
    expect(bound.psar()).toEqual(want('psar()'))
    expect(bound.psar(0.01, 0.03, 0.3)).toEqual(want('psar(0.01,0.03,0.3)'))
    expect(bound.pivothigh(3, 3)).toEqual(want('pivothigh(3,3)'))
    expect(bound.pivotlow(5, 2)).toEqual(want('pivotlow(5,2)'))
  })

  it('dmi, adx and supertrend', () => {
    expect(bound.dmi(14)).toEqual(want('dmi(14)'))
    expect(bound.dmi(10, 5)).toEqual(want('dmi(10,5)'))
    expect(bound.adx(14)).toEqual(want('adx(14)'))
    expect(bound.supertrend(10, 3)).toEqual(want('supertrend(10,3)'))
    expect(bound.supertrend(7, 2.5)).toEqual(want('supertrend(7,2.5)'))
  })

  it('tr(), atr(length) and vwma(src, length) as the classic engine called them', () => {
    expect(bound.tr()).toEqual(want('tr()'))
    expect(bound.atr(14)).toEqual(want('atr(14)'))
    expect(bound.vwma(close, 20)).toEqual(want('vwma(close,20)'))
  })

  it('leaves the engine’s own forms of tr, atr and vwma as they were', () => {
    const { high, low } = columns
    expect(bound.tr(high, low, columns.close)).toEqual(TA.tr(high, low, columns.close))
    expect(bound.atr(high, low, columns.close, 14)).toEqual(TA.atr(high, low, columns.close, 14))
    expect(bound.vwma(columns.close, columns.volume, 20)).toEqual(TA.vwma(columns.close, columns.volume, 20))
  })
})

describe('the same functions in a script', () => {
  const run = (source: string): Array<(number | null)[]> => {
    const raw = runScript(compileScript(source), {}, columns)
    return raw.outputs.map((output) => Array.from(output.values as ArrayLike<number | null>, (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)))
  }
  const asNumbers = (series: unknown): Array<number | null> => (series as Array<number | null>).map((value) => (typeof value === 'number' ? value : null))

  it('call them as the classic engine’s scripts did, and plot what they give', () => {
    const [line, signal, hist, upper, super_, direction, atr14, adx14, mfi14] = run(`
      const { macd, signal, hist } = ta.macd(close, 12, 26, 9)
      const { upper } = ta.bb(close, 20, 2)
      const st = ta.supertrend(10, 3)
      plot(macd); plot(signal); plot(hist); plot(upper)
      plot(st.supertrend); plot(st.direction)
      plot(ta.atr(14)); plot(ta.adx(14)); plot(ta.mfi(14))
    `)
    const macdWant = want('macd(close,12,26,9)') as { macd: number[]; signal: number[]; hist: number[] }
    expect(line).toEqual(asNumbers(macdWant.macd))
    expect(signal).toEqual(asNumbers(macdWant.signal))
    expect(hist).toEqual(asNumbers(macdWant.hist))
    expect(upper).toEqual(asNumbers((want('bb(close,20,2)') as { upper: number[] }).upper))
    const stWant = want('supertrend(10,3)') as { supertrend: number[]; direction: number[] }
    expect(super_).toEqual(asNumbers(stWant.supertrend))
    expect(direction).toEqual(asNumbers(stWant.direction))
    expect(atr14).toEqual(asNumbers(want('atr(14)')))
    expect(adx14).toEqual(asNumbers(want('adx(14)')))
    expect(mfi14).toEqual(asNumbers(want('mfi(14)')))
  })

  it('a script written the engine’s own way (series in, series out) still works with the same names', () => {
    const [atr, vwma] = run(`
      plot(ta.atr(high, low, close, 14))
      plot(ta.vwma(close, volume, 20))
    `)
    expect(atr!.filter((value) => value !== null).length).toBeGreaterThan(100)
    expect(vwma!.filter((value) => value !== null).length).toBeGreaterThan(100)
  })

  it('has every one of them under ta, and the shared ta stays frozen', () => {
    const names = ['macd', 'bb', 'bbw', 'cross', 'variance', 'valuewhen', 'vwap', 'mfi', 'dmi', 'adx', 'supertrend', 'obv', 'psar', 'pivothigh', 'pivotlow']
    const [present] = run(`
      const present = [${names.map((name) => `typeof ta.${name} === 'function'`).join(', ')}].filter(Boolean).length
      plot(close.map(() => present))
    `)
    expect(present![0]).toBe(names.length)
    expect(Object.isFrozen(TA)).toBe(true)
    for (const name of ['macd', 'bb', 'cross', 'variance', 'valuewhen']) expect(typeof (TA as Record<string, unknown>)[name]).toBe('function')
  })
})
