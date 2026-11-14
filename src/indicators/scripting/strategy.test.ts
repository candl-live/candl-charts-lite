// The strategy simulation, ported from the classic engine with its tests (the first block of
// describes), and checked by hand on a trade with commission and slippage (the last).
import { describe, it, expect } from 'vitest'
import { barsPerYear, simulate, DEFAULT_STRATEGY_CONFIG, type EntryOrder, type ExitOrder, type StrategyBars, type StrategyConfig } from './strategy'

/** Build OHLC where open === close === each price (so fills are exact). */
function ohlc(prices: number[]): StrategyBars {
  return {
    open: prices.slice(),
    high: prices.map((p) => p + 1),
    low: prices.map((p) => p - 1),
    close: prices.slice(),
    time: prices.map((_, i) => i * 60000),
  }
}

const cfg = (over: Partial<StrategyConfig> = {}): StrategyConfig => ({ ...DEFAULT_STRATEGY_CONFIG, ...over })
const at = (n: number, idx: number): boolean[] => Array.from({ length: n }, (_, i) => i === idx)

describe('simulate: fills and profit and loss', () => {
  it('a single long fills at the NEXT bar open and realizes the move', () => {
    const o = ohlc([10, 11, 12, 13, 14, 15])
    const entries: EntryOrder[] = [{ id: 'long', direction: 'long', when: at(6, 1) }]
    const exits: ExitOrder[] = [{ id: 'long', when: at(6, 3) }]
    const r = simulate(o, cfg({ defaultQty: 2 }), entries, exits, 6)
    expect(r.trades).toHaveLength(1)
    const t = r.trades[0]
    expect(t.entryBar).toBe(2) // signal bar 1 → fill bar 2
    expect(t.entryPrice).toBe(12)
    expect(t.exitBar).toBe(4) // signal bar 3 → fill bar 4
    expect(t.exitPrice).toBe(14)
    expect(t.pnl).toBe((14 - 12) * 2)
    expect(r.fills).toHaveLength(2)
    expect(r.fills.map((fill) => fill.kind)).toEqual(['long-entry', 'long-exit'])
  })

  it('a short inverts the P/L sign', () => {
    const o = ohlc([10, 11, 12, 13, 14, 15])
    const r = simulate(
      o,
      cfg(),
      [{ id: 's', direction: 'short', when: at(6, 1) }],
      [{ id: 's', when: at(6, 3) }],
      6,
    )
    expect(r.trades[0].pnl).toBe((12 - 14) * 1) // sold at 12, bought back at 14
  })

  it('drops a last-bar signal that cannot fill (no look-ahead)', () => {
    const o = ohlc([10, 11, 12])
    const r = simulate(o, cfg(), [{ id: 'l', direction: 'long', when: at(3, 2) }], [], 3)
    expect(r.trades).toHaveLength(0)
    expect(r.fills).toHaveLength(0)
  })

  it('honors pyramiding (1 blocks a second entry; 2 allows it)', () => {
    const o = ohlc([10, 11, 12, 13, 14, 15])
    const entries: EntryOrder[] = [
      { id: 'l', direction: 'long', when: [false, true, true, false, false, false] },
    ]
    const one = simulate(o, cfg({ pyramiding: 1 }), entries, [], 6)
    const two = simulate(o, cfg({ pyramiding: 2 }), entries, [], 6)
    // pyramiding 1: one open lot; pyramiding 2: two open lots (both still open → no closed trades).
    expect(one.fills.filter((fill) => fill.text === 'l')).toHaveLength(1)
    expect(two.fills.filter((fill) => fill.text === 'l')).toHaveLength(2)
  })

  it('flatten-at-end (close with no when) realizes at the last close', () => {
    const o = ohlc([10, 11, 12, 13, 14])
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(5, 1) }],
      [{ id: 'all', when: null, flatten: true }],
      5,
    )
    expect(r.trades).toHaveLength(1)
    expect(r.trades[0].reason).toBe('eod')
    expect(r.trades[0].exitPrice).toBe(14) // last close
    expect(r.trades[0].exitBar).toBe(4)
  })

  it('applies commission + slippage against the trade', () => {
    const o = ohlc([10, 11, 12, 13])
    const r = simulate(
      o,
      cfg({ commission: 0.5, slippage: 1 }),
      [{ id: 'l', direction: 'long', when: at(4, 0) }],
      [{ id: 'l', when: at(4, 1) }],
      4,
    )
    const t = r.trades[0]
    // entry fill = open[1]=11 + slip 1 = 12; exit fill = open[2]=12 - slip 1 = 11.
    expect(t.entryPrice).toBe(12)
    expect(t.exitPrice).toBe(11)
    // gross = (11-12)*1 = -1; minus commission 0.5 entry + 0.5 exit = -2.
    expect(t.pnl).toBe(-2)
  })
})

describe('simulate: stops, targets and partial exits', () => {
  it('stop-loss fills intrabar at the stop level', () => {
    // open===close. Long entry bar0 → fill open[1]=10. Stop 8.5; bar3 dips to low 8.
    const o = ohlc([10, 10, 10, 9, 11])
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(5, 0) }],
      [{ id: 'l', when: null, stop: new Array(5).fill(8.5) }],
      5,
    )
    expect(r.trades).toHaveLength(1)
    expect(r.trades[0].reason).toBe('stop')
    expect(r.trades[0].exitBar).toBe(3)
    expect(r.trades[0].exitPrice).toBe(8.5)
    expect(r.trades[0].pnl).toBeCloseTo(-1.5, 9)
  })

  it('take-profit fills intrabar at the limit level', () => {
    const o = ohlc([10, 10, 10, 11, 11]) // bar3 high = 12 ≥ 11.5
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(5, 0) }],
      [{ id: 'l', when: null, limit: new Array(5).fill(11.5) }],
      5,
    )
    expect(r.trades[0].reason).toBe('limit')
    expect(r.trades[0].exitPrice).toBe(11.5)
    expect(r.trades[0].pnl).toBeCloseTo(1.5, 9)
  })

  it('trailing stop ratchets up then exits on the reversal', () => {
    // entry@open[1]=10; highs climb (11→13→15) then bar4 reverses; trail 2.
    const o = ohlc([10, 10, 12, 14, 13, 11])
    const r = simulate(o, cfg(), [{ id: 'l', direction: 'long', when: at(6, 0) }], [{ id: 'l', when: null, trail: 2 }], 6)
    expect(r.trades).toHaveLength(1)
    expect(r.trades[0].reason).toBe('trail')
    expect(r.trades[0].exitBar).toBe(4)
    expect(r.trades[0].exitPrice).toBe(13) // trailExtreme 15 − trail 2
    expect(r.trades[0].pnl).toBeCloseTo(3, 9)
  })

  it('stop is checked before the target (pessimistic tie-break)', () => {
    // bar2 range is [9,11]: low hits stop 9 AND high hits limit 11 — stop wins.
    const o = ohlc([10, 10, 10, 10, 10])
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(5, 0) }],
      [{ id: 'l', when: null, stop: new Array(5).fill(9), limit: new Array(5).fill(11) }],
      5,
    )
    expect(r.trades[0].reason).toBe('stop')
    expect(r.trades[0].exitPrice).toBe(9)
  })

  it('protective orders do not fire on the entry bar (no look-ahead)', () => {
    // Long entry bar0 → fills open[1]=10. Bar1 low = 9 already ≤ stop 9.5, but the
    // stop only arms from bar2. Bar2 stays at low 9 → that's where it fills.
    const o = ohlc([10, 10, 10, 12, 12])
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(5, 0) }],
      [{ id: 'l', when: null, stop: new Array(5).fill(9.5) }],
      5,
    )
    expect(r.trades[0].exitBar).toBe(2) // not bar 1 (the entry bar)
    expect(r.trades[0].reason).toBe('stop')
  })

  it('partial exit closes part of the lot and leaves the rest open', () => {
    // qty 4 long; signal exit bar2 with qty 2 → one trade of 2, lot of 2 stays open.
    const o = ohlc([10, 10, 12, 12])
    const r = simulate(
      o,
      cfg({ defaultQty: 4 }),
      [{ id: 'l', direction: 'long', when: at(4, 0) }],
      [{ id: 'l', when: at(4, 2), qty: 2 }],
      4,
    )
    expect(r.trades).toHaveLength(1)
    expect(r.trades[0].qty).toBe(2)
    expect(r.trades[0].exitBar).toBe(3)
    expect(r.trades[0].pnl).toBeCloseTo(4, 9) // (12−10)×2
  })
})

describe('simulate: the numbers of the report', () => {
  it('computes win rate, profit factor and net profit', () => {
    // open===close. Trade a: entry bar0→open[1]=10, exit bar1→open[2]=13 → +3 win.
    //              Trade b: entry bar2→open[3]=12, exit bar3→open[4]=10 → −2 loss.
    const o = ohlc([10, 10, 13, 12, 10, 10])
    const entries: EntryOrder[] = [
      { id: 'a', direction: 'long', when: [true, false, false, false, false, false] },
      { id: 'b', direction: 'long', when: [false, false, true, false, false, false] },
    ]
    const exits: ExitOrder[] = [
      { id: 'a', when: [false, true, false, false, false, false] },
      { id: 'b', when: [false, false, false, true, false, false] },
    ]
    const r = simulate(o, cfg({ initialCapital: 1000 }), entries, exits, 6)
    expect(r.stats.totalTrades).toBe(2)
    expect(r.stats.wins).toBe(1)
    expect(r.stats.losses).toBe(1)
    expect(r.stats.winRate).toBeCloseTo(0.5, 9)
    expect(r.stats.profitFactor).toBeCloseTo(3 / 2, 9) // grossProfit 3 / grossLoss 2
    expect(r.stats.netProfit).toBeCloseTo(1, 9) // +3 − 2
    expect(r.stats.netProfit).toBeCloseTo(r.stats.finalEquity - 1000, 9)
  })

  it('clamps profit factor to 999 when there are no losing trades', () => {
    const o = ohlc([10, 11, 12, 13])
    const r = simulate(
      o,
      cfg(),
      [{ id: 'l', direction: 'long', when: at(4, 0) }],
      [{ id: 'l', when: at(4, 2) }],
      4,
    )
    expect(r.stats.losses).toBe(0)
    expect(r.stats.profitFactor).toBe(999)
  })

  it('MAE/MFE capture the favorable and adverse excursions', () => {
    // entry@open[1]=10; rises to high 13 (bar2), dips to low 8 (bar3); exit bar3→open[4].
    const o = ohlc([10, 10, 12, 9, 11])
    const r = simulate(o, cfg(), [{ id: 'l', direction: 'long', when: at(5, 0) }], [{ id: 'l', when: at(5, 3) }], 5)
    expect(r.trades).toHaveLength(1)
    expect(r.trades[0].mfe).toBeCloseTo(3, 9) // 13 − 10
    expect(r.trades[0].mae).toBeCloseTo(-2, 9) // 8 − 10
  })

  it('win/loss aggregates, consecutive streaks, and finite Sharpe/Calmar', () => {
    const o = ohlc([10, 10, 13, 12, 10, 10]) // a: +3 win, b: −2 loss
    const r = simulate(
      o,
      cfg({ initialCapital: 1000 }),
      [
        { id: 'a', direction: 'long', when: [true, false, false, false, false, false] },
        { id: 'b', direction: 'long', when: [false, false, true, false, false, false] },
      ],
      [
        { id: 'a', when: [false, true, false, false, false, false] },
        { id: 'b', when: [false, false, false, true, false, false] },
      ],
      6,
    )
    expect(r.stats.avgWin).toBeCloseTo(3, 9)
    expect(r.stats.avgLoss).toBeCloseTo(2, 9)
    expect(r.stats.largestWin).toBeCloseTo(3, 9)
    expect(r.stats.largestLoss).toBeCloseTo(-2, 9)
    expect(r.stats.maxConsecutiveWins).toBe(1)
    expect(r.stats.maxConsecutiveLosses).toBe(1)
    expect(Number.isFinite(r.stats.sharpe)).toBe(true)
    expect(Number.isFinite(r.stats.sortino)).toBe(true)
    expect(Number.isFinite(r.stats.calmar)).toBe(true)
    expect(r.stats.avgBarsHeld).toBeGreaterThan(0)
  })

  it('tracks max drawdown on the equity curve', () => {
    // Win +3 (a: open[1]=10→open[2]=13) then lose −2 (b: open[3]=12→open[4]=10):
    // equity peaks after a, then dips → a positive drawdown.
    const o = ohlc([10, 10, 13, 12, 10, 10])
    const r = simulate(
      o,
      cfg({ initialCapital: 1000 }),
      [
        { id: 'a', direction: 'long', when: [true, false, false, false, false, false] },
        { id: 'b', direction: 'long', when: [false, false, true, false, false, false] },
      ],
      [
        { id: 'a', when: [false, true, false, false, false, false] },
        { id: 'b', when: [false, false, false, true, false, false] },
      ],
      6,
    )
    expect(r.stats.maxDrawdown).toBeGreaterThan(0)
  })
})

describe('the report by hand, with commission and slippage', () => {
  // Opens and closes are the same: [100, 100, 110, 106, 96, 100, 104, 120, 114, 114]. Ten units, commission 0.2 a
  // unit on each side, slippage 0.5 against every fill, 10,000 to start.
  //   a, long: signal on bar 0 → bought at the open of bar 1, 100 + 0.5 = 100.5; signal on bar 2 → sold at the open
  //     of bar 3, 106 − 0.5 = 105.5. Gross (105.5 − 100.5) × 10 = 50, fees 0.2 × 10 × 2 = 4: +46.
  //   s, short: signal on bar 4 → sold at the open of bar 5, 100 − 0.5 = 99.5; signal on bar 6 → bought back at the
  //     open of bar 7, 120 + 0.5 = 120.5. Gross (99.5 − 120.5) × 10 = −210, fees 4: −214.
  const prices = [100, 100, 110, 106, 96, 100, 104, 120, 114, 114]
  const entries: EntryOrder[] = [
    { id: 'a', direction: 'long', when: at(10, 0) },
    { id: 's', direction: 'short', when: at(10, 4) },
  ]
  const exits: ExitOrder[] = [
    { id: 'a', when: at(10, 2) },
    { id: 's', when: at(10, 6) },
  ]
  const result = simulate(ohlc(prices), cfg({ defaultQty: 10, commission: 0.2, slippage: 0.5, initialCapital: 10_000 }), entries, exits, 10)

  it('makes the two trades at the prices worked out', () => {
    expect(result.trades.map((trade) => [trade.id, trade.entryBar, trade.entryPrice, trade.exitBar, trade.exitPrice])).toEqual([
      ['a', 1, 100.5, 3, 105.5],
      ['s', 5, 99.5, 7, 120.5],
    ])
    expect(result.trades[0]!.pnl).toBeCloseTo(46, 9)
    expect(result.trades[1]!.pnl).toBeCloseTo(-214, 9)
    expect(result.fills.map((fill) => [fill.bar, fill.kind])).toEqual([[1, 'long-entry'], [3, 'long-exit'], [5, 'short-entry'], [7, 'short-exit']])
  })

  it('has the equity worked out bar by bar', () => {
    expect(result.equity).toEqual([10_000, 9_993, 10_093, 10_046, 10_046, 10_039, 9_999, 9_832, 9_832, 9_832].map((value) => expect.closeTo(value, 9)))
  })

  it('reports net profit, trades, win rate, profit factor and the largest drawdown', () => {
    const { stats } = result
    expect(stats.netProfit).toBeCloseTo(-168, 9)
    expect(stats.netProfitPct).toBeCloseTo(-1.68, 9)
    expect(stats.finalEquity).toBeCloseTo(9_832, 9)
    expect(stats.totalTrades).toBe(2)
    expect(stats.wins).toBe(1)
    expect(stats.losses).toBe(1)
    expect(stats.winRate).toBe(0.5)
    expect(stats.profitFactor).toBeCloseTo(46 / 214, 9)
    // The high was 10,093 after bar 2; the low 9,832 after bar 7.
    expect(stats.maxDrawdown).toBeCloseTo(261, 9)
    expect(stats.maxDrawdownPct).toBeCloseTo((261 / 10_093) * 100, 9)
    expect(stats.avgTradePnl).toBeCloseTo(-84, 9)
    expect(stats.largestWin).toBeCloseTo(46, 9)
    expect(stats.largestLoss).toBeCloseTo(-214, 9)
  })

  it('leaves no trade open, and shows an open one at the end', () => {
    expect(result.open).toEqual([])
    const stillOpen = simulate(ohlc(prices), cfg({ defaultQty: 10, commission: 0.2, slippage: 0.5 }), [{ id: 'a', direction: 'long', when: at(10, 0) }], [], 10)
    expect(stillOpen.trades).toEqual([])
    expect(stillOpen.open).toEqual([{ id: 'a', direction: 'long', qty: 10, entryBar: 1, entryPrice: 100.5 }])
    // Its equity moves with the price: 10,000 − the entry fee 2 + (114 − 100.5) × 10 at the last close.
    expect(stillOpen.equity[9]).toBeCloseTo(10_000 - 2 + 135, 9)
  })

  it('sizes an order as a percent of equity, in whole units', () => {
    const sized = simulate(ohlc(prices), cfg({ defaultQty: 50, qtyType: 'percentEquity', initialCapital: 1_000 }), [{ id: 'a', direction: 'long', when: at(10, 0) }], [{ id: 'a', when: at(10, 2) }], 10)
    // Half of 1,000 at 100 a unit: 5 units.
    expect(sized.trades[0]!.qty).toBe(5)
  })

  it('buys part of a unit when the money doesn’t reach one, as of a coin', () => {
    const btc = prices.map((price) => price * 800)
    // A quarter of 10,000 at about 80,000: 0.03 BTC and a bit, not 0 and no trade.
    const sized = simulate(ohlc(btc), cfg({ defaultQty: 25, qtyType: 'percentEquity', initialCapital: 10_000 }), [{ id: 'a', direction: 'long', when: at(10, 0) }], [{ id: 'a', when: at(10, 2) }], 10)
    expect(sized.trades).toHaveLength(1)
    const qty = sized.trades[0]!.qty
    expect(qty).toBeGreaterThan(0)
    expect(qty * sized.trades[0]!.entryPrice).toBeLessThanOrEqual(2_500)
    expect(qty.toString()).toMatch(/^0\.0\d{3}$/)
  })
})

describe('Sharpe and Sortino: bars a year as the market has them', () => {
  const HOUR = 3_600_000
  const DAY = 24 * HOUR
  const YEAR = 365.25 * DAY

  it('keeps a round-the-clock market at a year over the bar length', () => {
    const btc = Array.from({ length: 3000 }, (_, i) => 1_700_000_000_000 + i * HOUR)
    expect(barsPerYear(btc, btc.length)).toBe(8766)
  })

  it('counts out weekends and nights', () => {
    // Weekdays only, for two years: about 261 bars a year, not 365.25.
    const days: number[] = []
    for (let t = Date.UTC(2024, 0, 1); t < Date.UTC(2026, 0, 1); t += DAY) {
      const weekday = new Date(t).getUTCDay()
      if (weekday !== 0 && weekday !== 6) days.push(t)
    }
    expect(barsPerYear(days, days.length)).toBeCloseTo(((days.length - 1) * YEAR) / (days.at(-1)! - days[0]!), 9)
    expect(barsPerYear(days, days.length)).toBeGreaterThan(260)
    expect(barsPerYear(days, days.length)).toBeLessThan(262)
    // 15m bars of a 6.5-hour session on weekdays: 26 a day.
    const quarters = days.slice(0, 60).flatMap((day) => Array.from({ length: 26 }, (_, k) => day + 14.5 * HOUR + k * 15 * 60_000))
    expect(barsPerYear(quarters, quarters.length)).toBeGreaterThan(26 * 250)
    expect(barsPerYear(quarters, quarters.length)).toBeLessThan(26 * 270)
  })

  it('falls back to the typical bar length on a short series', () => {
    const minutes = Array.from({ length: 100 }, (_, i) => i * 60_000)
    expect(barsPerYear(minutes, minutes.length)).toBe(YEAR / 60_000)
    expect(barsPerYear([0], 1)).toBe(0)
  })

  it('annualises the report\'s Sharpe with them', () => {
    const days: number[] = []
    for (let t = Date.UTC(2025, 0, 1); days.length < 300; t += DAY) {
      const weekday = new Date(t).getUTCDay()
      if (weekday !== 0 && weekday !== 6) days.push(t)
    }
    const prices = days.map((_, i) => 100 + i * 0.5 + (i % 7) * 2)
    const bars: StrategyBars = { ...ohlc(prices), time: days }
    const r = simulate(bars, cfg(), [{ id: 'l', direction: 'long', when: at(prices.length, 0) }], [], prices.length)
    const returns = r.equity.slice(1).map((value, i) => (value! - r.equity[i]!) / r.equity[i]!)
    const mean = returns.reduce((sum, x) => sum + x, 0) / returns.length
    const sd = Math.sqrt(returns.reduce((sum, x) => sum + (x - mean) ** 2, 0) / returns.length)
    expect(r.stats.sharpe).toBeCloseTo((mean / sd) * Math.sqrt(barsPerYear(days, days.length)), 9)
  })
})

describe('a run with no trades says why', () => {
  const prices = [100, 101, 102, 103, 104, 105]
  const long = (when: boolean[]): EntryOrder[] => [{ id: 'l', direction: 'long', when }]

  it('no entry signal, or only one on the last bar, which cannot fill', () => {
    expect(simulate(ohlc(prices), cfg(), long(at(6, -1)), [], 6).noTrades).toBe('no-signal')
    expect(simulate(ohlc(prices), cfg(), long(at(6, 5)), [], 6).noTrades).toBe('no-signal')
  })

  it('an order size of 0 units', () => {
    expect(simulate(ohlc(prices), cfg({ defaultQty: 0 }), long(at(6, 1)), [], 6).noTrades).toBe('size-zero')
  })

  it('no equity to size a share of it from', () => {
    expect(simulate(ohlc(prices), cfg({ qtyType: 'percentEquity', defaultQty: 25, initialCapital: 0 }), long(at(6, 1)), [], 6).noTrades).toBe('no-equity')
  })

  it('says nothing once it has traded, even a trade still open', () => {
    expect(simulate(ohlc(prices), cfg(), long(at(6, 1)), [], 6).noTrades).toBeNull()
    expect(simulate(ohlc(prices), cfg(), long(at(6, 1)), [{ id: 'l', when: at(6, 3) }], 6).noTrades).toBeNull()
  })
})

// a stop or target given for each bar is tested against the level for the bar before, the one
// known as the bar opened. Read from the bar itself, a stop worked out from its own close (close − 2 × ATR) is
// nearly always under its low, so a falling market never hits it.
describe('simulate: a stop or target series is the bar before\'s', () => {
  /** Falling bars: each opens at the last close and falls 10, its low 2 under its close. */
  function falling() {
    const close = [100, 100, 100, 90, 80, 70, 60, 50]
    return {
      open: close.map((c, i) => (i === 0 ? c : close[i - 1]!)),
      high: close.map((c, i) => Math.max(c, i === 0 ? c : close[i - 1]!) + 1),
      low: close.map((c) => c - 2),
      close,
      time: close.map((_, i) => i * 60_000),
    } satisfies StrategyBars
  }

  it('bar i\'s own stop is under its low, but bar i − 1\'s is inside it: the trade stops on bar i, at that level', () => {
    const bars = falling()
    // Each bar's stop is 5 under its own close: under its own low (close − 2), inside the next bar.
    const stop = bars.close.map((c) => c - 5)
    const r = simulate(bars, cfg(), [{ id: 'l', direction: 'long', when: at(8, 1) }], [{ id: 'l', when: null, stop }], 8)
    expect(r.trades).toHaveLength(1)
    // In at bar 2's open (100). Bar 3 falls to 88: bar 2's stop (95) is hit there, at 95.
    expect(r.trades[0]).toMatchObject({ entryBar: 2, exitBar: 3, exitPrice: 95, reason: 'stop' })
  })

  it('a short and a target read the bar before too', () => {
    const bars = falling()
    // A short's target 3 under each close: not reached by bar i itself (its low is 2 under), but inside bar i + 1.
    const limit = bars.close.map((c) => c - 3)
    const r = simulate(bars, cfg(), [{ id: 's', direction: 'short', when: at(8, 2) }], [{ id: 's', when: null, limit }], 8)
    // In at bar 3's open (100); bar 4 (90 → 80, low 78) reaches bar 3's target, 87.
    expect(r.trades[0]).toMatchObject({ entryBar: 3, exitBar: 4, exitPrice: 87, reason: 'limit' })
  })

  it('an empty value for the bar before means no level on this bar, and a fixed number is as before', () => {
    const bars = falling()
    const stop: Array<number | null> = bars.close.map((c) => c - 5)
    stop[2] = null
    const r = simulate(bars, cfg(), [{ id: 'l', direction: 'long', when: at(8, 1) }], [{ id: 'l', when: null, stop }], 8)
    // Bar 3 has no stop (bar 2's is empty); bar 4 tests bar 3's (85) and stops there.
    expect(r.trades[0]).toMatchObject({ exitBar: 4, exitPrice: 85, reason: 'stop' })
    const fixed = simulate(bars, cfg(), [{ id: 'l', direction: 'long', when: at(8, 1) }], [{ id: 'l', when: null, stop: new Array(8).fill(89) }], 8)
    expect(fixed.trades[0]).toMatchObject({ exitBar: 3, exitPrice: 89, reason: 'stop' })
  })

  it('a bar that opens past the bar before\'s stop fills at its open', () => {
    const bars = falling()
    const stop = bars.close.map((c) => c - 15) // bar 2's is 85, under bar 3's low (88): bar 3 holds
    bars.open[4] = 70 // bar 4 gaps down through bar 3's stop (75)
    bars.low[4] = 68
    const r = simulate(bars, cfg(), [{ id: 'l', direction: 'long', when: at(8, 1) }], [{ id: 'l', when: null, stop }], 8)
    expect(r.trades[0]).toMatchObject({ exitBar: 4, exitPrice: 70, reason: 'stop' })
  })
})
