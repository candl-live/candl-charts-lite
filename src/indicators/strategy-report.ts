/**
 * What a strategy's report says: the numbers as cards, the rest as a short table, and the
 * trades as rows. Pure text, so the desktop's panel under the chart and the phone's drawer show the
 * same words.
 */
import type { StrategyConfig, Trade } from './scripting/strategy'
import type { IndicatorStrategy } from './types'

/** How the chart the strategy is on writes a price and a time. */
export interface ReportFormat {
  price(value: number): string
  time(ms: number): string
}

export interface ReportCard {
  key: 'net' | 'trades' | 'win' | 'factor' | 'drawdown'
  label: string
  value: string
  detail?: string
  /** Green or red: a gain or a loss. */
  tone?: 'up' | 'down'
}

export interface ReportDetail {
  label: string
  value: string
  tone?: 'up' | 'down'
}

export interface TradeRow {
  /** 1 for the first trade made. */
  number: number
  type: 'Long' | 'Short'
  /** The name the strategy gave its entry. */
  signal: string
  entry: string
  entryTime: string
  /** "Open" while the trade is still going. */
  exit: string
  exitTime: string
  qty: string
  pnl: string
  pnlPct: string
  tone?: 'up' | 'down'
  bars: string
  reason: string
  open: boolean
}

const grouped = (value: number, digits: number): string => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** A profit or loss: "+1,234.56", "−214.00", "0.00". */
export function moneyText(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = grouped(Math.abs(value), 2)
  return value > 0 && text !== '0.00' ? `+${text}` : value < 0 && text !== '0.00' ? `−${text}` : text
}

/** A percentage with its sign: "+12.35%". */
export function percentText(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  const text = grouped(Math.abs(value), digits)
  return value > 0 && Number(text) !== 0 ? `+${text}%` : value < 0 && Number(text) !== 0 ? `−${text}%` : `${text}%`
}

const toneOf = (value: number): 'up' | 'down' | undefined => (value > 0 ? 'up' : value < 0 ? 'down' : undefined)

/** How many units, with no more digits than they need (up to six). */
export function quantityText(qty: number): string {
  if (!Number.isFinite(qty)) return '—'
  return Number(qty.toFixed(6)).toLocaleString('en-US', { maximumFractionDigits: 6 })
}

export function profitFactorText(factor: number, trades: number): string {
  if (trades === 0) return '—'
  return factor >= 999 ? '∞' : grouped(factor, 2)
}

/** The five numbers the report leads with. */
export function reportCards(strategy: IndicatorStrategy): ReportCard[] {
  const { stats, open } = strategy
  return [
    { key: 'net', label: 'Net profit', value: moneyText(stats.netProfit), detail: percentText(stats.netProfitPct), tone: toneOf(stats.netProfit) },
    { key: 'trades', label: 'Total trades', value: String(stats.totalTrades), ...(open.length > 0 ? { detail: `${open.length} open` } : {}) },
    { key: 'win', label: 'Win rate', value: stats.totalTrades === 0 ? '—' : `${Math.round(stats.winRate * 100)}%`, ...(stats.totalTrades > 0 ? { detail: `${stats.wins} of ${stats.totalTrades}` } : {}) },
    { key: 'factor', label: 'Profit factor', value: profitFactorText(stats.profitFactor, stats.totalTrades) },
    { key: 'drawdown', label: 'Largest drawdown', value: stats.maxDrawdown > 0 ? moneyText(-stats.maxDrawdown) : '0.00', detail: `${grouped(stats.maxDrawdownPct, 2)}%`, ...(stats.maxDrawdown > 0 ? { tone: 'down' as const } : {}) },
  ]
}

/** The numbers beyond those, for a short table. */
export function reportDetails(strategy: IndicatorStrategy): ReportDetail[] {
  const { stats } = strategy
  const ratio = (value: number): string => (Number.isFinite(value) ? grouped(value, 2) : '—')
  return [
    { label: 'Starting capital', value: grouped(stats.initialCapital, 2) },
    { label: 'Final equity', value: grouped(stats.finalEquity, 2) },
    { label: 'Average trade', value: moneyText(stats.avgTradePnl), tone: toneOf(stats.avgTradePnl) },
    { label: 'Average win', value: moneyText(stats.avgWin), tone: toneOf(stats.avgWin) },
    { label: 'Average loss', value: stats.avgLoss > 0 ? moneyText(-stats.avgLoss) : '0.00', tone: stats.avgLoss > 0 ? 'down' : undefined },
    { label: 'Largest win', value: moneyText(stats.largestWin), tone: toneOf(stats.largestWin) },
    { label: 'Largest loss', value: moneyText(stats.largestLoss), tone: toneOf(stats.largestLoss) },
    { label: 'Most wins in a row', value: String(stats.maxConsecutiveWins) },
    { label: 'Most losses in a row', value: String(stats.maxConsecutiveLosses) },
    { label: 'Average bars held', value: grouped(stats.avgBarsHeld, 1) },
    { label: 'Sharpe ratio', value: ratio(stats.sharpe) },
    { label: 'Sortino ratio', value: ratio(stats.sortino) },
  ]
}

/** The settings it ran with, in a line: "Starting capital 10,000 · Order size 2 units · Commission 0.5 · Slippage 0.25". */
export function settingsText(config: StrategyConfig): string {
  const size = config.qtyType === 'percentEquity' ? `${quantityText(config.defaultQty)}% of equity` : `${quantityText(config.defaultQty)} unit${config.defaultQty === 1 ? '' : 's'}`
  return `Starting capital ${grouped(config.initialCapital, 2).replace(/\.00$/, '')} · Order size ${size} · Commission ${quantityText(config.commission)} · Slippage ${quantityText(config.slippage)}`
}

/** Why a run made no trade, in a line; null when it made one or doesn't say. */
export function noTradesText(strategy: IndicatorStrategy): string | null {
  if (strategy.trades.length > 0 || strategy.open.length > 0) return null
  const { config } = strategy
  switch (strategy.noTrades) {
    case 'no-signal':
      return 'No trades: no entry signal fired on the bars loaded.'
    case 'size-zero':
      return config.qtyType === 'percentEquity'
        ? `No trades: ${quantityText(config.defaultQty)}% of equity came to 0 units at these prices. Use a larger share or a fixed size.`
        : 'No trades: the order size came to 0 units.'
    case 'no-equity':
      return 'No trades: there was not enough equity to place an order.'
    default:
      return null
  }
}

const REASONS: Record<Trade['reason'], string> = { signal: 'Signal', stop: 'Stop', limit: 'Target', trail: 'Trailing stop', eod: 'End of data' }

/** The chart's bars, as far as the open trades need them. */
export interface ReportChart {
  /** The last bar's close: what an open trade is valued at. */
  lastPrice: number | null
  lastBar: number
  /** A bar's open time (ms), or null if the chart doesn't have that bar. */
  timeOf(bar: number): number | null
}

/** Every trade, the newest first: the closed ones, then the ones still open, valued at the last price. */
export function tradeRows(strategy: IndicatorStrategy, chart: ReportChart, format: ReportFormat): TradeRow[] {
  const rows: TradeRow[] = strategy.trades.map((trade, index) => ({
    number: index + 1,
    type: trade.direction === 'long' ? 'Long' : 'Short',
    signal: trade.id,
    entry: format.price(trade.entryPrice),
    entryTime: format.time(trade.entryTime),
    exit: trade.exitPrice === null ? '—' : format.price(trade.exitPrice),
    exitTime: trade.exitTime === null ? '' : format.time(trade.exitTime),
    qty: quantityText(trade.qty),
    pnl: moneyText(trade.pnl),
    pnlPct: percentText(trade.pnlPct * 100),
    tone: toneOf(trade.pnl),
    bars: String(trade.barsHeld),
    reason: REASONS[trade.reason],
    open: false,
  }))
  strategy.open.forEach((trade, index) => {
    const sign = trade.direction === 'long' ? 1 : -1
    const pnl = chart.lastPrice === null ? 0 : (chart.lastPrice - trade.entryPrice) * trade.qty * sign
    const notional = trade.entryPrice * trade.qty
    const entryTime = chart.timeOf(trade.entryBar)
    rows.push({
      number: strategy.trades.length + index + 1,
      type: trade.direction === 'long' ? 'Long' : 'Short',
      signal: trade.id,
      entry: format.price(trade.entryPrice),
      entryTime: entryTime === null ? '' : format.time(entryTime),
      exit: 'Open',
      exitTime: '',
      qty: quantityText(trade.qty),
      pnl: moneyText(pnl),
      pnlPct: percentText(notional !== 0 ? (pnl / notional) * 100 : 0),
      tone: toneOf(pnl),
      bars: String(Math.max(0, chart.lastBar - trade.entryBar)),
      reason: 'Open',
      open: true,
    })
  })
  return rows.reverse()
}
