import { describe, expect, it, vi } from 'vitest'
import { makeCandles } from '../indicators/__fixtures__/candles'
import { getIndicator } from '../indicators/index'
import { builtinIndicators, defineCustomIndicator, resolveIndicator } from './indicators'
import type { BarData } from './types'

const candles = makeCandles(300)

describe('the built-in indicators', () => {
  const list = builtinIndicators()

  it('are all there, each under its own name', () => {
    expect(list).toHaveLength(112)
    const names = list.flatMap((info) => [info.name, ...info.aliases])
    expect(new Set(names).size).toBe(names.length)
  })

  it('every one resolves by its name, in any case, and runs on bars', () => {
    for (const info of list) {
      const resolved = resolveIndicator(info.name)
      expect(resolved, info.name).not.toBeNull()
      expect(resolveIndicator(info.name.toLowerCase())).toBe(resolved)
      const definition = getIndicator(resolved!.id)
      const params = Object.fromEntries(definition!.params.map((param) => [param.key, param.default]))
      const result = definition!.run ? definition!.run(candles, params) : { outputs: definition!.compute(candles, params) }
      expect(Array.isArray(result.outputs), info.name).toBe(true)
    }
  })

  it('answer to their common names too', () => {
    expect(resolveIndicator('VOL')?.id).toBe('volume')
    expect(resolveIndicator('MA')?.id).toBe('sma')
    expect(resolveIndicator('BOLL')?.id).toBe('bollinger')
    expect(resolveIndicator('bb')?.id).toBe('bollinger')
    expect(resolveIndicator('RSI')?.id).toBe('rsi')
  })

  it('an unknown name is no indicator', () => {
    expect(resolveIndicator('NOPE')).toBeNull()
    expect(resolveIndicator('')).toBeNull()
  })
})

describe('a custom indicator', () => {
  const bars = (resolved: ReturnType<typeof resolveIndicator>) => getIndicator(resolved!.id)!.compute(candles, {})

  it('gets the bars as BarData, oldest first, and its inputs', () => {
    let seen: { first: BarData; length: number; params: Record<string, number> } | null = null
    defineCustomIndicator('SEE', (data, params) => {
      seen = { first: data[0], length: data.length, params: { ...params } }
      return data.map((bar) => bar.close)
    }, { params: { length: 7 } })
    const outputs = bars(resolveIndicator('SEE'))
    expect(seen!.first.timestamp).toBe(candles[0].time)
    expect(seen!.length).toBe(candles.length)
    expect(seen!.params).toEqual({ length: 7 })
    expect(outputs).toHaveLength(1)
    expect(outputs[0].values[5]).toBe(candles[5].close)
  })

  it('keeps its function\'s text for the legend\'s { }; a bound function has none to show', () => {
    const calc = (data: readonly BarData[]): number[] => data.map((bar) => bar.close * 2)
    defineCustomIndicator('TWICE', calc)
    expect(getIndicator(resolveIndicator('TWICE')!.id)!.source).toBe(calc.toString())
    defineCustomIndicator('BOUND', calc.bind(null))
    expect(getIndicator(resolveIndicator('BOUND')!.id)!.source).toBeUndefined()
  })

  it('draws one line per key when it returns several', () => {
    defineCustomIndicator('BAND', (data) => ({ upper: data.map((bar) => bar.high), lower: data.map((bar) => bar.low) }), { colors: ['#111111', '#222222'] })
    const outputs = bars(resolveIndicator('BAND'))
    expect(outputs.map((output) => [output.name, output.color])).toEqual([['upper', '#111111'], ['lower', '#222222']])
  })

  it('a short answer leaves gaps, a long one is cut, and anything not a number is a gap', () => {
    defineCustomIndicator('SHORT', () => [1, Number.NaN, null, undefined, 5])
    const values = bars(resolveIndicator('SHORT'))[0].values
    expect(values.slice(0, 6)).toEqual([1, null, null, null, 5, null])
    expect(values).toHaveLength(candles.length)
    defineCustomIndicator('LONG', () => new Array(candles.length + 50).fill(2))
    expect(bars(resolveIndicator('LONG'))[0].values).toHaveLength(candles.length)
  })

  it('defined again under the same name, the new function is the one that runs', () => {
    defineCustomIndicator('AGAIN', () => [1])
    defineCustomIndicator('AGAIN', () => [2])
    expect(bars(resolveIndicator('AGAIN'))[0].values[0]).toBe(2)
  })

  it('cannot take a built-in name, and needs a name and a function', () => {
    expect(() => defineCustomIndicator('RSI', () => [])).toThrow(/built-in/)
    expect(() => defineCustomIndicator('vol', () => [])).toThrow(/built-in/)
    expect(() => defineCustomIndicator('', () => [])).toThrow(/name/)
    expect(() => defineCustomIndicator('X', 5 as never)).toThrow(/function/)
  })

  it('a function that throws: the error reaches the layer, which skips that indicator', () => {
    defineCustomIndicator('BROKEN', () => { throw new Error('bad maths') })
    expect(() => bars(resolveIndicator('BROKEN'))).toThrow('bad maths')
    expect(vi.isMockFunction(console.warn)).toBe(false)
  })
})
