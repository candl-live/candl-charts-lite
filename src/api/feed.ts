import type { Candle } from '../core/types'
import { isPeriod } from './period'
import type { DataLoader, DataLoadMore, BarData, Period, SymbolInfo } from './types'

/** What the feed fills: the chart's bars. */
export interface BarSink {
  /** Replace every bar (a new symbol, period or loader). */
  setBars(bars: Candle[]): void
  /** Put older bars in front; how many were new. */
  prependBars(bars: Candle[]): number
  /** A live bar: the current one changed, or a new one started. */
  updateBar(bar: Candle): void
  /** The oldest and newest bar times held, or null with none. */
  oldestTime(): number | null
  newestTime(): number | null
}

/** A loader's bar as the chart holds it, or null when it isn't a bar. */
export function toCandle(data: BarData): Candle | null {
  if (typeof data !== 'object' || data === null) return null
  const { timestamp, open, high, low, close } = data
  if (![timestamp, open, high, low, close].every(Number.isFinite)) return null
  const volume = Number.isFinite(data.volume) ? (data.volume as number) : 0
  return { time: timestamp, open, high, low, close, volume }
}

/** Bars in time order, one per time, without anything that isn't a bar. */
export function toCandles(data: readonly BarData[] | null | undefined): Candle[] {
  if (!Array.isArray(data)) return []
  const byTime = new Map<number, Candle>()
  for (const item of data) {
    const candle = toCandle(item)
    if (candle) byTime.set(candle.time, candle)
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time)
}

function moreBackward(more: DataLoadMore | undefined): boolean {
  if (more === undefined) return false
  return typeof more === 'boolean' ? more : more.backward === true
}

function moreForward(more: DataLoadMore | undefined): boolean {
  return typeof more === 'object' && more !== null && more.forward === true
}

/**
 * Runs a chart's data loader: one load once the symbol, period and loader are
 * all set (however many setters ran in a row), older bars when asked, and the
 * live subscription. A change of symbol, period or loader starts over, and
 * anything the old loader sends after that is ignored.
 */
export class Feed {
  private symbol: SymbolInfo | null = null
  private period: Period | null = null
  private loader: DataLoader | null = null
  private generation = 0
  private scheduled = false
  private loading = false
  private hasOlder = false
  private hasNewer = false
  private subscribed: { loader: DataLoader; symbol: SymbolInfo; period: Period } | null = null
  private disposed = false

  constructor(
    private readonly sink: BarSink,
    private readonly schedule: (run: () => void) => void = (run) => queueMicrotask(run),
  ) {}

  getSymbol(): SymbolInfo | null {
    return this.symbol
  }

  getPeriod(): Period | null {
    return this.period
  }

  setSymbol(symbol: SymbolInfo): void {
    if (typeof symbol !== 'object' || symbol === null || typeof symbol.ticker !== 'string' || symbol.ticker === '') {
      throw new TypeError('setSymbol needs an object with a ticker, e.g. { ticker: "BTCUSDT" }')
    }
    this.symbol = { ...symbol }
    this.restart()
  }

  setPeriod(period: Period): void {
    if (!isPeriod(period)) {
      throw new TypeError('setPeriod needs { span, type }, e.g. { span: 1, type: "day" }; type is second, minute, hour, day, week, month or year')
    }
    this.period = { span: period.span, type: period.type }
    this.restart()
  }

  setDataLoader(loader: DataLoader): void {
    if (typeof loader !== 'object' || loader === null || typeof loader.getBars !== 'function') {
      throw new TypeError('setDataLoader needs an object with a getBars function')
    }
    this.loader = loader
    this.restart()
  }

  /** Ask for bars older than the oldest held, if the loader said there are more. */
  loadOlder(): void {
    if (this.loading || !this.hasOlder) return
    const oldest = this.sink.oldestTime()
    if (oldest === null) return
    this.request('backward', oldest)
  }

  /** Ask for bars newer than the newest held, if the loader said there are more. */
  loadNewer(): void {
    if (this.loading || !this.hasNewer) return
    const newest = this.sink.newestTime()
    if (newest === null) return
    this.request('forward', newest)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.generation += 1
    this.unsubscribe()
  }

  private restart(): void {
    if (this.disposed) return
    this.generation += 1
    this.unsubscribe()
    this.loading = false
    this.hasOlder = false
    this.hasNewer = false
    if (this.scheduled) return
    this.scheduled = true
    this.schedule(() => {
      this.scheduled = false
      if (this.disposed || !this.symbol || !this.period || !this.loader) return
      this.sink.setBars([])
      this.request('init', null)
    })
  }

  private request(type: 'init' | 'backward' | 'forward', timestamp: number | null): void {
    const { symbol, period, loader } = this
    if (!symbol || !period || !loader) return
    const generation = this.generation
    this.loading = true
    let answered = false
    const callback = (data: BarData[], more?: DataLoadMore): void => {
      // A loader that answers twice, or after the chart moved on, is ignored.
      if (answered || generation !== this.generation || this.disposed) return
      answered = true
      this.loading = false
      const bars = toCandles(data)
      if (type === 'init') {
        this.sink.setBars(bars)
        this.hasOlder = moreBackward(more)
        this.hasNewer = moreForward(more)
        this.subscribe(loader, symbol, period, generation)
      } else if (type === 'backward') {
        const added = this.sink.prependBars(bars)
        this.hasOlder = added > 0 && moreBackward(more)
      } else {
        for (const bar of bars) this.sink.updateBar(bar)
        this.hasNewer = bars.length > 0 && moreForward(more)
      }
    }
    try {
      const pending = loader.getBars({ type, timestamp, symbol: { ...symbol }, period: { ...period }, callback })
      if (pending && typeof (pending as Promise<void>).catch === 'function') {
        ;(pending as Promise<void>).catch((error: unknown) => this.failed(generation, error))
      }
    } catch (error) {
      this.failed(generation, error)
    }
  }

  private failed(generation: number, error: unknown): void {
    if (generation !== this.generation) return
    this.loading = false
    console.warn('[candl-charts] getBars failed', error)
  }

  private subscribe(loader: DataLoader, symbol: SymbolInfo, period: Period, generation: number): void {
    if (!loader.subscribeBar) return
    this.subscribed = { loader, symbol, period }
    try {
      loader.subscribeBar({
        symbol: { ...symbol },
        period: { ...period },
        callback: (data) => {
          if (generation !== this.generation || this.disposed) return
          const bar = toCandle(data)
          if (bar) this.sink.updateBar(bar)
        },
      })
    } catch (error) {
      console.warn('[candl-charts] subscribeBar failed', error)
    }
  }

  private unsubscribe(): void {
    const subscribed = this.subscribed
    this.subscribed = null
    if (!subscribed?.loader.unsubscribeBar) return
    try {
      subscribed.loader.unsubscribeBar({ symbol: { ...subscribed.symbol }, period: { ...subscribed.period } })
    } catch (error) {
      console.warn('[candl-charts] unsubscribeBar failed', error)
    }
  }
}
