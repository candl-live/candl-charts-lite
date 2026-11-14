import { describe, expect, it } from 'vitest'
import { formatPrice, inferPricePrecision } from '../../chart/scales'
import { candlesToColumns, compileScript, runScript, SCRIPT_MAX_ALERT_CONDITIONS, SCRIPT_MAX_REQUESTS } from './engine'
import { MAX_REPORT_TRADES, validateResult } from './validate'

// What the main thread makes of a run's requests, alert conditions and strategy: each checked, since a worker's
// word is not taken.

const bars = Array.from({ length: 30 }, (_, i) => {
  const close = 100 + Math.sin(i / 3) * 8
  return { time: i * 3_600_000, open: close - 0.5, high: close + 1, low: close - 1, close, volume: 10 }
})
const columns = candlesToColumns(bars)
const runRaw = (source: string) => runScript(compileScript(source), {}, columns, { symbol: 'BTCUSDT', interval: '1H' })
const base = { outputs: [], levels: [], fills: [], shapes: { markers: [], lines: [], labels: [], boxes: [] } }

describe('the requests of a run', () => {
  it('come through as the engine names them', () => {
    const result = validateResult(runRaw("plot(request('ETHUSDT', '1d', 'high')); plot(request('', '4h'))"), 30)
    expect(result.requests).toEqual([{ symbol: 'ETHUSDT', interval: '1D', field: 'high' }, { symbol: 'BTCUSDT', interval: '4H', field: 'close' }])
  })

  it('are refused when they name nothing real, or too many', () => {
    expect(() => validateResult({ ...base, requests: [{ symbol: 7, interval: '1D', field: 'close' }] }, 30)).toThrow('A request names a market that isn’t valid.')
    expect(() => validateResult({ ...base, requests: [{ symbol: 'X', interval: 'sometimes', field: 'close' }] }, 30)).toThrow('A request names a time frame that isn’t valid.')
    expect(() => validateResult({ ...base, requests: [{ symbol: 'X', interval: '', field: 'bid' }] }, 30)).toThrow('A request names a field that isn’t valid.')
    const many = Array.from({ length: SCRIPT_MAX_REQUESTS + 1 }, (_, i) => ({ symbol: `M${i}`, interval: '1D', field: 'close' }))
    expect(() => validateResult({ ...base, requests: many }, 30)).toThrow(`at most ${SCRIPT_MAX_REQUESTS}`)
  })

  it('are left out of a result that asked for none', () => {
    expect(validateResult(runRaw('plot(close)'), 30).requests).toBeUndefined()
  })
})

describe('the alert conditions of a run', () => {
  it('have a title, a message and a flag for each candle', () => {
    const result = validateResult(runRaw("alertcondition(close.map((c, i) => i > 27), 'Late', 'It is late')"), 30)
    expect(result.alerts).toHaveLength(1)
    expect(result.alerts![0]).toMatchObject({ title: 'Late', message: 'It is late' })
    expect(result.alerts![0]!.when.slice(26)).toEqual([false, false, true, true])
    expect(result.alerts![0]!.when).toHaveLength(30)
  })

  it('arrive as bytes from a worker, and are read as flags; a short run is padded with false', () => {
    const result = validateResult({ ...base, alerts: [{ title: '  Pad  ', message: '', when: Uint8Array.of(1, 0, 1) }] }, 5)
    expect(result.alerts).toEqual([{ title: 'Pad', message: 'Pad', when: [true, false, true, false, false] }])
  })

  it('are refused without values, or when there are too many', () => {
    expect(() => validateResult({ ...base, alerts: [{ title: 'x' }] }, 5)).toThrow('Alert condition 1 has no values.')
    const many = Array.from({ length: SCRIPT_MAX_ALERT_CONDITIONS + 1 }, (_, i) => ({ title: `C${i}`, message: '', when: [] }))
    expect(() => validateResult({ ...base, alerts: many }, 5)).toThrow(`at most ${SCRIPT_MAX_ALERT_CONDITIONS}`)
  })
})

describe('the strategy of a run', () => {
  const STRATEGY = `
    strategy.position({ initialCapital: 5000, defaultQty: 2 })
    strategy.entry('long', { direction: 'long', when: ta.crossover(close, ta.sma(close, 5)) })
    strategy.close('long', ta.crossunder(close, ta.sma(close, 5)))
  `

  it('comes with its trades, its numbers and its equity, and draws an arrow for each fill', () => {
    const result = validateResult(runRaw(`${STRATEGY}\nplot(close)`), 30)
    const strategy = result.strategy!
    expect(strategy.config).toMatchObject({ initialCapital: 5000, defaultQty: 2 })
    expect(strategy.trades.length).toBeGreaterThan(0)
    expect(strategy.equity).toHaveLength(30)
    expect(strategy.stats.totalTrades).toBe(strategy.trades.length)
    const arrows = result.shapes!.markers.filter((marker) => marker.tip === true)
    expect(arrows).toHaveLength(strategy.trades.length * 2 + strategy.open.length)
    // The prices on the arrows are the fills' prices, as a chart writes them.
    const entry = strategy.trades[0]!.entryPrice
    expect(arrows[0]!.text).toBe(formatPrice(entry, inferPricePrecision(entry)))
    expect(arrows[0]!.price).toBe(entry)
    expect(result.shapes!.lines).toHaveLength(strategy.open.length)
  })

  it('is kept next to the shapes the script drew itself', () => {
    const result = validateResult(runRaw(`${STRATEGY}\nmarker(3, { position: 'above', shape: 'circle', text: 'mine' })`), 30)
    expect(result.shapes!.markers.filter((marker) => marker.text === 'mine')).toHaveLength(1)
    expect(result.shapes!.markers.some((marker) => marker.tip === true)).toBe(true)
  })

  it('has numbers a worker made up put right: what isn’t a number is 0, and a trade without a price is dropped', () => {
    const result = validateResult({
      ...base,
      strategy: {
        config: { initialCapital: 'lots' },
        stats: { netProfit: Number.NaN, totalTrades: 2 },
        trades: [
          { id: 'ok', direction: 'long', qty: 1, entryBar: 1, entryPrice: 10, exitBar: 3, exitPrice: 12, pnl: 2, reason: 'stop' },
          { id: 'no price', direction: 'long', qty: 1, entryBar: 1, pnl: 2 },
          null,
        ],
        open: [{ id: 'o', direction: 'short', qty: 3, entryBar: 4, entryPrice: 11 }, { id: 'bad' }],
        fills: [{ bar: 1, price: 10, kind: 'long-entry' }, { bar: 3, price: 12, kind: 'sideways' }, { bar: 'x', price: 1, kind: 'long-exit' }],
        equity: Float64Array.from([1, 2, Number.NaN]),
      },
    }, 3)
    const strategy = result.strategy!
    expect(strategy.config).toEqual({ initialCapital: 0, defaultQty: 0, qtyType: 'fixed', pyramiding: 1, commission: 0, slippage: 0 })
    expect(strategy.stats.netProfit).toBe(0)
    expect(strategy.stats.totalTrades).toBe(2)
    expect(strategy.trades.map((trade) => [trade.id, trade.reason, trade.exitPrice])).toEqual([['ok', 'stop', 12]])
    expect(strategy.open).toEqual([{ id: 'o', direction: 'short', qty: 3, entryBar: 4, entryPrice: 11 }])
    expect(strategy.equity).toEqual([1, 2, null])
    // One real fill, one line for the open trade.
    expect(result.shapes!.markers).toHaveLength(1)
    expect(result.shapes!.lines).toHaveLength(1)
  })

  it(`keeps the latest ${MAX_REPORT_TRADES.toLocaleString('en-US')} trades of a report`, () => {
    const trades = Array.from({ length: MAX_REPORT_TRADES + 10 }, (_, i) => ({ id: `t${i}`, direction: 'long', qty: 1, entryBar: 1, entryPrice: 10, exitBar: 2, exitPrice: 11, pnl: 1 }))
    const result = validateResult({ ...base, strategy: { config: {}, stats: {}, trades, open: [], fills: [], equity: [] } }, 3)
    expect(result.strategy!.trades).toHaveLength(MAX_REPORT_TRADES)
    expect(result.strategy!.trades[0]!.id).toBe('t10')
  })
})
