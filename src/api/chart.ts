import type { Candle } from '../core/types'
import { ChartSurface } from '../surface/chart-surface'
import { CandleLayer } from '../surface/layers/candle-layer'
import { Feed } from './feed'
import { periodMs } from './period'
import type { ChartOptions, ChartTheme, DataLoader, BarData, Period, SymbolInfo } from './types'

/** Older bars are asked for once the view comes this close (in bars) to the oldest one. */
const LOAD_OLDER_WITHIN = 50
const DEFAULT_PRICE_PRECISION = 2

function toBarData(candle: Candle): BarData {
  return { timestamp: candle.time, open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume }
}

/** A chart on a page: made by init(), removed by dispose(). */
export class Chart {
  private readonly surface: ChartSurface
  private readonly candles: CandleLayer
  private readonly feed: Feed
  private theme: ChartTheme
  private disposed = false

  /** @internal Use init(). */
  constructor(readonly container: HTMLElement, options: ChartOptions = {}) {
    this.theme = options.theme === 'dark' ? 'dark' : 'light'
    this.surface = new ChartSurface({ theme: this.theme, pricePrecision: DEFAULT_PRICE_PRECISION })
    this.candles = new CandleLayer({ pricePrecision: DEFAULT_PRICE_PRECISION })
    // The time left in the current bar only means something for a live market; off unless asked for.
    this.candles.setCountdownShown(false)
    this.candles.onNeedsPaint(() => this.surface.invalidate())
    this.candles.onTimesChange((times) => this.surface.setTimes(times))
    this.surface.registerLayer(this.candles, { z: 10 })
    this.surface.mount(container)

    const candles = this.candles
    this.feed = new Feed({
      setBars: (bars) => candles.setCandles(bars),
      prependBars: (bars) => candles.prependCandles(bars),
      updateBar: (bar) => void candles.updateLast(bar),
      oldestTime: () => candles.data[0]?.time ?? null,
      newestTime: () => candles.data[candles.data.length - 1]?.time ?? null,
    })
    this.surface.onViewChange((range) => {
      if (range.count === 0) return
      if (range.start <= LOAD_OLDER_WITHIN) this.feed.loadOlder()
      if (range.end >= candles.data.length - 1) this.feed.loadNewer()
    })
  }

  /** The market to show. Changing it loads its bars through the data loader. */
  setSymbol(symbol: SymbolInfo): void {
    this.assertAlive()
    this.feed.setSymbol(symbol)
    const precision = Number.isInteger(symbol.pricePrecision) && (symbol.pricePrecision as number) >= 0
      ? (symbol.pricePrecision as number)
      : DEFAULT_PRICE_PRECISION
    this.surface.setPrecision(precision)
    this.candles.setPrecision(precision)
  }

  getSymbol(): SymbolInfo | null {
    const symbol = this.feed.getSymbol()
    return symbol ? { ...symbol } : null
  }

  /** The bar length, e.g. { span: 1, type: 'day' }. Changing it reloads the bars. */
  setPeriod(period: Period): void {
    this.assertAlive()
    this.feed.setPeriod(period)
    const ms = periodMs(period) as number
    this.surface.setIntervalHint(ms)
    this.candles.setBarIntervalMs(ms)
  }

  getPeriod(): Period | null {
    const period = this.feed.getPeriod()
    return period ? { ...period } : null
  }

  /** Where the bars come from. Bars load once the symbol, period and loader are all set. */
  setDataLoader(loader: DataLoader): void {
    this.assertAlive()
    this.feed.setDataLoader(loader)
  }

  /** The bars the chart holds, oldest first. */
  getDataList(): BarData[] {
    return this.candles.data.map(toBarData)
  }

  setTheme(theme: ChartTheme): void {
    this.assertAlive()
    this.theme = theme === 'dark' ? 'dark' : 'light'
    this.surface.setTheme(this.theme)
  }

  getTheme(): ChartTheme {
    return this.theme
  }

  /** Redraw at the container's size (the chart already follows the container on its own). */
  resize(): void {
    if (!this.disposed) this.surface.resize()
  }

  /** @internal Use dispose(). */
  destroy(): void {
    if (this.disposed) return
    this.disposed = true
    this.feed.dispose()
    this.candles.destroy()
    this.surface.destroy()
  }

  isDisposed(): boolean {
    return this.disposed
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('This chart was disposed; call init() for a new one.')
  }
}
