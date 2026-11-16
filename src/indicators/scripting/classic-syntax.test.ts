import { describe, expect, it } from 'vitest'
import { CLASSIC_SCRIPTS } from '../__fixtures__/classic-scripts'
import { candlesToColumns, compileScript, runScript } from './engine'
import { validateResult } from './validate'
import { boxedOutputs } from '../__fixtures__/series'

// The classic language: what its scripts call, and how they say it, so they draw as they
// always have: bgcolor, plotchar and
// plotarrow, color.*, str.*, array.* and math's avg, pi and e; plotshape's 'above'/'below' and 'triangleup'; a color
// for each bar given as `color`; a fill's `opacity`; a line's `dashed`, a box's and a label's own options.

const candles = [1, 2, 3, 4, 5].map((close, i) => ({ time: i * 60_000, open: close, high: close + 1, low: close - 1, close, volume: 10 }))
const columns = candlesToColumns(candles)
const run = (code: string) => {
  const result = validateResult(runScript(compileScript(code), {}, columns), columns.close.length)
  return { ...result, outputs: boxedOutputs(result.outputs) }
}

describe('drawing as the classic syntax did', () => {
  it('bgcolor tints the bars it gives a color, and draws nothing else; calls add up, the last color winning', () => {
    const result = run("bgcolor(close.map((c, i) => (i % 2 === 0 ? '#10203040' : null)))\nbgcolor([null, '#fff', null, null, 'red'])")
    expect(result.outputs).toHaveLength(1)
    expect(result.outputs[0]).toMatchObject({ style: 'bgcolor', name: 'background' })
    expect(result.outputs[0]!.colors).toEqual(['#10203040', '#fff', '#10203040', null, 'red'])
    expect(result.outputs[0]!.values.every((value) => value === null)).toBe(true)
  })

  it('bgcolor wants a color for each bar, and says so', () => {
    expect(() => run('bgcolor(["#fff", "#000"])')).toThrow('bgcolor() has 2 values but the chart has 5 bars')
    expect(() => run('bgcolor("#fff")')).toThrow('bgcolor() expects an array of colors, one per bar')
  })

  it('plotshape reads the earlier location and shape names: below, triangleup', () => {
    const result = run("plotshape(close.map((c) => c > 3), { shape: 'triangleup', location: 'below', color: '#089981' })")
    expect(result.shapes?.markers).toEqual([
      expect.objectContaining({ index: 3, position: 'below', shape: 'triangleUp', color: '#089981' }),
      expect.objectContaining({ index: 4, position: 'below', shape: 'triangleUp', color: '#089981' }),
    ])
    expect(run("plotshape(close.map(() => true), { shape: 'xcross' })").shapes?.markers[0]).toMatchObject({ shape: 'cross', position: 'above' })
    expect(run("plotshape(close.map(() => true), { shape: 'flag' })").shapes?.markers[0]).toMatchObject({ shape: 'flag' })
  })

  it('plotchar puts a character above (or below) each bar where its condition holds', () => {
    const result = run("plotchar(close.map((_, i) => i === 2), { char: '✓' })")
    expect(result.shapes?.markers).toEqual([expect.objectContaining({ index: 2, position: 'above', shape: 'char', char: '✓' })])
    expect(run("plotchar(close.map((_, i) => i === 0 ? 1 : 0), { location: 'below' })").shapes?.markers).toEqual([
      expect.objectContaining({ index: 0, position: 'below', shape: 'char', char: '●' }),
    ])
    // One or two characters, an emoji being one.
    expect(run("plotchar(close.map((_, i) => i === 1), { char: '🚀🚀🚀' })").shapes?.markers[0]).toMatchObject({ char: '🚀🚀' })
  })

  it('plotarrow draws an up arrow where its series is over zero and a down arrow where under, skipping zero and gaps', () => {
    expect(run('plotarrow(ta.change(close))').shapes?.markers.map((marker) => [marker.index, marker.shape, marker.position])).toEqual([
      [1, 'arrowUp', 'above'], [2, 'arrowUp', 'above'], [3, 'arrowUp', 'above'], [4, 'arrowUp', 'above'],
    ])
    const mixed = run("plotarrow([0, 2, -1, null, 3], { colorup: 'lime', colordown: 'red' })").shapes?.markers
    expect(mixed?.map((marker) => [marker.index, marker.shape, marker.position, marker.color])).toEqual([
      [1, 'arrowUp', 'above', 'lime'], [2, 'arrowDown', 'below', 'red'], [4, 'arrowUp', 'above', 'lime'],
    ])
  })

  it('a color for each bar given as `color`, a fill’s `opacity`, a line’s `dashed`', () => {
    const colored = run("plot(close, { color: close.map((c) => (c > 3 ? '#089981' : '#f23645')) })").outputs[0]!
    expect(colored.colors).toEqual(['#f23645', '#f23645', '#f23645', '#089981', '#089981'])
    expect(colored.color).toBe('#f23645')
    expect(run("plot(close, { color: '#fff' })").outputs[0]).toMatchObject({ color: '#fff' })
    expect(run("plot(close, { color: '#fff' })").outputs[0]!.colors).toBeUndefined()
    const fill = run("fill(close.map((c) => c + 1), close.map((c) => c - 1), { color: '#7c8cff', opacity: 0.2 })").outputs[0]!
    expect(fill).toMatchObject({ style: 'fill', fillOpacity: 0.2 })
    expect(run("line(0, 1, 4, 5, { color: '#fff', dashed: true })").shapes?.lines[0]).toMatchObject({ i1: 0, p1: 1, i2: 4, p2: 5, dash: 'dashed', color: '#fff' })
  })

  it('a box’s color, background and opacity, and a label’s background (its color the text’s)', () => {
    expect(run('box(1, 2, 3, 4, { opacity: 0.2 })').shapes?.boxes[0]).toMatchObject({ border: '#7c8cff', fill: '#7c8cff', fillOpacity: 0.2 })
    expect(run("box(1, 2, 3, 4, { color: '#f00', background: '#00f' })").shapes?.boxes[0]).toMatchObject({ border: '#f00', fill: '#00f', fillOpacity: 0.12 })
    expect(run("label(2, 3, 'hi', { background: '#000', color: '#ff0' })").shapes?.labels[0]).toMatchObject({ text: 'hi', color: '#000', textColor: '#ff0' })
    expect(run("label(2, 3, 'hi', { background: '#000' })").shapes?.labels[0]).toMatchObject({ color: '#000', textColor: '#e8eaf0' })
    // This engine's own words are kept as they are.
    expect(run("label(2, 3, 'hi', { color: '#123456', textColor: '#ffffff' })").shapes?.labels[0]).toMatchObject({ color: '#123456', textColor: '#ffffff' })
    expect(run("box(1, 2, 3, 4, { border: '#111111', fill: '#222222', fillOpacity: 0.5 })").shapes?.boxes[0]).toMatchObject({ border: '#111111', fill: '#222222', fillOpacity: 0.5 })
  })
})

describe('the classic syntax’s helpers', () => {
  const values = (code: string) => run(code).outputs[0]!.values

  it('color.new and color.rgb take a transparency; named colors; from_gradient goes between two', () => {
    const colors = run("plot(close, { color: [color.new('#089981', 50), color.rgb(8, 153, 129, 0), color.green, color.from_gradient(0.5, 0, 1, '#000000', '#ffffff'), color.new('teal', 100)] })").outputs[0]!.colors
    expect(colors).toEqual(['rgba(8, 153, 129, 0.5)', 'rgba(8, 153, 129, 1)', '#089981', 'rgba(128, 128, 128, 1)', 'rgba(0, 128, 128, 0)'])
  })

  it('str: format, length, and the rest', () => {
    expect(values("const s = str.format('{0}+{1}={2}', 2, 3, 5)\nplot(close.map(() => str.length(s)))")).toEqual([5, 5, 5, 5, 5])
    const checks = [
      "str.contains('BTCUSDT', 'USD')", "str.startsWith('BTCUSDT', 'BTC')", "str.endsWith('BTCUSDT', 'USDT')",
      "str.upper('btc') === 'BTC'", "str.lower('BTC') === 'btc'", "str.replace_all('a-b-c', '-', '+') === 'a+b+c'",
      "str.split('a,b', ',').length === 2", "str.tonumber('42.5') === 42.5", "str.tonumber('x') === null", "str.tostring(null) === 'NaN'",
    ]
    expect(values(`plot(close.map(() => [${checks.join(', ')}].every(Boolean) ? 1 : 0))`)).toEqual([1, 1, 1, 1, 1])
  })

  it('array: totals over a whole series, a column or an array, skipping the bars with no value', () => {
    expect(values('plot(close.map(() => array.sum(close) + array.avg(close) * 10 + array.max(close) * 100 + array.min(close) * 1000))')).toEqual([1545, 1545, 1545, 1545, 1545])
    expect(values('plot(close.map(() => array.size(close) * 10 + array.first(close) + array.last(close) + array.get(close, 2)))')).toEqual([59, 59, 59, 59, 59])
    expect(values('const xs = [null, 2, 3, null, 5]\nplot(close.map(() => array.sum(xs) + array.avg(xs) + (array.get(xs, 0) === null ? 1 : 0) + (array.max([]) === null ? 1 : 0)))')).toEqual([15.333333333333334, 15.333333333333334, 15.333333333333334, 15.333333333333334, 15.333333333333334])
  })

  it('math has avg, pi and e as well as JavaScript’s', () => {
    expect(values('plot(close.map(() => math.avg(1, 2, 3) + math.round(math.pi * 100) + math.round(math.e * 100) + math.max(1, 4)))')).toEqual([592, 592, 592, 592, 592])
  })

  it('na and nz read a missing value as the classic syntax did', () => {
    expect(values('plot(close.map((c, i) => (na(i === 0 ? null : c) ? 0 : 1)))')).toEqual([0, 1, 1, 1, 1])
    expect(values('plot(nz([null, 2, 3, null, 5]))')).toEqual([0, 2, 3, 0, 5])
  })
})

describe('the classic syntax’s own starter scripts draw as they did', () => {
  const longer = Array.from({ length: 200 }, (_, i) => {
    const close = 100 + 10 * Math.sin(i / 9) + i * 0.02
    return { time: i * 3_600_000, open: close - Math.cos(i / 4), high: close + 1.5, low: close - 1.5, close, volume: 100 + (i % 7) }
  })
  const starter = (name: string) => {
    const script = CLASSIC_SCRIPTS.find((candidate) => candidate.name === name)!
    const bars = candlesToColumns(longer)
    return validateResult(runScript(compileScript(script.code), {}, bars), bars.close.length)
  }

  it('Crossover signals: buys under the bars as up triangles, sells over them as down triangles', () => {
    const markers = starter('Crossover signals').shapes!.markers
    expect(markers.length).toBeGreaterThan(1)
    for (const marker of markers) {
      if (marker.text === 'Buy') expect(marker).toMatchObject({ position: 'below', shape: 'triangleUp' })
      else expect(marker).toMatchObject({ text: 'Sell', position: 'above', shape: 'triangleDown' })
    }
  })

  it('Bollinger cloud: its fill as see-through as it asked', () => {
    expect(starter('Bollinger cloud').outputs.find((output) => output.style === 'fill')).toMatchObject({ fillOpacity: 0.1 })
  })

  it('Running peak: the close colored bar by bar', () => {
    const close = starter('Running peak (scan)').outputs[1]!
    expect(close.colors?.filter(Boolean).length).toBe(200)
    expect(new Set(close.colors)).toEqual(new Set(['#089981', '#787b86']))
  })
})
