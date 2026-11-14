import { describe, expect, it } from 'vitest'
import { MAX_DRAWN_FILLS, strategyShapes } from './strategy-shapes'
import type { TradeFill } from './strategy'

// What a strategy draws on the chart: an arrow with its price at each fill, a line for each open trade.

const format = (price: number): string => price.toFixed(1)

describe('strategyShapes', () => {
  it('draws a long entry as a green arrow up from below the price, and its exit as a grey arrow down', () => {
    const fills: TradeFill[] = [
      { bar: 3, price: 100.5, kind: 'long-entry', qty: 1, text: 'long' },
      { bar: 7, price: 108, kind: 'long-exit', qty: 1 },
    ]
    const { markers } = strategyShapes(fills, [], 9, format)
    expect(markers).toEqual([
      { index: 3, position: 'price', price: 100.5, shape: 'arrowUp', color: '#089981', text: '100.5', tip: true },
      { index: 7, position: 'price', price: 108, shape: 'arrowDown', color: '#787b86', text: '108.0', tip: true },
    ])
  })

  it('draws a short entry as a red arrow down from above the price, and its exit as an arrow up', () => {
    const { markers } = strategyShapes([{ bar: 2, price: 50, kind: 'short-entry', qty: 1 }, { bar: 5, price: 45, kind: 'short-exit', qty: 1 }], [], 9, format)
    expect(markers.map((marker) => [marker.shape, marker.color])).toEqual([['arrowDown', '#f23645'], ['arrowUp', '#787b86']])
  })

  it('runs a dashed line from an open trade’s entry to the right edge, in its colour', () => {
    const { lines } = strategyShapes([], [
      { id: 'a', direction: 'long', qty: 1, entryBar: 4, entryPrice: 100 },
      { id: 'b', direction: 'short', qty: 2, entryBar: 6, entryPrice: 90 },
    ], 12, format)
    expect(lines).toEqual([
      { i1: 4, p1: 100, i2: 12, p2: 100, color: '#089981', width: 1, dash: 'dashed', extend: 'right' },
      { i1: 6, p1: 90, i2: 12, p2: 90, color: '#f23645', width: 1, dash: 'dashed', extend: 'right' },
    ])
  })

  it('keeps only the latest fills when there are more than the chart should draw', () => {
    const fills: TradeFill[] = Array.from({ length: MAX_DRAWN_FILLS + 50 }, (_, i) => ({ bar: i, price: 100 + i, kind: i % 2 ? 'long-exit' : 'long-entry', qty: 1 }))
    const { markers } = strategyShapes(fills, [], 5_000, format)
    expect(markers).toHaveLength(MAX_DRAWN_FILLS)
    expect(markers[0]!.index).toBe(50)
    expect(markers.at(-1)!.index).toBe(MAX_DRAWN_FILLS + 49)
  })

  it('draws nothing for a strategy that did nothing', () => {
    expect(strategyShapes([], [], 3, format)).toEqual({ markers: [], lines: [], labels: [], boxes: [] })
  })
})
