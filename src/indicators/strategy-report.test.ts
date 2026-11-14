import { describe, expect, it } from 'vitest'
import { simulate, DEFAULT_STRATEGY_CONFIG, type EntryOrder, type ExitOrder } from './scripting/strategy'
import { moneyText, noTradesText, percentText, profitFactorText, quantityText, reportCards, reportDetails, settingsText, tradeRows } from './strategy-report'
import type { IndicatorStrategy } from './types'

// The words of a strategy's report: the five numbers, the rest, and the list of trades.

const prices = [100, 100, 110, 106, 96, 100, 104, 120, 114, 114]
const at = (index: number): boolean[] => Array.from({ length: 10 }, (_, i) => i === index)
const bars = { open: prices, high: prices.map((p) => p + 1), low: prices.map((p) => p - 1), close: prices, time: prices.map((_, i) => i * 3_600_000) }
const config = { ...DEFAULT_STRATEGY_CONFIG, defaultQty: 10, commission: 0.2, slippage: 0.5, initialCapital: 10_000 }
const entries: EntryOrder[] = [{ id: 'a', direction: 'long', when: at(0) }, { id: 's', direction: 'short', when: at(4) }]
const exits: ExitOrder[] = [{ id: 'a', when: at(2) }, { id: 's', when: at(6) }]

function strategyOf(extraEntries: EntryOrder[] = [], extraExits: ExitOrder[] = []): IndicatorStrategy {
  const result = simulate(bars, config, [...entries, ...extraEntries], [...exits, ...extraExits], 10)
  return { config, stats: result.stats, trades: result.trades, open: result.open, equity: result.equity, fills: result.fills }
}

const format = { price: (value: number) => value.toFixed(2), time: (ms: number) => `t${ms / 3_600_000}` }
const chart = { lastPrice: 114, lastBar: 9, timeOf: (bar: number) => bar * 3_600_000 }

describe('the numbers in words', () => {
  it('writes a profit or loss with its sign, grouped and to the cent', () => {
    expect([moneyText(1234.5), moneyText(-214), moneyText(0), moneyText(0.004), moneyText(-0.004), moneyText(1_234_567.891)]).toEqual(['+1,234.50', '−214.00', '0.00', '0.00', '0.00', '+1,234,567.89'])
    expect([percentText(12.345), percentText(-1.68), percentText(0), percentText(0.0001)]).toEqual(['+12.35%', '−1.68%', '0.00%', '0.00%'])
    expect(moneyText(Number.NaN)).toBe('—')
  })

  it('writes sizes without more digits than they need, and a profit factor that has no end as ∞', () => {
    expect([quantityText(1), quantityText(0.5), quantityText(1234.5678), quantityText(0.1 + 0.2)]).toEqual(['1', '0.5', '1,234.5678', '0.3'])
    expect([profitFactorText(1.8421, 4), profitFactorText(999, 4), profitFactorText(0, 0)]).toEqual(['1.84', '∞', '—'])
  })

  it('leads with the five numbers, the way the hand-worked backtest has them', () => {
    const cards = reportCards(strategyOf())
    expect(cards.map((card) => [card.key, card.value, card.detail, card.tone])).toEqual([
      ['net', '−168.00', '−1.68%', 'down'],
      ['trades', '2', undefined, undefined],
      ['win', '50%', '1 of 2', undefined],
      ['factor', '0.21', undefined, undefined],
      ['drawdown', '−261.00', '2.59%', 'down'],
    ])
  })

  it('says how many trades are still open, and that no trades means no rates', () => {
    const open = strategyOf([{ id: 'x', direction: 'long', when: at(7) }])
    expect(reportCards(open)[1]).toMatchObject({ value: '2', detail: '1 open' })
    const none = simulate(bars, config, [], [], 10)
    const strategy: IndicatorStrategy = { config, stats: none.stats, trades: none.trades, open: none.open, equity: none.equity, fills: none.fills }
    expect(reportCards(strategy).map((card) => card.value)).toEqual(['0.00', '0', '—', '—', '0.00'])
    expect(reportCards(strategy)[0]).toMatchObject({ detail: '0.00%' })
  })

  it('has the rest of the figures in a table, with the loss and the win in their own colours', () => {
    const details = Object.fromEntries(reportDetails(strategyOf()).map((row) => [row.label, row]))
    expect(details['Starting capital']!.value).toBe('10,000.00')
    expect(details['Final equity']!.value).toBe('9,832.00')
    expect(details['Average trade']).toMatchObject({ value: '−84.00', tone: 'down' })
    expect(details['Average win']).toMatchObject({ value: '+46.00', tone: 'up' })
    expect(details['Average loss']).toMatchObject({ value: '−214.00', tone: 'down' })
    expect(details['Largest win']!.value).toBe('+46.00')
    expect(details['Largest loss']!.value).toBe('−214.00')
    expect(details['Most wins in a row']!.value).toBe('1')
    expect(details['Average bars held']!.value).toBe('2.0')
  })

  it('names the settings it ran with', () => {
    expect(settingsText(config)).toBe('Starting capital 10,000 · Order size 10 units · Commission 0.2 · Slippage 0.5')
    expect(settingsText({ ...config, defaultQty: 1 })).toContain('Order size 1 unit ·')
    expect(settingsText({ ...config, qtyType: 'percentEquity', defaultQty: 25, initialCapital: 2_500.5 })).toBe('Starting capital 2,500.50 · Order size 25% of equity · Commission 0.2 · Slippage 0.5')
  })
})

describe('the list of trades', () => {
  it('has a row for each, the newest first, with what closed it', () => {
    const rows = tradeRows(strategyOf(), chart, format)
    expect(rows.map((row) => [row.number, row.type, row.signal, row.entry, row.exit, row.qty, row.pnl, row.reason])).toEqual([
      [2, 'Short', 's', '99.50', '120.50', '10', '−214.00', 'Signal'],
      [1, 'Long', 'a', '100.50', '105.50', '10', '+46.00', 'Signal'],
    ])
    expect(rows[0]).toMatchObject({ tone: 'down', bars: '2', entryTime: 't5', exitTime: 't7', open: false })
    expect(rows[1]).toMatchObject({ tone: 'up', pnlPct: '+4.58%' })
  })

  it('puts an open trade first, valued at the last price', () => {
    const rows = tradeRows(strategyOf([{ id: 'x', direction: 'long', when: at(7) }]), chart, format)
    // Long 10 at the open of bar 8: 114 + 0.5; at the last close, 114: −0.5 a unit.
    expect(rows[0]).toMatchObject({ number: 3, type: 'Long', signal: 'x', entry: '114.50', exit: 'Open', exitTime: '', pnl: '−5.00', reason: 'Open', open: true, bars: '1', entryTime: 't8' })
    expect(rows).toHaveLength(3)
  })

  it('values an open short the other way round, and has no price to value it at when the chart has none', () => {
    const rising = { ...chart, lastPrice: 120 }
    // A long at 114.50 gains (120 − 114.50) × 10; a short at 113.50 loses (120 − 113.50) × 10.
    expect(tradeRows(strategyOf([{ id: 'x', direction: 'long', when: at(7) }]), rising, format)[0]).toMatchObject({ pnl: '+55.00', tone: 'up' })
    expect(tradeRows(strategyOf([{ id: 'y', direction: 'short', when: at(7) }]), rising, format)[0]).toMatchObject({ type: 'Short', entry: '113.50', pnl: '−65.00', tone: 'down' })
    const blank = tradeRows(strategyOf([{ id: 'y', direction: 'short', when: at(7) }]), { ...chart, lastPrice: null }, format)[0]!
    expect(blank.pnl).toBe('0.00')
  })
})

describe('a report with no trades', () => {
  const none = (over: Partial<typeof config>, when: boolean[]): IndicatorStrategy => {
    const settings = { ...config, ...over }
    const result = simulate(bars, settings, [{ id: 'a', direction: 'long', when }], [], 10)
    return { config: settings, stats: result.stats, trades: result.trades, open: result.open, equity: result.equity, fills: result.fills, noTrades: result.noTrades }
  }

  it('says in a line why there are none', () => {
    expect(noTradesText(none({}, at(-1)))).toBe('No trades: no entry signal fired on the bars loaded.')
    expect(noTradesText(none({ defaultQty: 0 }, at(1)))).toBe('No trades: the order size came to 0 units.')
    expect(noTradesText(none({ qtyType: 'percentEquity', defaultQty: 25, initialCapital: 0 }, at(1)))).toBe('No trades: there was not enough equity to place an order.')
    expect(noTradesText({ ...none({ defaultQty: 0 }, at(1)), config: { ...config, qtyType: 'percentEquity', defaultQty: 25 } }))
      .toBe('No trades: 25% of equity came to 0 units at these prices. Use a larger share or a fixed size.')
    expect(noTradesText(strategyOf())).toBeNull()
  })
})
