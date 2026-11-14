/**
 * Strategies: a script that places orders with `strategy.entry`, `strategy.exit`
 * and `strategy.close` is simulated bar by bar over the chart's bars, and gives its trades,
 * an equity curve and the numbers of a report. Ported from the classic engine, with
 * the same fill model, so a script written for it makes the same trades here.
 *
 * Pure: no DOM, no worker; it runs in the script worker after the script has run, and in
 * node under vitest.
 *
 * THE FILL MODEL (what keeps a backtest honest): a signal that is true on bar i is filled
 * at the next bar's open, so nothing at bar i depends on anything after it; a signal on the
 * last bar can't fill and is dropped. Stops and targets are filled inside the bar, from the
 * levels known before it (a series' level for the bar before); if both would be hit
 * in one bar the stop wins.
 */

export interface StrategyConfig {
  initialCapital: number
  /** Order size: units, or a percent of equity (see qtyType). */
  defaultQty: number
  qtyType: 'fixed' | 'percentEquity'
  /** How many entries with one id may be open at once. */
  pyramiding: number
  /** A cost per unit on each side of a trade, in price terms. */
  commission: number
  /** Price given up against you on every fill. */
  slippage: number
}

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  initialCapital: 10_000,
  defaultQty: 1,
  qtyType: 'fixed',
  pyramiding: 1,
  commission: 0,
  slippage: 0,
}

export interface EntryOrder {
  id: string
  direction: 'long' | 'short'
  when: boolean[]
  qty?: number
}

export interface ExitOrder {
  /** The entry id to close, or 'all'. */
  id: string
  /** A signal to exit on, at the next open; null for none. */
  when: boolean[] | null
  /** A part to close of each matching entry (default: all of it). */
  qty?: number
  /** Close at the last bar's close (strategy.close with no condition). */
  flatten?: boolean
  /** A stop-loss price for each bar, filled inside the bar. */
  stop?: (number | null)[]
  /** A take-profit price for each bar, filled inside the bar. */
  limit?: (number | null)[]
  /** A trailing stop's distance in price, off the best price since entry. */
  trail?: number
}

export interface StrategyBars {
  open: ArrayLike<number>
  high: ArrayLike<number>
  low: ArrayLike<number>
  close: ArrayLike<number>
  time: ArrayLike<number>
}

/** One trade of the backtest. */
export interface Trade {
  /** The entry's id ('long', 'short', …). */
  id: string
  direction: 'long' | 'short'
  qty: number
  entryBar: number
  entryTime: number
  entryPrice: number
  /** Null while the trade is still open (at the last bar). */
  exitBar: number | null
  exitTime: number | null
  exitPrice: number | null
  /** Profit or loss after both commissions, in price × units. */
  pnl: number
  pnlPct: number
  barsHeld: number
  /** The best and the worst the trade was, while held (mfe ≥ 0, mae ≤ 0). */
  mfe: number
  mae: number
  /** What closed it. */
  reason: 'signal' | 'stop' | 'limit' | 'trail' | 'eod'
}

export interface StrategyStats {
  netProfit: number
  netProfitPct: number
  totalTrades: number
  wins: number
  losses: number
  /** 0 to 1. */
  winRate: number
  maxDrawdown: number
  maxDrawdownPct: number
  /** Gross profit over gross loss; 999 when nothing was lost. */
  profitFactor: number
  avgTradePnl: number
  initialCapital: number
  finalEquity: number
  sharpe: number
  sortino: number
  calmar: number
  avgWin: number
  avgLoss: number
  largestWin: number
  largestLoss: number
  maxConsecutiveWins: number
  maxConsecutiveLosses: number
  avgBarsHeld: number
}

/** A fill, for the chart: where, what way, and its entry's id on an entry. */
export interface TradeFill {
  bar: number
  price: number
  /** What it is: an entry or an exit, long or short. */
  kind: 'long-entry' | 'short-entry' | 'long-exit' | 'short-exit'
  /** How much filled (an alert on a strategy's fills says it). */
  qty: number
  text?: string
}

/**
 * Why a run made no trade at all, for the report to say: no entry signal could fill,
 * every order's size came to 0 units, or there was no equity left to size one from.
 */
export type NoTradesReason = 'no-signal' | 'size-zero' | 'no-equity'

export interface StrategyResult {
  /** Null unless the run made no trade, closed or open. */
  noTrades: NoTradesReason | null
  /** The equity after each bar closes. */
  equity: (number | null)[]
  trades: Trade[]
  stats: StrategyStats
  fills: TradeFill[]
  /** Open trades at the last bar: for the line the chart draws. */
  open: Array<{ id: string; direction: 'long' | 'short'; qty: number; entryBar: number; entryPrice: number }>
}

interface Lot {
  id: string
  direction: 'long' | 'short'
  qty: number
  entryBar: number
  entryPrice: number
  /** The best price since entry (highest high long, lowest low short): trailing stops and the best the trade was. */
  trailExtreme: number
  /** The worst price since entry. */
  advExtreme: number
}

const isNum = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)

/** Simulates the orders over `n` bars. O(n + trades). */
export function simulate(bars: StrategyBars, config: StrategyConfig, entries: EntryOrder[], exits: ExitOrder[], n: number): StrategyResult {
  const { open, high, low, close, time } = bars
  const { initialCapital, defaultQty, qtyType, commission, slippage } = config
  const pyramiding = Math.max(1, Math.floor(config.pyramiding) || 1)
  const protective = exits.filter((exit) => exit.stop || exit.limit || typeof exit.trail === 'number')
  const protectionFor = (id: string): ExitOrder | undefined => protective.find((exit) => exit.id === id || exit.id === 'all')

  const equity = new Array<number | null>(n).fill(null)
  const trades: Trade[] = []
  const fills: TradeFill[] = []
  const openLots: Lot[] = []
  let realized = 0
  // What happened to the entry signals, to say why there was no trade.
  let signals = 0
  let sizedZero = 0
  let noEquity = 0

  /** The price you really transact at: slippage always moves against you. */
  const fillPrice = (price: number, direction: 'long' | 'short', side: 'entry' | 'exit'): number => {
    // Buying (a long entry, a short exit) pays more; selling gets less.
    const buying = (direction === 'long') === (side === 'entry')
    return buying ? price + slippage : price - slippage
  }

  const unrealizedAt = (bar: number): number => {
    const last = close[bar]
    if (!isNum(last)) return 0
    let total = 0
    for (const lot of openLots) total += (last - lot.entryPrice) * lot.qty * (lot.direction === 'long' ? 1 : -1)
    return total
  }

  const sizeOf = (order: EntryOrder, equityNow: number, price: number): number => {
    const base = typeof order.qty === 'number' && order.qty > 0 ? order.qty : defaultQty
    if (qtyType === 'percentEquity') {
      if (!(price > 0)) return 0
      const raw = (equityNow * (base / 100)) / price
      if (!(raw > 0)) return 0
      // Whole units where the money buys one or more; else part of one, to three figures, as a coin or a lot is
      // bought: $2,500 of BTC at 80,000 is 0.0312, not 0 and no trade at all.
      if (raw >= 1) return Math.floor(raw)
      const step = 10 ** (Math.floor(Math.log10(raw)) - 2)
      return Number((Math.floor(raw / step) * step).toPrecision(3))
    }
    return Math.max(0, base)
  }

  /** Closes `quantity` (default: all) of lot `k` at `price`; a part shrinks the lot, all of it removes it. */
  const closeLot = (k: number, bar: number, price: number, reason: Trade['reason'], quantity?: number): void => {
    const lot = openLots[k]!
    const q = Math.max(0, Math.min(quantity ?? lot.qty, lot.qty))
    if (q <= 0) return
    const exitPrice = fillPrice(price, lot.direction, 'exit')
    const sign = lot.direction === 'long' ? 1 : -1
    const gross = (exitPrice - lot.entryPrice) * q * sign
    const fee = commission * q
    // The entry fee (for the whole entry) came off `realized` when it filled; only this exit's fee lands now.
    // The trade's own profit counts both sides' fees for the part closed.
    realized += gross - fee
    const pnl = gross - fee * 2
    const notional = lot.entryPrice * q
    trades.push({
      id: lot.id,
      direction: lot.direction,
      qty: q,
      entryBar: lot.entryBar,
      entryTime: time[lot.entryBar]!,
      entryPrice: lot.entryPrice,
      exitBar: bar,
      exitTime: time[bar] ?? null,
      exitPrice,
      pnl,
      pnlPct: notional !== 0 ? pnl / notional : 0,
      barsHeld: bar - lot.entryBar,
      mfe: (lot.trailExtreme - lot.entryPrice) * q * sign,
      mae: (lot.advExtreme - lot.entryPrice) * q * sign,
      reason,
    })
    fills.push({ bar, price: exitPrice, kind: lot.direction === 'long' ? 'long-exit' : 'short-exit', qty: q })
    if (q >= lot.qty) openLots.splice(k, 1)
    else lot.qty -= q
  }

  /** Closes the lots of entry `id` ('all' = every one) at `price`. */
  const closeById = (id: string, bar: number, price: number, reason: Trade['reason'], quantity?: number): void => {
    for (let k = openLots.length - 1; k >= 0; k--) {
      if (id !== 'all' && openLots[k]!.id !== id) continue
      closeLot(k, bar, price, reason, quantity)
    }
  }

  for (let f = 0; f < n; f++) {
    const hi = high[f]!
    const lo = low[f]!
    const op = open[f]!

    // (A) Stops, targets and trailing stops on the lots that were open when this bar began. A level is
    // worked out from the extreme up to the previous bar, so this bar's own high can't loosen a stop that
    // it also hit. The stop is tried first.
    if (isNum(hi) && isNum(lo)) {
      for (let k = openLots.length - 1; k >= 0; k--) {
        const lot = openLots[k]!
        if (lot.entryBar >= f) continue // armed from the bar after the entry
        const protection = protectionFor(lot.id)
        if (!protection) continue
        const longSide = lot.direction === 'long'
        // A stop or target given as a series is the level for the bar before: what was known as this
        // bar opened. (Read from this bar, a stop worked out from its own close is nearly always out of its reach.)
        // A lot is armed from the bar after its entry, so f − 1 is always a bar.
        const known = f - 1
        // The stop is the tighter of the fixed one and the trailing one.
        let stopLevel: number | null = protection.stop && isNum(protection.stop[known]) ? protection.stop[known]! : null
        let stopIsTrail = false
        if (typeof protection.trail === 'number' && protection.trail > 0) {
          const trailLevel = longSide ? lot.trailExtreme - protection.trail : lot.trailExtreme + protection.trail
          if (stopLevel === null || (longSide ? trailLevel > stopLevel : trailLevel < stopLevel)) {
            stopLevel = trailLevel
            stopIsTrail = true
          }
        }
        const limitLevel = protection.limit && isNum(protection.limit[known]) ? protection.limit[known]! : null
        if (stopLevel !== null && (longSide ? lo <= stopLevel : hi >= stopLevel)) {
          // At the stop, or at the open if the bar gapped through it.
          const price = longSide ? Math.min(stopLevel, op) : Math.max(stopLevel, op)
          closeLot(k, f, isNum(price) ? price : stopLevel, stopIsTrail ? 'trail' : 'stop', protection.qty)
        } else if (limitLevel !== null && (longSide ? hi >= limitLevel : lo <= limitLevel)) {
          const price = longSide ? Math.max(limitLevel, op) : Math.min(limitLevel, op)
          closeLot(k, f, isNum(price) ? price : limitLevel, 'limit', protection.qty)
        }
      }
    }

    // (B) This bar's extremes join the lots' best and worst (after the check above).
    if (isNum(hi) && isNum(lo)) {
      for (const lot of openLots) {
        if (lot.direction === 'long') {
          lot.trailExtreme = Math.max(lot.trailExtreme, hi)
          lot.advExtreme = Math.min(lot.advExtreme, lo)
        } else {
          lot.trailExtreme = Math.min(lot.trailExtreme, lo)
          lot.advExtreme = Math.max(lot.advExtreme, hi)
        }
      }
    }

    // (C) The orders the previous bar's signals made fill at this bar's open: exits first, so a flip reverses cleanly.
    if (f >= 1 && isNum(op)) {
      const signalBar = f - 1
      for (const exit of exits) {
        if (exit.flatten || !exit.when) continue
        if (exit.when[signalBar] === true) closeById(exit.id, f, op, 'signal', exit.qty)
      }
      for (const entry of entries) {
        if (entry.when[signalBar] !== true) continue
        const held = openLots.reduce((count, lot) => (lot.id === entry.id ? count + 1 : count), 0)
        if (held >= pyramiding) continue
        const price = fillPrice(op, entry.direction, 'entry')
        const equityNow = initialCapital + realized + unrealizedAt(f)
        signals++
        const qty = sizeOf(entry, equityNow, price)
        if (qty <= 0) {
          if (qtyType === 'percentEquity' && !(equityNow > 0)) noEquity++
          else sizedZero++
          continue
        }
        realized -= commission * qty
        openLots.push({
          id: entry.id,
          direction: entry.direction,
          qty,
          entryBar: f,
          entryPrice: price,
          trailExtreme: entry.direction === 'long' ? (isNum(hi) ? hi : price) : isNum(lo) ? lo : price,
          advExtreme: entry.direction === 'long' ? (isNum(lo) ? lo : price) : isNum(hi) ? hi : price,
        })
        fills.push({ bar: f, price, kind: entry.direction === 'long' ? 'long-entry' : 'short-entry', qty, text: entry.id })
      }
    }

    equity[f] = initialCapital + realized + unrealizedAt(f)
  }

  // strategy.close() with no condition closes what is open at the last bar's close
  // (the next-open rule can't fill a signal on the last bar).
  if (n > 0) {
    const flattenAll = exits.some((exit) => exit.flatten && exit.id === 'all')
    const flattenIds = new Set(exits.filter((exit) => exit.flatten && exit.id !== 'all').map((exit) => exit.id))
    if (flattenAll || flattenIds.size > 0) {
      const lastClose = close[n - 1]!
      if (isNum(lastClose)) {
        if (flattenAll) closeById('all', n - 1, lastClose, 'eod')
        else for (const id of flattenIds) closeById(id, n - 1, lastClose, 'eod')
        equity[n - 1] = initialCapital + realized + unrealizedAt(n - 1)
      }
    }
  }

  const open_ = openLots.map((lot) => ({ id: lot.id, direction: lot.direction, qty: lot.qty, entryBar: lot.entryBar, entryPrice: lot.entryPrice }))
  const noTrades: NoTradesReason | null = trades.length > 0 || open_.length > 0 ? null
    : signals === 0 ? 'no-signal' : noEquity > 0 && sizedZero === 0 ? 'no-equity' : 'size-zero'
  return { noTrades, equity, trades, stats: computeStats(equity, trades, initialCapital, n, time), fills, open: open_ }
}

const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000

/** Under this span, bars a year come from the typical bar length: too short to have seen a weekend. */
const MIN_MEASURED_SPAN_MS = 28 * 24 * 3600 * 1000

/**
 * How many bars a year the series really has, for annualising Sharpe and Sortino:
 * its bars over the years they span, so a market with nights and weekends counts
 * them out (NVDA 1D about 251, not 365.25;). Around the clock it is the same
 * as a year over the bar length (BTC 1H 8,766). A series under four weeks, or one
 * without times, falls back to a year over its typical (median) bar length.
 */
export function barsPerYear(time: ArrayLike<number>, n: number): number {
  let first = -1
  let last = -1
  for (let i = 0; i < Math.min(n, time.length); i++) {
    if (!isNum(time[i])) continue
    if (first < 0) first = i
    last = i
  }
  const span = first >= 0 ? time[last]! - time[first]! : 0
  // Bars × year first, then ÷ span: whole numbers until the one division, so BTC 1H is 8766 exactly.
  if (span >= MIN_MEASURED_SPAN_MS) return ((last - first) * MS_PER_YEAR) / span
  const spans: number[] = []
  for (let i = 1; i < time.length; i++) if (isNum(time[i]) && isNum(time[i - 1])) spans.push(time[i]! - time[i - 1]!)
  spans.sort((a, b) => a - b)
  const barMs = spans.length ? spans[Math.floor(spans.length / 2)]! : 0
  return barMs > 0 ? MS_PER_YEAR / barMs : 0
}

function computeStats(equity: (number | null)[], trades: Trade[], initialCapital: number, n: number, time: ArrayLike<number>): StrategyStats {
  let wins = 0
  let losses = 0
  let grossProfit = 0
  let grossLoss = 0
  let pnlSum = 0
  let barsHeldSum = 0
  let largestWin = 0
  let largestLoss = 0
  let maxConsecutiveWins = 0
  let maxConsecutiveLosses = 0
  let runWins = 0
  let runLosses = 0
  const closedTrades = trades.filter((trade) => trade.exitBar !== null)
  for (const trade of closedTrades) {
    pnlSum += trade.pnl
    barsHeldSum += trade.barsHeld
    if (trade.pnl > largestWin) largestWin = trade.pnl
    if (trade.pnl < largestLoss) largestLoss = trade.pnl
    if (trade.pnl > 0) {
      wins++
      grossProfit += trade.pnl
      runWins++
      runLosses = 0
      if (runWins > maxConsecutiveWins) maxConsecutiveWins = runWins
    } else if (trade.pnl < 0) {
      losses++
      grossLoss += -trade.pnl
      runLosses++
      runWins = 0
      if (runLosses > maxConsecutiveLosses) maxConsecutiveLosses = runLosses
    } else {
      runWins = 0
      runLosses = 0
    }
  }
  const closed = closedTrades.length
  const finalEquity = n > 0 ? equity[n - 1] ?? initialCapital : initialCapital
  const netProfit = finalEquity - initialCapital

  // The deepest fall from a high on the equity curve.
  let peak = -Infinity
  let maxDrawdown = 0
  let maxDrawdownPct = 0
  for (const value of equity) {
    if (value === null) continue
    if (value > peak) peak = value
    const drop = peak - value
    if (drop > maxDrawdown) maxDrawdown = drop
    if (peak > 0) {
      const pct = (drop / peak) * 100
      if (pct > maxDrawdownPct) maxDrawdownPct = pct
    }
  }

  // The bars' returns of equity, annualised, for Sharpe and Sortino.
  const returns: number[] = []
  let previous: number | null = null
  for (const value of equity) {
    if (value === null) {
      previous = null
      continue
    }
    if (previous !== null && previous > 0) returns.push((value - previous) / previous)
    previous = value
  }
  const periodsPerYear = barsPerYear(time, n)
  const annual = periodsPerYear > 0 ? Math.sqrt(periodsPerYear) : 0
  const mean = returns.length ? returns.reduce((sum, r) => sum + r, 0) / returns.length : 0
  const variance = returns.length ? returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / returns.length : 0
  const sd = Math.sqrt(variance)
  const downside = returns.filter((r) => r < 0)
  const downsideSd = Math.sqrt(downside.length ? downside.reduce((sum, r) => sum + r * r, 0) / downside.length : 0)
  const sharpe = sd > 0 ? (mean / sd) * annual : 0
  const sortino = downsideSd > 0 ? (mean / downsideSd) * annual : 0

  // Calmar: the yearly growth over the deepest fall.
  const years = time.length > 1 && isNum(time[0]) && isNum(time[n - 1]) ? (time[n - 1]! - time[0]!) / MS_PER_YEAR : 0
  const growth = years > 0 && initialCapital > 0 && finalEquity > 0 ? (finalEquity / initialCapital) ** (1 / years) - 1 : 0
  const calmar = maxDrawdownPct > 0 ? Math.max(-999, Math.min(999, (growth * 100) / maxDrawdownPct)) : 0

  const profitFactor = grossLoss > 0 ? Math.min(999, grossProfit / grossLoss) : grossProfit > 0 ? 999 : 0

  return {
    netProfit,
    netProfitPct: initialCapital !== 0 ? (netProfit / initialCapital) * 100 : 0,
    totalTrades: closed,
    wins,
    losses,
    winRate: closed > 0 ? wins / closed : 0,
    maxDrawdown,
    maxDrawdownPct,
    profitFactor,
    avgTradePnl: closed > 0 ? pnlSum / closed : 0,
    initialCapital,
    finalEquity,
    sharpe,
    sortino,
    calmar,
    avgWin: wins > 0 ? grossProfit / wins : 0,
    avgLoss: losses > 0 ? grossLoss / losses : 0,
    largestWin,
    largestLoss,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    avgBarsHeld: closed > 0 ? barsHeldSum / closed : 0,
  }
}
