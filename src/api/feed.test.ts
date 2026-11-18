import { describe, expect, it, vi } from 'vitest'
import type { Candle } from '../core/types'
import { Feed, LoadTimeoutError, MAX_BAR_TIME, MAX_BAR_VALUE, toCandle, toCandles, type BarSink } from './feed'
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

describe('a page of newer bars', () => {
  /** A loader with three pages of newer bars after the first load, and the requests it got. */
  function paged(): { loader: DataLoader; requests: string[] } {
    const requests: string[] = []
    const loader: DataLoader = {
      getBars: ({ type, timestamp, callback }) => {
        requests.push(`${type}@${timestamp === null ? 'null' : timestamp / DAY}`)
        if (type === 'init') callback([bar(1), bar(2)], { forward: true })
        else if (type === 'forward' && timestamp === 2 * DAY) callback([bar(3), bar(4), bar(5)], { forward: true })
        else if (type === 'forward' && timestamp === 5 * DAY) callback([bar(6)], { forward: false })
        else callback([])
      },
    }
    return { loader, requests }
  }

  function start(feed: Feed, loader: DataLoader): void {
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
  }

  it('goes in at once when the chart takes pages', async () => {
    const bars = sink()
    const pages: number[] = []
    const updateBar = vi.spyOn(bars, 'updateBar')
    const taking: BarSink = { ...bars, appendBars: (page) => { pages.push(page.length); for (const one of page) bars.updateBar(one) } }
    const { loader } = paged()
    const feed = new Feed(taking)
    start(feed, loader)
    await flush()
    updateBar.mockClear()
    feed.loadNewer()
    expect(pages).toEqual([3])
    expect(bars.bars.map((b) => b.time / DAY)).toEqual([1, 2, 3, 4, 5])
  })

  it('is asked for once: a view that reaches the end while the page goes in waits for all of it', async () => {
    const bars = sink()
    const { loader, requests } = paged()
    // The chart's view moves with every bar that goes in, and asks for more each time.
    const feed: Feed = new Feed({ ...bars, updateBar: (one) => { bars.updateBar(one); feed.loadNewer() } })
    start(feed, loader)
    await flush()
    feed.loadNewer()
    // The second page is asked for from the end of the first (day 5), never from the middle of it, and the third
    // isn't asked for at all: the loader said there is no more.
    expect(requests).toEqual(['init@null', 'forward@2', 'forward@5'])
    expect(bars.bars.map((b) => b.time / DAY)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('does not chase when nothing asked for more while it went in', async () => {
    const bars = sink()
    const { loader, requests } = paged()
    const feed = new Feed(bars)
    start(feed, loader)
    await flush()
    feed.loadNewer()
    expect(requests).toEqual(['init@null', 'forward@2'])
  })
})

describe('a page of older bars', () => {
  it('is asked for from the whole page, and not again once the loader says there is no more', async () => {
    const requests: string[] = []
    const bars = sink()
    const loader: DataLoader = {
      getBars: ({ type, timestamp, callback }) => {
        requests.push(`${type}@${timestamp === null ? 'null' : timestamp / DAY}`)
        if (type === 'init') callback([bar(9), bar(10)], true)
        else if (timestamp === 9 * DAY) callback([bar(7), bar(8)], false)
        else callback([])
      },
    }
    const feed: Feed = new Feed({ ...bars, prependBars: (page) => { const added = bars.prependBars(page); feed.loadOlder(); return added } })
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
    await flush()
    feed.loadOlder()
    expect(requests).toEqual(['init@null', 'backward@9'])
  })
})

describe('a load that fails', () => {
  it('tells the chart which load it was, and waits before asking for that page again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const bars = sink()
    const failures: string[] = []
    let clock = 0
    let calls = 0
    const loader: DataLoader = {
      getBars: ({ type, callback }) => {
        if (type === 'init') return callback([bar(5), bar(6)], true)
        calls += 1
        if (calls <= 2) throw new Error('offline')
        callback([bar(3), bar(4)], true)
      },
    }
    const feed = new Feed({ ...bars, loadFailed: (phase, error) => failures.push(`${phase}: ${(error as Error).message}`) }, undefined, () => clock)
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
    await flush()
    feed.loadOlder()
    expect(failures).toEqual(['backward: offline'])
    // Straight away, and half a second on: not asked. After a second: asked, fails again, and now waits two.
    feed.loadOlder()
    clock = 500
    feed.loadOlder()
    expect(calls).toBe(1)
    clock = 1_000
    feed.loadOlder()
    expect(calls).toBe(2)
    clock = 2_500
    feed.loadOlder()
    expect(calls).toBe(2)
    clock = 3_000
    feed.loadOlder()
    expect(calls).toBe(3)
    expect(bars.bars.map((b) => b.time / DAY)).toEqual([3, 4, 5, 6])
    // It worked: the next page isn't held back.
    feed.loadOlder()
    expect(calls).toBe(4)
    warn.mockRestore()
  })

  it('on the first load reports it too', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const phases: string[] = []
    const feed = new Feed({ ...sink(), loadFailed: (phase) => phases.push(phase) })
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader({ getBars: () => Promise.reject(new Error('offline')) })
    await flush()
    await flush()
    expect(phases).toEqual(['init'])
    warn.mockRestore()
  })
})

describe('numbers no chart can show', () => {
  it('are not bars: a price or volume past the largest written without an exponent, a time no date holds', () => {
    const ok = { timestamp: DAY, open: 1e17, high: 1e17 + 32, low: 1e17, close: 1e17 + 16, volume: 1 }
    expect(toCandle(ok)).not.toBeNull()
    expect(toCandle({ ...ok, high: 1e22 })).toBeNull()
    expect(toCandle({ ...ok, low: -1e22 })).toBeNull()
    expect(toCandle({ ...ok, timestamp: 1e300 })).toBeNull()
    expect(toCandle({ ...ok, timestamp: -9e15 })).toBeNull()
    expect(toCandle({ ...ok, volume: 1e300 })?.volume).toBe(0)
    expect(toCandle({ ...ok, open: MAX_BAR_VALUE })).not.toBeNull()
    expect(toCandle({ ...ok, timestamp: MAX_BAR_TIME })).not.toBeNull()
  })
})

describe('a loader that is slow, fails or never answers', () => {
  const ready = (feed: Feed, loader: DataLoader): void => {
    feed.setSymbol({ ticker: 'TEST' })
    feed.setPeriod({ span: 1, type: 'day' })
    feed.setDataLoader(loader)
  }

  it('runs out of time, says so, and ignores the answer that comes after', async () => {
    vi.useFakeTimers()
    try {
      let answer: DataLoaderGetBarsParams['callback'] = () => undefined
      const bars = Object.assign(sink(), { loadFailed: vi.fn(), loadStarted: vi.fn(), loaded: vi.fn() })
      const feed = new Feed(bars)
      feed.setLoadTimeout(5_000)
      ready(feed, { getBars: ({ callback }) => { answer = callback } })
      await vi.advanceTimersByTimeAsync(0)
      expect(bars.loadStarted).toHaveBeenCalledWith('init')
      await vi.advanceTimersByTimeAsync(4_999)
      expect(bars.loadFailed).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(bars.loadFailed).toHaveBeenCalledTimes(1)
      const [phase, error] = bars.loadFailed.mock.calls[0]
      expect(phase).toBe('init')
      expect(error).toBeInstanceOf(LoadTimeoutError)
      expect((error as LoadTimeoutError).timeoutMs).toBe(5_000)
      answer([bar(1)])
      expect(bars.bars).toHaveLength(0)
      expect(bars.loaded).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('with no time limit, waits as long as it takes', async () => {
    vi.useFakeTimers()
    try {
      let answer: DataLoaderGetBarsParams['callback'] = () => undefined
      const bars = Object.assign(sink(), { loadFailed: vi.fn(), loaded: vi.fn() })
      const feed = new Feed(bars)
      feed.setLoadTimeout(null)
      ready(feed, { getBars: ({ callback }) => { answer = callback } })
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      answer([bar(1), bar(2)])
      expect(bars.loadFailed).not.toHaveBeenCalled()
      expect(bars.loaded).toHaveBeenCalledWith('init', 2)
      expect(bars.bars).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('asks for a failed first load again once its wait is over, and not before', async () => {
    let now = 0
    const bars = Object.assign(sink(), { loadFailed: vi.fn() })
    let calls = 0
    const getBars = vi.fn(({ callback }: DataLoaderGetBarsParams) => {
      calls += 1
      if (calls === 1) throw new Error('offline')
      callback([bar(1)])
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const feed = new Feed(bars, (run) => queueMicrotask(run), () => now)
    ready(feed, { getBars })
    await flush()
    expect(bars.loadFailed).toHaveBeenCalledWith('init', expect.any(Error))
    expect(feed.retry()).toBe(false)
    now = 1_000
    expect(feed.retry()).toBe(true)
    expect(getBars).toHaveBeenCalledTimes(2)
    expect(bars.bars).toHaveLength(1)
    expect(feed.retry()).toBe(false)
    warn.mockRestore()
  })

  it('reload drops the bars and asks again', async () => {
    const getBars = vi.fn(({ callback }: DataLoaderGetBarsParams) => callback([bar(1), bar(2)]))
    const bars = sink()
    const feed = new Feed(bars)
    ready(feed, { getBars })
    await flush()
    feed.reload()
    await flush()
    expect(getBars).toHaveBeenCalledTimes(2)
    expect(getBars.mock.calls[1][0].type).toBe('init')
    expect(bars.bars).toHaveLength(2)
  })

  it('a handler that throws does not stop the load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const bars = Object.assign(sink(), {
      loadStarted: () => { throw new Error('host') },
      loaded: () => { throw new Error('host') },
    })
    const feed = new Feed(bars)
    ready(feed, { getBars: ({ callback }) => callback([bar(1)]) })
    await flush()
    expect(bars.bars).toHaveLength(1)
    warn.mockRestore()
  })
})
