/**
 * What a strategy draws on the chart: each fill as an arrow with its price (green for a
 * long entry, red for a short one, grey for an exit), and a dashed line at the entry price of
 * each trade still open, running on from its entry to the right edge.
 */
import type { IndicatorLine, IndicatorMarker, IndicatorShapes } from '../types'
import type { TradeFill } from './strategy'

const LONG = '#089981'
const SHORT = '#f23645'
const EXIT = '#787b86'

/** How many of the latest fills are drawn (the report lists every trade). */
export const MAX_DRAWN_FILLS = 2_000

export interface OpenTrade {
  id: string
  direction: 'long' | 'short'
  qty: number
  entryBar: number
  entryPrice: number
}

export function strategyShapes(fills: readonly TradeFill[], open: readonly OpenTrade[], lastBar: number, format: (price: number) => string): IndicatorShapes {
  const markers = fills.slice(-MAX_DRAWN_FILLS).map((fill): IndicatorMarker => {
    // Buying (a long entry, a short exit) is an arrow up, from below the price; selling an arrow down, from above it.
    const buying = fill.kind === 'long-entry' || fill.kind === 'short-exit'
    const color = fill.kind === 'long-entry' ? LONG : fill.kind === 'short-entry' ? SHORT : EXIT
    return {
      index: fill.bar,
      position: 'price',
      price: fill.price,
      shape: buying ? 'arrowUp' : 'arrowDown',
      color,
      text: format(fill.price).slice(0, 40),
      tip: true,
    }
  })
  const lines = open.map((trade): IndicatorLine => ({
    i1: trade.entryBar,
    p1: trade.entryPrice,
    i2: Math.max(trade.entryBar, lastBar),
    p2: trade.entryPrice,
    color: trade.direction === 'long' ? LONG : SHORT,
    width: 1,
    dash: 'dashed',
    extend: 'right',
  }))
  return { markers, lines, labels: [], boxes: [] }
}
