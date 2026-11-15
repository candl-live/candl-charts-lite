import { describe, expect, it, vi } from 'vitest'
import type { Candle } from '../core/types'
import { Feed, toCandles, type BarSink } from './feed'
import type { DataLoader, DataLoaderGetBarsParams, BarData } from './types'

function sink(): BarSink & { bars: Candle[] } {
  const state = {
    bars: [] as Candle[],
    setBars(bars: Candle[]) { state.bars = bars.slice() },
    prependBars(bars: Candle[]) {
      const first = state.bars[0]?.time ?? Infinity
      const fresh = bars.filter((bar) => bar.time < first)
      state.bars = [...fresh, ...state.bars]
      return fresh.length
    },
    updateBar(bar: Candle) {
      const last = state.bars[state.bars.length - 1]
      if (last && last.time === bar.time) state.bars[state.bars.length - 1] = bar
      else state.bars.push(bar)
    },
    oldestTime: () => state.bars[0]?.time ?? null,
    newestTime: () => state.bars[state.bars.length - 1]?.time ?? null,
  }
  return state
}

const DAY = 86_400_000
const bar = (day: number, close = 100): BarData => ({ timestamp: day * DAY, open: close, high: close + 1, low: close - 1, close, volume: 10 })
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the bars a loader sends', () => {
  it('are put in time order, one per time, and anything that is not a bar is dropped', () => {
    const candles = toCandles([bar(3), bar(1), bar(2), bar(1, 105), { timestamp: 4 * DAY, open: NaN, high: 1, low: 1, close: 1 }, null as unknown as BarData])
    expect(candles.map((c) => c.time)).toEqual([DAY, 2 * DAY, 3 * DAY])
    expect(candles[0].close).toBe(105)
  })

  it('without volume, have a volume of 0', () => {
    expect(toCandles([{ timestamp: 0, open: 1, high: 2, low: 0, close: 1 }])[0].volume).toBe(0)
  })
})

describe('loading', () => {
  it('asks once, for the first load, after the symbol, period and loader are all set', async () => {
    const getBars = vi.fn(({ callback }: DataLoaderGetBarsParams) => callback([bar(1), bar(2)]))
    const bars = sink()
    const feed = new Feed(bars)
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars })
    await flush()
    expect(getBars).toHaveBeenCalledTimes(1)
    expect(getBars.mock.calls[0][0]).toMatchObject({ type: 'init', timestamp: null, symbol: { ticker: 'TEST' }, period: { span: 1, type: 'day' } })
    expect(bars.bars).toHaveLength(2)
  })

  it('waits while any of the three is missing', async () => {
    const getBars = vi.fn()
    const feed = new Feed(sink())
    feed.setSymbol({ ticker: 'TEST' })
    feed.setDataLoader({ getBars })
    await flush()
    expect(getBars).not.toHaveBeenCalled()
  })

  it('refuses a symbol without a ticker and a period it cannot read, saying what it needs', () => {
    const feed = new Feed(sink())
    expect(() => feed.setSymbol({} as never)).toThrow(/ticker/)
    expect(() => feed.setPeriod({ span: 0, type: 'day' })).toThrow(/span, type/)
    expect(() => feed.setPeriod({ span: 1, type: 'fortnight' as never })).toThrow(/minute/)
    expect(() => feed.setDataLoader({} as never)).toThrow(/getBars/)
  })

  it('asks for older bars, before the oldest, while the loader says there are more', async () => {
    const calls: DataLoaderGetBarsParams[] = []
    const loader: DataLoader = {
      getBars: (params) => {
        calls.push(params)
        if (params.type === 'init') params.callback([bar(10), bar(11)], true)
        else params.callback([bar(8), bar(9)], false)
      },
    }
    const bars = sink()
    const feed = new Feed(bars)
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
    await flush()
    feed.loadOlder()
    expect(calls[1]).toMatchObject({ type: 'backward', timestamp: 10 * DAY })
    expect(bars.bars.map((b) => b.time / DAY)).toEqual([8, 9, 10, 11])
    feed.loadOlder()
    expect(calls).toHaveLength(2)
  })

  it('does not ask for older bars when the first load said there are none', async () => {
    const getBars = vi.fn(({ callback }: DataLoaderGetBarsParams) => callback([bar(1)]))
    const feed = new Feed(sink())
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars })
    await flush()
    feed.loadOlder()
    expect(getBars).toHaveBeenCalledTimes(1)
  })

  it('ignores an answer for a symbol the chart has moved away from', async () => {
    let late: ((data: BarData[]) => void) | null = null
    const loader: DataLoader = {
      getBars: ({ symbol, callback }) => {
        if (symbol.ticker === 'OLD') late = callback
        else callback([bar(5)])
      },
    }
    const bars = sink()
    const feed = new Feed(bars)
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
    feed.setSymbol({ ticker: 'OLD' })
    await flush()
    feed.setSymbol({ ticker: 'NEW' })
    await flush()
    late!([bar(1), bar(2), bar(3)])
    expect(bars.bars.map((b) => b.time / DAY)).toEqual([5])
  })

  it('keeps going when getBars throws or rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const feed = new Feed(sink())
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars: () => { throw new Error('offline') } })
    await flush()
    feed.setDataLoader({ getBars: () => Promise.reject(new Error('offline')) })
    await flush()
    await flush()
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})

describe('live bars', () => {
  it('subscribes after the first load, and unsubscribes the old symbol before the new one loads', async () => {
    const events: string[] = []
    let push: ((data: BarData) => void) | null = null
    const loader: DataLoader = {
      getBars: ({ symbol, callback }) => { events.push(`get ${symbol.ticker}`); callback([bar(1)]) },
      subscribeBar: ({ symbol, callback }) => { events.push(`sub ${symbol.ticker}`); push = callback },
      unsubscribeBar: ({ symbol }) => events.push(`unsub ${symbol.ticker}`),
    }
    const bars = sink()
    const feed = new Feed(bars)
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
    feed.setSymbol({ ticker: 'A' })
    await flush()
    push!(bar(1, 120))
    push!(bar(2, 121))
    expect(bars.bars.map((b) => b.close)).toEqual([120, 121])
    feed.setSymbol({ ticker: 'B' })
    await flush()
    expect(events).toEqual(['get A', 'sub A', 'unsub A', 'get B', 'sub B'])
  })

  it('ignores a live bar that is not a bar: missing or non-numeric prices, nothing at all', async () => {
    let push: ((data: BarData) => void) | null = null
    const bars = sink()
    const feed = new Feed(bars)
    feed.setSymbol({ ticker: 'A' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars: ({ callback }) => callback([bar(1)]), subscribeBar: ({ callback }) => { push = callback } })
    await flush()
    const bad = [
      { timestamp: 2 * DAY, open: NaN, high: 1, low: 1, close: 1 },
      { timestamp: 2 * DAY, open: 1, high: 1, low: 1 },
      { timestamp: NaN, open: 1, high: 1, low: 1, close: 1 },
      { timestamp: 2 * DAY, open: '1', high: 1, low: 1, close: 1 },
      { timestamp: 2 * DAY, open: 1, high: Infinity, low: 1, close: 1 },
      null,
      undefined,
    ]
    for (const item of bad) expect(() => push!(item as unknown as BarData)).not.toThrow()
    expect(bars.bars).toHaveLength(1)
    push!(bar(2))
    expect(bars.bars).toHaveLength(2)
  })

  it('stops on dispose: unsubscribed, and later bars are ignored', async () => {
    let push: ((data: BarData) => void) | null = null
    const unsubscribeBar = vi.fn()
    const bars = sink()
    const feed = new Feed(bars)
    feed.setSymbol({ ticker: 'A' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars: ({ callback }) => callback([bar(1)]), subscribeBar: ({ callback }) => { push = callback }, unsubscribeBar })
    await flush()
    feed.dispose()
    push!(bar(2))
    expect(unsubscribeBar).toHaveBeenCalledTimes(1)
    expect(bars.bars).toHaveLength(1)
  })
})
