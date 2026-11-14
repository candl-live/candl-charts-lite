import { describe, expect, it } from 'vitest'
import { ORDER_FILLS_TITLE, orderFillsCondition } from './order-fills'
import { compileScript, candlesToColumns, runScript } from './engine'

// an alert on a strategy's order fills, as the original offers one: a condition true on each bar where an
// order filled, saying what filled and the position after it.

describe('a strategy’s order fills as an alert condition', () => {
  it('is true on the bars with a fill, and says what filled on the latest of them', () => {
    const condition = orderFillsCondition([{ bar: 3, kind: 'long-entry', qty: 1 }, { bar: 7, kind: 'long-exit', qty: 1 }], 10, 'Cross', 'BTCUSDT')
    expect(condition.title).toBe(ORDER_FILLS_TITLE)
    expect(condition.fills).toBe(true)
    expect(condition.when.flatMap((on, bar) => (on ? [bar] : []))).toEqual([3, 7])
    expect(condition.message).toBe('Cross: order sell @ 1 filled on BTCUSDT. New strategy position is 0')
  })

  it('says each fill of a bar, and the position after them: a long closed and a short opened at once', () => {
    const condition = orderFillsCondition([
      { bar: 2, kind: 'long-entry', qty: 2 }, { bar: 5, kind: 'long-exit', qty: 2 }, { bar: 5, kind: 'short-entry', qty: 3 },
    ], 6, 'Flip', 'ETHUSDT')
    expect(condition.message).toBe('Flip: order sell @ 2 filled on ETHUSDT, order sell @ 3 filled on ETHUSDT. New strategy position is -3')
    expect(orderFillsCondition([{ bar: 1, kind: 'short-entry', qty: 3 }, { bar: 4, kind: 'short-exit', qty: 1 }], 6, 'Flip', 'ETHUSDT').message)
      .toBe('Flip: order buy @ 1 filled on ETHUSDT. New strategy position is -2')
  })

  it('writes sizes without float noise, and says its title when nothing filled', () => {
    expect(orderFillsCondition([{ bar: 0, kind: 'long-entry', qty: 0.1 + 0.2 }], 2, 'Small', 'SOLUSDT').message).toBe('Small: order buy @ 0.3 filled on SOLUSDT. New strategy position is 0.3')
    const none = orderFillsCondition([], 4, 'Idle', 'BTCUSDT')
    expect(none.when).toEqual([false, false, false, false])
    expect(none.message).toBe('Idle: Order fills')
  })

  it('reads a strategy’s own run: its entry fills at the next bar’s open, with its size', () => {
    const candles = Array.from({ length: 20 }, (_, i) => ({ time: i * 60_000, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 10 }))
    const raw = runScript(compileScript("strategy.position({ defaultQty: 2 })\nstrategy.entry('long', { direction: 'long', when: close.map((_, i) => i === 10) })"), {}, candlesToColumns(candles))
    const condition = orderFillsCondition(raw.strategy!.fills, candles.length, 'Mine', 'BTCUSDT')
    expect(condition.when.flatMap((on, bar) => (on ? [bar] : []))).toEqual([11])
    expect(condition.message).toBe('Mine: order buy @ 2 filled on BTCUSDT. New strategy position is 2')
  })
})
