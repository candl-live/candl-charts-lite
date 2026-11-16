import { describe, expect, it } from 'vitest'
import { makeCandles } from '../__fixtures__/candles'
import golden from '../__fixtures__/legacy-golden.json'
import { LEGACY_BARS } from '../__fixtures__/legacy-cases'
import { INDICATORS, getIndicator } from '../index'
import { defaultParams } from '../runtime'
import { BUILTIN_SCRIPTS } from '../scripts'
import type { IndicatorOutput } from '../types'
import { candlesToColumns, compileScript, declareScript, runScript } from './engine'
import { ema, rma, sma, stdev } from './stdlib/ta'
import { validateOutputs } from './validate'
import { boxedOutputs } from '../__fixtures__/series'

interface GoldenOutput { name: string; style: string; color: string; signed: boolean; values: (number | null)[] }
interface GoldenDef {
  label: string; shortLabel: string; placement: string; range: [number, number] | null
  params: unknown[]
  cases: { params: Record<string, number>; outputs: GoldenOutput[] }[]
}
const GOLDEN = golden as unknown as Record<string, GoldenDef>
/** Early built-ins whose output or inputs deliberately changed to match
 *  the usual built-in of the same name:
 *  VWAP restarts each anchor period and has bands; the others took the usual
 *  defaults, inputs, plots and edge cases. Their golden files now cover them. */
const SUPERSEDED = new Set([
  'vwap', 'sma', 'ema', 'wma', 'hma', 'bollinger', 'keltner', 'donchian', 'supertrend',
  'rsi', 'macd', 'stochastic', 'cci', 'williamsr', 'roc', 'mfi', 'ao', 'adx', 'atr', 'obv', 'cvd',
])

function expectMatchesGolden(actual: IndicatorOutput[], expected: GoldenOutput[]): void {
  expect(actual.map((o) => [o.name, o.style ?? 'line', o.color, o.signed ?? false]))
    .toEqual(expected.map((o) => [o.name, o.style, o.color, o.signed]))
  actual.forEach((output, k) => {
    const want = expected[k].values
    expect(output.values.length).toBe(want.length)
    for (let i = 0; i < want.length; i++) {
      const got = output.values[i]
      const a = got !== null && Number.isFinite(got) ? got : null
      const b = want[i]
      if (b === null) expect(a, `${output.name}[${i}]`).toBeNull()
      else expect(Math.abs((a as number) - b), `${output.name}[${i}]`).toBeLessThan(1e-9 * Math.max(1, Math.abs(b)))
    }
  })
}

// The golden fixture is the first 22 built-ins' output, frozen before they were
// written as scripts (and checked identical to the code before).
describe('built-in scripts match their frozen outputs', () => {
  const candles = makeCandles(LEGACY_BARS)

  it('every built-in is a script, and the first 22 ids are all still built-ins', () => {
    const ids = new Set(INDICATORS.map((def) => def.id))
    for (const id of Object.keys(GOLDEN)) expect(ids.has(id), id).toBe(true)
    for (const def of INDICATORS) expect(def.script, def.id).toBeDefined()
  })

  for (const [id, want] of Object.entries(GOLDEN)) {
    // Rewritten to the usual logic since; its own test (vwap.test.ts) covers it.
    if (SUPERSEDED.has(id)) continue
    it(`${id}: declare pass (label, placement, range, params)`, () => {
      const def = getIndicator(id)!
      expect([def.label, def.shortLabel, def.placement, def.range ?? null]).toEqual([want.label, want.shortLabel, want.placement, want.range])
      // `source` (a price-source input, which the legend leaves out) is newer than the TS defs.
      const declared = JSON.stringify(def.params, (key, value: unknown) => (key === 'source' && value === true ? undefined : value))
      expect(JSON.parse(declared)).toEqual(JSON.parse(JSON.stringify(want.params)))
    })

    it(`${id}: outputs`, () => {
      const def = getIndicator(id)!
      for (const testCase of want.cases) expectMatchesGolden(def.compute(candles, testCase.params), testCase.outputs)
    })
  }

  it('a stored param outside the declared bounds is clamped', () => {
    const def = getIndicator('rsi')!
    const clamped = def.compute(candles, { period: 9999, source: 0 })
    expect(clamped[0].values).toEqual(def.compute(candles, { period: 500, source: 0 })[0].values)
  })

  it('every shipped original declares cleanly', () => {
    for (const script of BUILTIN_SCRIPTS) expect(() => declareScript(script.source)).not.toThrow()
  })

  it('defaults in the menu match the stored-instance keys', () => {
    expect(defaultParams(getIndicator('cci')!)).toEqual({ period: 20, source: 5, maType: 1, maLength: 14, bbMult: 2 })
  })
})

describe('ta stdlib', () => {
  it('sma needs a full window of valid values', () => {
    expect(sma([1, 2, 3, null, 5, 6, 7], 3)).toEqual([null, null, 2, null, null, null, 6])
  })

  it('ema seeds with the SMA and carries state across gaps (no reset)', () => {
    const out = ema([1, 2, 3, null, 4], 3)
    expect(out.slice(0, 4)).toEqual([null, null, 2, null])
    expect(out[4]).toBeCloseTo(2 + (4 - 2) * 0.5, 12)
  })

  it('rma uses alpha = 1/len', () => {
    const out = rma([2, 4, 6, 10], 2)
    expect(out).toEqual([null, 3, 4.5, 7.25])
  })

  it('stdev is the population standard deviation', () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9], 8)[7]).toBeCloseTo(2, 12)
  })

  it('accepts Float64Array columns with NaN as na', () => {
    expect(sma(new Float64Array([1, NaN, 3, 4]), 2)).toEqual([null, null, null, 3.5])
  })
})

describe('script engine', () => {
  const columns = candlesToColumns(makeCandles(200))

  it('ta.* is frozen: a script that assigns to it throws, and the next script is unaffected', () => {
    const vandal = compileScript('ta.sma = () => []; plot(close)')
    expect(() => runScript(vandal, {}, columns)).toThrow(TypeError)
    const nested = compileScript('ta.sma.x = 1; plot(close)')
    expect(() => runScript(nested, {}, columns)).toThrow(TypeError)
    const honest = runScript(compileScript('plot(ta.sma(close, 5))'), {}, columns)
    expect(Number.isFinite(validateOutputs(honest.outputs, 200)[0].values[4])).toBe(true)
  })

  it('a script writing into a column does not change the next run', () => {
    runScript(compileScript('close.fill(0); plot(close)'), {}, columns)
    expect(columns.close[10]).not.toBe(0)
  })

  it('rejects dynamic import, including with comments in between', () => {
    expect(() => compileScript('import("https://example.com/x.js")')).toThrow(/import/)
    expect(() => compileScript('import /* hi */ ("x")')).toThrow(/import/)
    expect(() => compileScript('const m = import.meta')).toThrow(/import/)
    expect(() => compileScript('const reimported = 1; plot(close)')).not.toThrow()
  })

  it('shadows network and eval globals inside the script', () => {
    const probe = compileScript('plot(close, { name: [typeof fetch, typeof self, typeof globalThis, typeof Function, typeof postMessage].join(",") })')
    expect(validateOutputs(runScript(probe, {}, columns).outputs, 200)[0].name).toBe('undefined,undefined,undefined,undefined,undefined')
  })

  it('validates input keys', () => {
    expect(() => declareScript("input.int('a', 'A', 1); input.int('a', 'B', 2)")).toThrow(/twice/)
    expect(() => declareScript("input.int('bad key', 'A', 1)")).toThrow(/identifier/)
  })

  it('input.bool and input.float declare and read stored values', () => {
    const source = "const on = input.bool('show', 'Show', true); const k = input.float('k', 'K', 1.5, { min: 0, max: 3 }); plot(close.map(() => on ? k : -k))"
    const { params } = declareScript(source)
    expect(params.map((p) => [p.key, p.default])).toEqual([['show', 1], ['k', 1.5]])
    const out = validateOutputs(runScript(compileScript(source), { show: 0, k: 9 }, columns).outputs, 200)
    expect(out[0].values[0]).toBe(-3)
  })

  it('still runs scripts written for the first custom-indicator API', () => {
    const legacy = 'const average = sma(close, 20); plot(average, { name: "Custom MA", color: "#f2b84b", lineWidth: 2 }); histogram(change(close), { name: "chg" })'
    const out = validateOutputs(runScript(compileScript(legacy), {}, columns).outputs, 200)
    expect(out.map((o) => o.name)).toEqual(['Custom MA', 'chg'])
    expect(out[0].values[19]).toBeCloseTo(sma(columns.close, 20)[19] as number, 12)
  })
})

describe('performance (in-process, 50k bars)', () => {
  it('every built-in, full compute', { timeout: 30_000 }, () => {
    const candles = makeCandles(50_000)
    const defs = INDICATORS
    for (const def of defs) def.compute(candles, defaultParams(def)) // warm up the JIT
    const runs = 3
    const start = performance.now()
    for (let r = 0; r < runs; r++) for (const def of defs) def.compute(candles, defaultParams(def))
    const ms = (performance.now() - start) / runs
    console.info(`[perf] all ${defs.length} built-ins over 50k bars: ${ms.toFixed(1)} ms per pass (in-process, incl. column build + validation)`)
    expect(ms).toBeLessThan(5_000)
  })
})

describe('lineDiff', () => {
  it('marks removed and added lines and keeps the rest', async () => {
    const { lineDiff } = await import('./diff')
    const diff = lineDiff('a\nb\nc\nd', 'a\nB\nc\nd\ne')
    expect(diff).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'del', text: 'b' },
      { kind: 'add', text: 'B' },
      { kind: 'same', text: 'c' },
      { kind: 'same', text: 'd' },
      { kind: 'add', text: 'e' },
    ])
    expect(lineDiff('x\ny', 'x\ny').every((line) => line.kind === 'same')).toBe(true)
  })

  it('falls back to remove-all/add-all past the size cap', async () => {
    const { lineDiff } = await import('./diff')
    expect(lineDiff('a\nb', 'c\nd', 4).map((line) => line.kind)).toEqual(['del', 'del', 'add', 'add'])
  })
})

describe('script primitives: inputs, offsets and levels', () => {
  const columns = candlesToColumns(makeCandles(60))
  const run = async (source: string, params: Record<string, number> = {}) => {
    const { validateResult } = await import('./validate')
    const result = validateResult(runScript(compileScript(source), params, columns), 60)
    return { ...result, outputs: boxedOutputs(result.outputs) }
  }

  it('hline and bgfill come back as levels and level fills, with defaults filled in', async () => {
    const result = await run("hline(70, { name: 'Upper', color: '#787B86' }); hline(30, { dash: 'dotted' }); bgfill(70, 30, { color: '#7E57C2' }); plot(close)")
    expect(result.levels).toEqual([
      { value: 70, dash: 'dashed', name: 'Upper', color: '#787B86' },
      { value: 30, dash: 'dotted' },
    ])
    expect(result.levelFills).toEqual([{ from: 70, to: 30, color: '#7E57C2', opacity: 0.1 }])
  })

  it('a script may draw only levels', async () => {
    expect((await run('hline(0)')).outputs).toEqual([])
  })

  it('offset shifts a plot by whole bars, dropping what falls off either end', async () => {
    const result = await run("const v = new Array(bar_count).fill(null).map((_, i) => i); plot(v, { offset: 2 }); plot(v, { offset: -3 })")
    expect(result.outputs[0].values.slice(0, 4)).toEqual([null, null, 0, 1])
    expect(result.outputs[1].values.slice(0, 2)).toEqual([3, 4])
    expect(result.outputs[1].values.slice(-3)).toEqual([null, null, null])
  })

  it('per-bar colors are kept when they are real colors and dropped otherwise', async () => {
    const result = await run("plot(close, { colors: new Array(bar_count).fill(null).map((_, i) => i === 0 ? '#ff0000' : i === 1 ? 'url(javascript:x)' : null) })")
    expect(result.outputs[0].colors?.slice(0, 3)).toEqual(['#ff0000', null, null])
  })

  it('input.ma and input.select store an index and hand the script the name', async () => {
    const source = "const t = input.ma('maType', 'MA type', 'EMA'); const m = input.select('mode', 'Mode', ['Up', 'Down'], 'Down'); plot(close, { name: t + '/' + m })"
    const { params } = declareScript(source)
    expect(params.map((p) => [p.key, p.default, p.options?.map((o) => o.label)])).toEqual([
      ['maType', 1, ['SMA', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA']],
      ['mode', 1, ['Up', 'Down']],
    ])
    expect((await run(source)).outputs[0].name).toBe('EMA/Down')
    expect((await run(source, { maType: 3, mode: 0 })).outputs[0].name).toBe('WMA/Up')
    expect((await run(source, { maType: 99 })).outputs[0].name).toBe('EMA/Down') // out of range: the default
  })

  it('//@category and //@needs volume reach the definition', async () => {
    const { scriptIndicatorDefinition } = await import('./definition')
    const def = scriptIndicatorDefinition('x', '//@name X\n//@category Volume\n//@needs volume\nplot(volume)')
    expect([def.category, def.needsVolume]).toEqual(['Volume', true])
  })
})

describe('script scoping', () => {
  it('a script may declare a variable named like a shadowed global', () => {
    const columns = candlesToColumns(makeCandles(20))
    const out = runScript(compileScript('const window = 3; const fetch = 1; plot(ta.sma(close, window + fetch))'), {}, columns)
    expect(Number.isFinite(validateOutputs(out.outputs, 20)[0].values[3])).toBe(true)
  })

  it('highest/lowest agree with a plain scan, including across gaps', async () => {
    const { highest, lowest } = await import('./stdlib/ta')
    const src = [5, 3, 8, null, 2, 9, 9, 1, 4, 7, 7, 2]
    const scan = (n: number, max: boolean) => src.map((_, i) => {
      if (i < n - 1) return null
      const w = src.slice(i - n + 1, i + 1)
      return w.some((x) => x === null) ? null : (max ? Math.max : Math.min)(...(w as number[]))
    })
    for (const n of [1, 2, 3, 4]) {
      expect(highest(src, n)).toEqual(scan(n, true))
      expect(lowest(src, n)).toEqual(scan(n, false))
    }
  })
})

describe('script primitives: plots past the last candle', () => {
  const columns = candlesToColumns(makeCandles(40))
  const run = async (source: string) => {
    const { validateResult } = await import('./validate')
    const result = validateResult(runScript(compileScript(source), {}, columns), 40)
    return { ...result, outputs: boxedOutputs(result.outputs) }
  }

  it('a positive offset extends the plot past the last candle', async () => {
    const result = await run("plot(close.map((x) => x), { name: 'shifted', offset: 5 })")
    expect(result.outputs[0].values).toHaveLength(45)
    expect(result.outputs[0].values[44]).toBe(columns.close[39])
    expect(result.outputs[0].values[4]).toBeNull()
  })

  it('accepts the new plot styles and dash styles', async () => {
    const result = await run("plot(close, { style: 'circles' }); plot(close, { style: 'stepline', lineStyle: 'dashed' }); plot(close, { style: 'columns' }); plot(close, { style: 'bogus' })")
    expect(result.outputs.map((o) => o.style)).toEqual(['circles', 'stepline', 'columns', 'line'])
    expect(result.outputs[1].lineStyle).toBe('dashed')
  })

  it('plotshape turns a true/false series into markers', async () => {
    const result = await run("const up = new Array(bar_count).fill(false); up[3] = up[7] = true; plotshape(up, { location: 'belowbar', shape: 'triangleUp', color: '#089981', text: 'B' })")
    expect(result.outputs).toEqual([])
    expect(result.shapes?.markers).toEqual([
      { index: 3, position: 'below', shape: 'triangleUp', color: '#089981', text: 'B' },
      { index: 7, position: 'below', shape: 'triangleUp', color: '#089981', text: 'B' },
    ])
  })

  it('line, label, box and marker validate their fields; bad ones are dropped', async () => {
    const result = await run([
      "line(1, 100, 30, 110, { color: '#ff0000', dash: 'dotted', extend: 'right' })",
      "line(1, 'x', 2, 3)",
      "label(5, 101, 'H', { anchor: 'below' })",
      "box(2, 99, 9, 102, { fill: '#2962FF', fillOpacity: 0.2, border: 'url(x)' })",
      "marker(4, { position: 'price', price: 100, shape: 'diamond' })",
      "marker(4, { position: 'price' })",
    ].join('\n'))
    expect(result.shapes?.lines).toEqual([{ i1: 1, p1: 100, i2: 30, p2: 110, color: '#ff0000', width: 1, dash: 'dotted', extend: 'right' }])
    expect(result.shapes?.labels).toEqual([{ index: 5, price: 101, text: 'H', color: '#2962FF', textColor: '#ffffff', anchor: 'below' }])
    expect(result.shapes?.boxes).toEqual([{ i1: 2, p1: 99, i2: 9, p2: 102, fill: '#2962FF', fillOpacity: 0.2 }])
    expect(result.shapes?.markers).toEqual([{ index: 4, position: 'price', price: 100, shape: 'diamond', color: '#2962FF' }])
  })

  it('shape caps stop a runaway script', () => {
    expect(() => runScript(compileScript('for (let i = 0; i < 1e6; i++) label(1, 1, "x")'), {}, columns)).toThrow(/at most 1000 labels/)
  })

  it('barcolor becomes a barcolor output that carries only colors', async () => {
    const result = await run("barcolor(close.map(() => 0).length ? new Array(bar_count).fill('#ff0000') : [])")
    expect(result.outputs[0].style).toBe('barcolor')
    expect(result.outputs[0].colors?.[0]).toBe('#ff0000')
  })

  it('a script that draws nothing is a valid, empty result (the editor preview flags it)', async () => {
    const result = await run('const x = 1')
    expect([result.outputs, result.levels, result.shapes]).toEqual([[], [], undefined])
  })
})
