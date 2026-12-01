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
  /** A page of newer bars, taken in one go. Without it they go through `updateBar`, one at a time. */
  appendBars?(bars: Candle[]): void
  /** A load failed or timed out: the first one, a page of older bars or a page of newer ones. */
  loadFailed?(phase: LoadPhase, error: unknown): void
  /** The loader was asked for bars. */
  loadStarted?(phase: LoadPhase): void
  /** The loader answered and its bars are in; `count` is how many it sent. */
  loaded?(phase: LoadPhase, count: number): void
  /** The oldest and newest bar times held, or null with none. */
  oldestTime(): number | null
  newestTime(): number | null
}

export type LoadPhase = 'init' | 'backward' | 'forward'

/** The largest price or volume a bar may carry. Past it a number is written with an exponent and no scale reads. */
export const MAX_BAR_VALUE = 1e21
/** The latest and earliest times a date can hold, in milliseconds. */
export const MAX_BAR_TIME = 8.64e15

/** How long after a failed load before the next try: a second, doubling with each failure in a row up to half a minute. */
const RETRY_FIRST_MS = 1_000
const RETRY_MAX_MS = 30_000
/** How long the loader has to answer before the load counts as failed. */
export const DEFAULT_LOAD_TIMEOUT_MS = 20_000

/** The loader didn't answer in time. Its answer, if it comes later, is ignored, and the load is asked for again. */
export class LoadTimeoutError extends Error {
  constructor(readonly phase: LoadPhase, readonly timeoutMs: number) {
    super(`getBars did not answer the ${phase} load within ${timeoutMs} ms`)
    this.name = 'LoadTimeoutError'
  }
}

function withinValue(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_BAR_VALUE
}

/** A loader's bar as the chart holds it, or null when it isn't a bar. */
export function toCandle(data: BarData): Candle | null {
  if (typeof data !== 'object' || data === null) return null
  const { timestamp, open, high, low, close } = data
  if (!Number.isFinite(timestamp) || Math.abs(timestamp) > MAX_BAR_TIME) return null
  if (![open, high, low, close].every(withinValue)) return null
  const volume = withinValue(data.volume as number) ? (data.volume as number) : 0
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
  /** A page's bars are going into the chart: its view moves under them, and what it asks for then waits for the page. */
  private applying = false
  private askedOlder = false
  private askedNewer = false
  /** Pages that failed in a row, and when the next may be asked for. */
  private failures = 0
  private retryAt = 0
  /** The first load failed: retry() asks for it again. */
  private initFailed = false
  private timeoutMs: number | null = DEFAULT_LOAD_TIMEOUT_MS

  constructor(
    private readonly sink: BarSink,
    private readonly schedule: (run: () => void) => void = (run) => queueMicrotask(run),
    private readonly now: () => number = () => Date.now(),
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

  hasLoader(): boolean {
    return this.loader !== null
  }

  setDataLoader(loader: DataLoader): void {
    if (typeof loader !== 'object' || loader === null || typeof loader.getBars !== 'function') {
      throw new TypeError('setDataLoader needs an object with a getBars function')
    }
    this.loader = loader
    this.restart()
  }

  /** How long the loader has to answer, in milliseconds; null or 0 waits as long as it takes. Applies from the next request. */
  setLoadTimeout(ms: number | null): void {
    this.timeoutMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null
  }

  /** Start over: drop the bars and ask the loader for them again. */
  reload(): void {
    this.restart()
  }

  /** If the first load failed and its wait is over, ask for it again. True when it asked. */
  retry(): boolean {
    if (this.disposed || !this.initFailed || this.loading || this.scheduled || this.now() < this.retryAt) return false
    this.initFailed = false
    this.request('init', null)
    return true
  }

  /** Ask for bars older than the oldest held, if the loader said there are more. */
  loadOlder(): void {
    if (this.applying) this.askedOlder = true
    if (this.loading || !this.hasOlder || this.now() < this.retryAt) return
    const oldest = this.sink.oldestTime()
    if (oldest === null) return
    this.request('backward', oldest)
  }

  /** Ask for bars newer than the newest held, if the loader said there are more. */
  loadNewer(): void {
    if (this.applying) this.askedNewer = true
    if (this.loading || !this.hasNewer || this.now() < this.retryAt) return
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
    this.failures = 0
    this.retryAt = 0
    this.initFailed = false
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
    let timer: ReturnType<typeof setTimeout> | undefined
    const stopClock = (): void => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
    }
    const callback = (data: BarData[], more?: DataLoadMore): void => {
      // A loader that answers twice, after the chart moved on, or after its time ran out, is ignored.
      if (answered || generation !== this.generation || this.disposed) return
      answered = true
      stopClock()
      this.failures = 0
      this.retryAt = 0
      const bars = toCandles(data)
      // The page counts as loading until all of it is in, and what's left to load is known: the chart's view moves
      // as the bars go in, and asking again from a page half applied would fetch the same bars twice.
      this.applying = true
      this.askedOlder = false
      this.askedNewer = false
      try {
        if (type === 'init') {
          this.sink.setBars(bars)
          this.hasOlder = moreBackward(more)
          this.hasNewer = moreForward(more)
        } else if (type === 'backward') {
          const added = this.sink.prependBars(bars)
          this.hasOlder = added > 0 && moreBackward(more)
        } else {
          if (this.sink.appendBars) this.sink.appendBars(bars)
          else for (const bar of bars) this.sink.updateBar(bar)
          this.hasNewer = bars.length > 0 && moreForward(more)
        }
      } finally {
        this.applying = false
        this.loading = false
      }
      this.tell(() => this.sink.loaded?.(type, Array.isArray(data) ? data.length : 0))
      if (type === 'init') {
        this.subscribe(loader, symbol, period, generation)
        return
      }
      // The view reached an end while the page went in: carry on from the whole page.
      if (this.askedOlder) this.loadOlder()
      if (this.askedNewer) this.loadNewer()
    }
    const failed = (error: unknown): void => {
      if (generation !== this.generation || this.disposed) return
      // A loader that answered (or ran out of time) and then failed: nothing else changes.
      if (answered) {
        if (!(error instanceof LoadTimeoutError)) console.warn('[candl-charts] getBars failed', error)
        return
      }
      answered = true
      stopClock()
      this.loading = false
      this.failures += 1
      this.retryAt = this.now() + Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** (this.failures - 1))
      if (type === 'init') this.initFailed = true
      console.warn('[candl-charts] getBars failed', error)
      this.tell(() => this.sink.loadFailed?.(type, error))
    }
    this.tell(() => this.sink.loadStarted?.(type))
    const limit = this.timeoutMs
    if (limit !== null) timer = setTimeout(() => failed(new LoadTimeoutError(type, limit)), limit)
    try {
      const pending = loader.getBars({ type, timestamp, symbol: { ...symbol }, period: { ...period }, callback })
      if (pending && typeof (pending as Promise<void>).catch === 'function') {
        ;(pending as Promise<void>).catch(failed)
      }
    } catch (error) {
      failed(error)
    }
  }

  /** Call the host, without letting what it throws stop the feed. */
  private tell(call: () => void): void {
    try {
      call()
    } catch (hostError) {
      console.warn('[candl-charts] a load handler threw', hostError)
    }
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
