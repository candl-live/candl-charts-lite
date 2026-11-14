import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'
import { callTracker, locateFailedCall, trackCalls } from './call-locate'
import { candlesToColumns, compileScript, compileTrackedScript, declareScript, isBuiltinName, runScript } from './engine'

// Safari's engine names no place in the script for an error raised inside a
// built-in, so the place is found by running the script again with
// its calls marked. These run in Node, whose stack would name the place
// anyway: the place here comes from the marks alone.

const columns = candlesToColumns(Array.from({ length: 400 }, (_, index) => ({ time: index * 60_000, open: 10, high: 12, low: 9, close: 11 + (index % 3), volume: 5 })))

function locate(source: string) {
  return locateFailedCall(source, parse, compileTrackedScript, (compiled) => { runScript(compiled, {}, columns) })
}

describe('marking a script\'s calls', () => {
  it('wraps every call, inner ones inside outer ones, and leaves the script doing what it did', () => {
    const tracked = trackCalls('const x = ta.sma(nz(close), 2)\nplot(x)', parse)!
    expect(tracked.calls).toEqual([
      { line: 1, column: 11, callee: 'ta.sma' },
      { line: 1, column: 18, callee: 'nz' },
      { line: 2, column: 1, callee: 'plot' },
    ])
    expect(tracked.body).toBe('const x = __candlOut(__candlIn(0), ta.sma(__candlOut(__candlIn(1), nz(close)), 2))\n__candlOut(__candlIn(2), plot(x))')
    const plain = runScript(compileScript('const x = ta.sma(nz(close), 2)\nplot(x)'), {}, columns)
    const marked = runScript(compileTrackedScript(tracked.body, callTracker().enter, callTracker().leave), {}, columns)
    expect(Array.from(marked.outputs[0].values as Float64Array)).toEqual(Array.from(plain.outputs[0].values as Float64Array))
  })

  it('a call of a call, a new, and an optional chain', () => {
    const source = 'const f = () => () => 1\nf()()\nconst d = new Date(0)\nconst o = null\no?.a.b()\nplot(close)'
    const tracked = trackCalls(source, parse)!
    expect(tracked.body).toContain('__candlOut(__candlIn(0), __candlOut(__candlIn(1), f())())')
    expect(tracked.body).toContain('__candlOut(__candlIn(2), new Date(0))')
    // The chain's call is left alone: wrapping it would make it throw for a null `o`.
    expect(tracked.body).toContain('o?.a.b()')
    const tracker = callTracker()
    expect(() => runScript(compileTrackedScript(tracked.body, tracker.enter, tracker.leave), {}, columns)).not.toThrow()
  })

  it('says nothing for a script that does not parse', () => {
    expect(trackCalls('plot(', parse)).toBeNull()
  })
})

describe('the call a failed run came from', () => {
  it('a bad plotshape call on line 9', () => {
    const found = locate('const up = close > open\n\n\n\n\n\n\nplot(close)\nplotshape(5)')
    expect(found?.call).toEqual({ line: 9, column: 1, callee: 'plotshape' })
    expect((found?.error as Error).message).toBe('plotshape() needs a series of true/false values.')
  })

  it('ta.sma() with nothing in it on line 6, a built-in', () => {
    const found = locate('// @name x\n\n\nconst a = 1\n\nconst s = ta.sma()\nplot(s)')
    expect(found?.call).toMatchObject({ line: 6, callee: 'ta.sma' })
    expect(found?.error).toBeInstanceOf(TypeError)
    expect(isBuiltinName('ta.sma')).toBe(true)
    expect(isBuiltinName('mine')).toBe(false)
  })

  it('plot() and plot("x"), and fill() with a missing series', () => {
    expect(locate('const a = close\nplot()')?.call).toMatchObject({ line: 2, callee: 'plot' })
    expect((locate('plot("x")')?.error as Error).message).toBe('plot() needs a series of numbers, such as close or ta.sma(close, 14).')
    expect((locate('plot(close)\nfill(close)')?.error as Error).message).toBe('fill() needs a second series to fill to, such as close or ta.sma(close, 14).')
    expect(locate('plot(close)\nfill(close)')?.call.line).toBe(2)
  })

  it('a built-in called inside the script\'s own function names that line, the innermost', () => {
    const source = 'function mark(x) {\n  return plotshape(x)\n}\nplot(close)\n\n\n\n\n\n\n\nmark(5)'
    expect(locate(source)?.call).toMatchObject({ line: 2, callee: 'plotshape' })
  })

  it('on the first and the last line, and near the end of a long script', () => {
    expect(locate('plotshape(5)\nplot(close)')?.call.line).toBe(1)
    const long = Array.from({ length: 498 }, (_, index) => `const v${index} = ta.sma(close, ${index + 2})`).join('\n')
    expect(locate(`${long}\nplot(close)\nplotshape(5)`)?.call.line).toBe(500)
  })

  it('a mistake that happens only on a later bar', () => {
    const source = 'const out = []\nfor (let i = 0; i < close.length; i++) {\n  if (i === 300) plotshape(i)\n  out.push(close[i])\n}\nplot(out)'
    expect(locate(source)?.call).toMatchObject({ line: 3, callee: 'plotshape' })
  })

  it('a script error the script caught does not stand in for the one that failed', () => {
    const source = 'try { plotshape(1) } catch (e) {}\nplot(close)\nplot("x")'
    expect(locate(source)?.call).toMatchObject({ line: 3, callee: 'plot' })
  })

  it('a declaration that fails (an input.select whose default is not a choice)', () => {
    const source = 'const a = 1\nconst kind = input.select("kind", "Kind", ["a", "b"], "c")\nplot(close)'
    expect(() => declareScript(source)).toThrow('Input "kind": default must be one of a, b.')
    const found = locateFailedCall(source, parse, compileTrackedScript, (compiled) => { declareScript(source, compiled) })
    expect(found?.call).toMatchObject({ line: 2, callee: 'input.select' })
  })

  it('nothing when the run does not fail again', () => {
    expect(locate('plot(close)')).toBeNull()
  })
})
