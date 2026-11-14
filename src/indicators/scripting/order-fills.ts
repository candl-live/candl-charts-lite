/**
 * A strategy's order fills as an alert condition, as the original offers them on a strategy: an alert
 * on them goes off at each bar where one of the strategy's orders filled, saying what filled ("Cross strategy: order
 * buy @ 1 filled on BTCUSDT. New strategy position is 1"). It is a condition like an alertcondition's, true on the
 * bars with a fill, so the browser fires it as it fires one (when it turns true on a bar); the
 * `fills` mark keeps it apart from a condition of the script's that happens to have the same title.
 */
import type { IndicatorAlertCondition } from '../types'
import type { TradeFill } from './strategy'

/** How the condition reads in New alert, and in the alert's name. */
export const ORDER_FILLS_TITLE = 'Order fills'

const ACTION: Record<TradeFill['kind'], 'buy' | 'sell'> = { 'long-entry': 'buy', 'short-exit': 'buy', 'short-entry': 'sell', 'long-exit': 'sell' }
const SIGN: Record<TradeFill['kind'], 1 | -1> = { 'long-entry': 1, 'short-exit': 1, 'short-entry': -1, 'long-exit': -1 }

/** A size without float noise: 0.1 + 0.2 reads 0.3. */
const amount = (value: number): string => String(Number(value.toFixed(8)))

/**
 * The fills of a strategy that ran on `bars` bars of `symbol`, oldest first, as a condition: true on each bar with a
 * fill. Its message says what filled on the latest bar that had one, and the position after it.
 */
export function orderFillsCondition(fills: readonly Pick<TradeFill, 'bar' | 'kind' | 'qty'>[], bars: number, strategy: string, symbol: string): IndicatorAlertCondition {
  const when = new Array<boolean>(bars).fill(false)
  let position = 0
  let latestBar = -1
  let latest: string[] = []
  for (const fill of fills) {
    if (!(fill.bar >= 0 && fill.bar < bars)) continue
    when[fill.bar] = true
    position += SIGN[fill.kind] * fill.qty
    if (fill.bar !== latestBar) {
      latestBar = fill.bar
      latest = []
    }
    latest.push(`order ${ACTION[fill.kind]} @ ${amount(fill.qty)} filled on ${symbol}`)
  }
  const message = latest.length > 0 ? `${strategy}: ${latest.join(', ')}. New strategy position is ${amount(position)}` : `${strategy}: ${ORDER_FILLS_TITLE}`
  return { title: ORDER_FILLS_TITLE, message, when, fills: true }
}
