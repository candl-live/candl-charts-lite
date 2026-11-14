import { describe, expect, it } from 'vitest'
import { CLASSIC_SCRIPTS } from '../__fixtures__/classic-scripts'
import { candlesToColumns, compileScript, declareScript, parseHeader, requestKey, runScript, scriptInterval, SCRIPT_MAX_REQUESTS, type ScriptContext } from './engine'

// What the script language: scripts written for the classic engine run (its form of input,
// header and columns), request() reads other markets, alertcondition() raises conditions and
// strategy.* places orders.

function bars(closes: number[]) {
  return closes.map((c, i) => ({ time: i * 60_000, open: c, high: c + 1, low: c - 1, close: c, volume: 10 }))
}
const FIVE = candlesToColumns(bars([1, 2, 3, 4, 5]))

const run = (source: string, params: Record<string, number> = {}, context: ScriptContext = {}, columns = FIVE) => runScript(compileScript(source), params, columns, context)
const values = (series: unknown): Array<number | null> => Array.from(series as ArrayLike<unknown>, (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null))

describe('the classic engine\'s way of writing a script', () => {
  it('input.int and input.float take (label, default, options), the label being the key and the title', () => {
    const declaration = declareScript(`
      const length = input.int('Length', 5, { min: 1 })
      const mult = input.float('Mult', 2.5, { min: 0.1, step: 0.1 })
      plot(close)
    `)
    expect(declaration.params).toEqual([
      { key: 'Length', label: 'Length', default: 5, step: 1, min: 1 },
      { key: 'Mult', label: 'Mult', default: 2.5, min: 0.1, step: 0.1 },
    ])
    // A stored value wins, as it does for the engine's own form.
    expect(values(run("plot(ta.sma(close, input.int('Length', 5, { min: 1 })))", { Length: 3 }).outputs[0]!.values)).toEqual([null, null, 2, 3, 4])
  })

  it('a label that isn’t an identifier makes a key of one, and keeps the label for the title', () => {
    const { params } = declareScript("input.int('ATR period', 10, { min: 1 }); input.float('1st band', 1.5)")
    expect(params.map((param) => [param.key, param.label])).toEqual([['ATR_period', 'ATR period'], ['_1st_band', '1st band']])
  })

  it('this engine’s own form is read as it was', () => {
    const { params } = declareScript("input.int('length', 'Length', 14, { min: 1, max: 500 }); input.float('mult', 'Multiplier', 2)")
    expect(params.map((param) => [param.key, param.label, param.default])).toEqual([['length', 'Length', 14], ['mult', 'Multiplier', 2]])
  })

  it('a header may be written `// @name` and `// @pane overlay|pane` as well as `//@name` and `//@placement`', () => {
    expect(parseHeader('// @name EMA Cross\n// @pane overlay\nplot(close)')).toEqual({ name: 'EMA Cross', placement: 'overlay' })
    expect(parseHeader('// @name RSI\n// @pane pane\nplot(close)')).toEqual({ name: 'RSI', placement: 'pane' })
    expect(parseHeader('// @pane separate')).toEqual({ placement: 'pane' })
    expect(parseHeader('// @pane below')).toEqual({ placement: 'pane' })
    expect(parseHeader('//@name Mine\n//@placement pane')).toEqual({ name: 'Mine', placement: 'pane' })
    expect(parseHeader('// @pane sideways')).toEqual({})
  })

  it('a .map on a column keeps a null as a gap, as an array’s does', () => {
    const [plotted] = run('plot(close.map((c, i) => (i % 2 ? null : c)))').outputs
    expect(values(plotted!.values)).toEqual([1, null, 3, null, 5])
    // And stays a column otherwise.
    const [kept] = run('plot(close.slice(1, 4))').outputs
    expect(values(kept!.values)).toEqual([2, 3, 4])
  })

  it('has the small series helpers: hist, scan, fold, iff, bar_index and barstate', () => {
    const outputs = run(`
      plot(hist(close, 2))
      plot(scan(close, (sum, c) => sum + c, 0))
      plot(close.map(() => fold(close, (sum, c) => sum + c, 0)))
      plot(iff(close.map((c) => c > 3), 1, 0))
      plot(bar_index)
      plot(iff(barstate.islast, 99, 0))
    `).outputs.map((output) => values(output.values))
    expect(outputs).toEqual([
      [null, null, 1, 2, 3],
      [1, 3, 6, 10, 15],
      [15, 15, 15, 15, 15],
      [0, 0, 0, 1, 1],
      [0, 1, 2, 3, 4],
      [0, 0, 0, 0, 99],
    ])
  })

  it('plotHistogram is histogram', () => {
    expect(run('plotHistogram(close, { signed: true, name: "h" })').outputs[0]).toMatchObject({ style: 'histogram', signed: true, name: 'h' })
  })
})

describe('the classic engine\'s own starter scripts run unchanged', () => {
  const columns = candlesToColumns(Array.from({ length: 220 }, (_, i) => {
    const close = 100 + Math.sin(i / 9) * 12 + Math.sin(i / 2.3) * 2 + i * 0.05
    return { time: 1_700_000_000_000 + i * 3_600_000, open: close - Math.sin(i / 2.3), high: close + 2, low: close - 2, close, volume: 100 + (i % 11) }
  }))
  // request() runs twice; the answer for a run of the others is the close of the day bar, in stripes of 24 bars.
  const daily = Array.from({ length: 220 }, (_, i) => (i < 23 ? null : 100 + Math.floor((i - 23) / 24)))
  const context: ScriptContext = { symbol: 'BTCUSDT', interval: '1H', resolved: { 'BTCUSDT|1D|close': Float64Array.from(daily, (value) => value ?? Number.NaN) } }

  for (const { name, code } of CLASSIC_SCRIPTS) {
    it(`${name}`, () => {
      const declaration = declareScript(code)
      const result = run(code, {}, context, columns)
      const drew = result.outputs.length > 0 || result.shapes.markers.length > 0 || result.alerts.length > 0 || result.strategy !== undefined
      expect(drew, 'it draws, raises or trades').toBe(true)
      // The header was read, with `// @pane` the classic engine's way.
      if (code.includes('@name')) expect(declaration.header.name).toBeTruthy()
      if (code.includes('@pane')) expect(declaration.header.placement).toBeDefined()
    })
  }

  it('the strategies among them place orders, and the settings they take are inputs', () => {
    const strategies = CLASSIC_SCRIPTS.filter(({ code }) => code.includes('strategy.'))
    expect(strategies.map(({ name }) => name)).toEqual(['SMA cross strategy', 'Strategy with stop & target'])
    for (const { code } of strategies) {
      const declaration = declareScript(code)
      expect(declaration.strategy).toBe(true)
      expect(declaration.params.map((param) => param.key).slice(-4)).toEqual(['strategy_capital', 'strategy_qty', 'strategy_commission', 'strategy_slippage'])
      const result = run(code, {}, context, columns)
      expect(result.strategy?.trades.length).toBeGreaterThan(0)
    }
  })
})

describe('request()', () => {
  it('names what it asks for, and answers with gaps until it has the series', () => {
    const result = run("plot(request('ETHUSDT', '1D', 'close'))", {}, { symbol: 'BTCUSDT', interval: '1H' })
    expect(result.requests).toEqual([{ symbol: 'ETHUSDT', interval: '1D', field: 'close' }])
    expect(values(result.outputs[0]!.values)).toEqual([null, null, null, null, null])
  })

  it('answers with the series the host lined up with the bars', () => {
    const key = requestKey({ symbol: 'ETHUSDT', interval: '1D', field: 'close' })
    const result = run("plot(request('ETHUSDT', '1D', 'close'))", {}, { symbol: 'BTCUSDT', interval: '1H', resolved: { [key]: Float64Array.of(10, 20, Number.NaN, 40, 50) } })
    expect(values(result.outputs[0]!.values)).toEqual([10, 20, null, 40, 50])
  })

  it('leaves out the market or the time frame to mean the chart’s own, and close for the field', () => {
    expect(run('plot(request())', {}, { symbol: 'ETHUSDT', interval: '5m' }).requests).toEqual([{ symbol: 'ETHUSDT', interval: '5m', field: 'close' }])
    expect(run("plot(request('', '1D'))", {}, { symbol: 'ETHUSDT', interval: '5m' }).requests).toEqual([{ symbol: 'ETHUSDT', interval: '1D', field: 'close' }])
    expect(run("plot(request('BTCUSDT'))", {}, { symbol: 'ETHUSDT', interval: '5m' }).requests).toEqual([{ symbol: 'BTCUSDT', interval: '5m', field: 'close' }])
  })

  it('takes the classic engine’s names for a time frame, and the same one asked twice once', () => {
    const result = run("request('X', '1d', 'close'); request('X', '1D', 'close'); plot(request('X', '1d'))", {}, { symbol: 'A', interval: '1H' })
    expect(result.requests).toEqual([{ symbol: 'X', interval: '1D', field: 'close' }])
    expect([scriptInterval('1h'), scriptInterval('4h'), scriptInterval('1w'), scriptInterval('1mo'), scriptInterval('45m'), scriptInterval('1H'), scriptInterval('3mo'), scriptInterval('banana')])
      .toEqual(['1H', '4H', '1W', '1M', '45m', '1H', null, null])
  })

  it('says so, plainly, when a time frame or a field is not one', () => {
    expect(() => run("plot(request('X', 'banana', 'close'))")).toThrow(/request\(\): "banana" isn't a time frame/)
    expect(() => run("plot(request('X', '1D', 'bid'))")).toThrow(/request\(\): "bid" isn't a field/)
  })

  it(`allows ${SCRIPT_MAX_REQUESTS} different requests, and says so on the next`, () => {
    const call = (count: number): string => Array.from({ length: count }, (_, i) => `request('M${i}', '1D')`).join('; ')
    expect(run(`${call(SCRIPT_MAX_REQUESTS)}; plot(close)`).requests).toHaveLength(SCRIPT_MAX_REQUESTS)
    expect(() => run(`${call(SCRIPT_MAX_REQUESTS + 1)}; plot(close)`)).toThrow(`A script can request at most ${SCRIPT_MAX_REQUESTS} different markets or time frames, and this is the ${SCRIPT_MAX_REQUESTS + 1}th.`)
    // The same request again is not another.
    expect(run(`${call(SCRIPT_MAX_REQUESTS)}; request('M0', '1D'); plot(close)`).requests).toHaveLength(SCRIPT_MAX_REQUESTS)
  })

  it('a series of the wrong length is not used', () => {
    const key = requestKey({ symbol: 'X', interval: '1D', field: 'close' })
    const result = run("plot(request('X', '1D'))", {}, { symbol: 'A', interval: '1H', resolved: { [key]: Float64Array.of(1, 2) } })
    expect(values(result.outputs[0]!.values)).toEqual([null, null, null, null, null])
  })
})

describe('alertcondition()', () => {
  it('raises a condition by its title, with the bars it holds on', () => {
    const { alerts } = run("alertcondition(close.map((c) => c > 3), 'Over three', 'Closed over three')")
    expect(alerts).toEqual([{ title: 'Over three', message: 'Closed over three', when: [false, false, false, true, true] }])
  })

  it('alert(condition, message) is the classic engine’s way: the message is its title too', () => {
    expect(run("alert(close.map((c) => c > 3), 'broke 3')").alerts).toEqual([{ title: 'broke 3', message: 'broke 3', when: [false, false, false, true, true] }])
  })

  it('takes a series of numbers (not zero is true) and renames a title already used', () => {
    const { alerts } = run("alertcondition([0, 1, 0, 2, 0], 'A'); alertcondition(close.map(() => true), 'A')")
    expect(alerts.map((alert) => alert.title)).toEqual(['A', 'A (2)'])
    expect(alerts[0]!.when).toEqual([false, true, false, true, false])
  })

  it('needs a series as long as the chart, and says so', () => {
    expect(() => run('alertcondition(true, "x")')).toThrow(/needs a series of true\/false values/)
    expect(() => run('alertcondition([true, false], "x")')).toThrow(/has 2 values but the chart has 5 bars/)
  })

  it('a script with only alert conditions is a result of its own', () => {
    const result = run("alertcondition(ta.crossover(close, ta.sma(close, 2)), 'Cross')")
    expect(result.outputs).toEqual([])
    expect(result.alerts).toHaveLength(1)
  })
})

describe('strategy.*', () => {
  it('places orders that fill at the next bar’s open, and a plain script has no strategy', () => {
    const result = run(`
      strategy.position({ initialCapital: 1000, defaultQty: 1 })
      strategy.entry('long', { direction: 'long', when: close.map((_, i) => i === 1) })
      strategy.close('long', close.map((_, i) => i === 3))
    `)
    expect(result.strategy?.trades).toHaveLength(1)
    const [trade] = result.strategy!.trades
    expect([trade!.entryPrice, trade!.exitPrice, trade!.pnl]).toEqual([3, 5, 2])
    expect(result.strategy!.equity).toHaveLength(5)
    expect(run('plot(close)').strategy).toBeUndefined()
  })

  it('the strategy’s settings are inputs: its own are the defaults, and the user’s win', () => {
    const source = `
      strategy.position({ initialCapital: 5000, defaultQty: 2, commission: 0.5, slippage: 0.25 })
      strategy.entry('l', { direction: 'long', when: close.map((_, i) => i === 0) })
      strategy.close('l', close.map((_, i) => i === 2))
    `
    const declared = declareScript(source)
    expect(declared.strategy).toBe(true)
    expect(declared.params.map((param) => [param.key, param.label, param.default, param.legend])).toEqual([
      ['strategy_capital', 'Starting capital', 5000, false],
      ['strategy_qty', 'Order size (units)', 2, false],
      ['strategy_commission', 'Commission (per unit, each side)', 0.5, false],
      ['strategy_slippage', 'Slippage (price, against you)', 0.25, false],
    ])
    expect(run(source).strategy!.config).toMatchObject({ initialCapital: 5000, defaultQty: 2, commission: 0.5, slippage: 0.25 })
    const changed = run(source, { strategy_capital: 20_000, strategy_qty: 10, strategy_commission: 0, strategy_slippage: 0 }).strategy!
    expect(changed.config).toMatchObject({ initialCapital: 20_000, defaultQty: 10, commission: 0, slippage: 0 })
    expect(changed.trades[0]!.qty).toBe(10)
    expect(changed.stats.initialCapital).toBe(20_000)
    // The order size is a percent when the script says its size is.
    const percent = declareScript("strategy.position({ qtyType: 'percentEquity', defaultQty: 25 }); strategy.entry('x', { direction: 'long', when: close.map(() => false) })")
    expect(percent.params.find((param) => param.key === 'strategy_qty')!.label).toBe('Order size (% of equity)')
  })

  it('stops, targets and trailing stops reach the simulation', () => {
    const result = run(`
      strategy.entry('l', { direction: 'long', when: close.map((_, i) => i === 0) })
      strategy.exit('l', { stop: low.map(() => 0.5), limit: high.map(() => 100) })
      plot(close)
    `)
    expect(result.strategy).toBeDefined()
    const trail = run("strategy.entry('l', { direction: 'long', when: close.map((_, i) => i === 0) }); strategy.exit('l', { trail: 1 })")
    expect(trail.strategy?.trades.map((trade) => trade.reason)).toEqual(['trail'])
  })

  it('says what is wrong with an order', () => {
    expect(() => run("strategy.entry('x', { direction: 'sideways', when: close })")).toThrow(/direction: 'long' or 'short'/)
    expect(() => run("strategy.entry('l', { direction: 'long', when: close.map(() => false) }); strategy.exit('l', {})")).toThrow(/`when`, a `stop`, a `limit` or a `trail`/)
    expect(() => run("strategy.entry('l', { direction: 'long', when: [true] })")).toThrow(/`when` has 1 values but the chart has 5 bars/)
    expect(() => run("strategy.exit('l', { stop: 'near' })")).toThrow(/needs a price, or a series with a price for each bar/)
  })

  it('declares without running the simulation, and runs it on real bars', () => {
    const source = "strategy.entry('l', { direction: 'long', when: ta.crossover(close, ta.sma(close, 3)) })"
    expect(declareScript(source).strategy).toBe(true)
    expect(run(source).strategy).toBeDefined()
  })
})
