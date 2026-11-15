import type { Candle } from '../core/types'
import { IndicatorLayer } from '../indicators/indicator-layer'
import { newInstance } from '../indicators/instances'
import type { IndicatorInstance } from '../indicators/runtime'
import { applySequence, stepInSequence } from '../panes/pane-layout'
import { PaneDividerLayer } from '../panes/pane-divider-layer'
import { ChartSurface } from '../surface/chart-surface'
import { CandleLayer } from '../surface/layers/candle-layer'
import { CrosshairLayer } from '../surface/layers/crosshair-layer'
import { ChartControls, type ControlsOptions } from './controls'
import { Feed } from './feed'
import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND, mergeParts, type CrosshairOptions, type CrosshairParts, type LegendOptions, type LegendParts } from './options'
import { defineCustomIndicator, resolveIndicator, type CustomIndicatorCalc, type CustomIndicatorOptions, type IndicatorPane } from './indicators'
import { periodMs } from './period'
import { applyStyles, initialSettings, REBINNED_TYPES, stylesOf, type ChartStyles, type ChartStylesInput, type ChartType } from './styles'
import { resolvedColors, type ChartSettings } from '../chart/themes'
import type { ChartType as EngineChartType } from '../chart/chart-types'
import type { ChartOptions, ChartTheme, DataLoader, BarData, Period, SymbolInfo } from './types'

/** Older bars are asked for once the view comes this close (in bars) to the oldest one. */
const LOAD_OLDER_WITHIN = 50
const DEFAULT_PRICE_PRECISION = 2

function toBarData(candle: Candle): BarData {
  return { timestamp: candle.time, open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume }
}

export interface CreateIndicatorOptions {
  /** Its inputs, e.g. { length: 50 }; any left out keep their defaults. */
  params?: Record<string, number>
  /** Draw over the price ('main') or in a pane of its own ('separate'); default: where the indicator belongs. */
  pane?: IndicatorPane
}

/** An indicator on a chart, as getIndicators lists it. */
export interface ChartIndicator {
  /** What removeIndicator takes. */
  id: string
  name: string
  params: Record<string, number>
  pane: IndicatorPane
  visible: boolean
}

/** A chart on a page: made by init(), removed by dispose(). */
export class Chart {
  private readonly surface: ChartSurface
  private readonly candles: CandleLayer
  private readonly indicators: IndicatorLayer
  private readonly crosshair: CrosshairLayer
  private readonly feed: Feed
  private readonly controls: ChartControls
  private instances: IndicatorInstance[] = []
  private readonly names = new Map<string, string>()
  private theme: ChartTheme
  private settings: ChartSettings = initialSettings()
  private chartType: ChartType = 'candles'
  private legend: LegendParts = { ...DEFAULT_LEGEND }
  private cross: CrosshairParts = { ...DEFAULT_CROSSHAIR }
  private disposed = false

  /** @internal Use init(). */
  constructor(readonly container: HTMLElement, options: ChartOptions = {}) {
    this.theme = options.theme === 'dark' ? 'dark' : 'light'
    const surface = new ChartSurface({ theme: this.theme, pricePrecision: DEFAULT_PRICE_PRECISION })
    const candles = new CandleLayer({ pricePrecision: DEFAULT_PRICE_PRECISION })
    const indicators = new IndicatorLayer()
    const crosshair = new CrosshairLayer({
      getCandles: () => candles.data,
      paneAt: (y) => indicators.paneAt(y),
      onHoverIndexChange: (index) => void indicators.setHoverIndex(index),
      indicatorRows: () => indicators.legendRows(),
      onRowsChange: (rows) => this.controls?.setRows(rows),
    })
    this.surface = surface
    this.candles = candles
    this.indicators = indicators
    this.crosshair = crosshair

    candles.onNeedsPaint(() => surface.invalidate())
    candles.onTimesChange((times) => surface.setTimes(times))

    // The indicator layer lays out the panes; the price chart goes where it says.
    indicators.onNeedsPaint(() => surface.invalidate())
    surface.setMainRegion((contentHeight) => {
      const layout = indicators.layout(contentHeight)
      return { top: layout.mainTop, height: layout.mainHeight }
    })
    surface.setPaneScaleProvider((y) => indicators.paneScaleAt(y))
    // Indicators that recolor the candles.
    candles.setBarColors((index) => indicators.barColor(index))
    // Under the candles: the tints some indicators put behind the bars.
    surface.registerLayer({ render: (ctx, frame) => indicators.renderBackground(ctx, frame) }, { z: 5 })
    surface.registerLayer(candles, { z: 10 })
    surface.registerLayer(indicators, { z: 20 })
    // The indicators' value tags keep clear of the last-price tag (drawn first).
    indicators.setPriceTagBand(() => candles.axisTagBand())
    surface.registerLayer(new PaneDividerLayer(indicators), { z: 38 })
    // On top of everything, and never in the way: the crosshair and the legend.
    crosshair.onNeedsPaint(() => surface.invalidate())
    surface.registerLayer(crosshair, { z: 40 })
    surface.mount(container)
    surface.setChartSettings(this.settings)
    indicators.setChartSettings(this.settings)

    // The hover buttons: the main chart's (zoom, scroll, reset) and each indicator pane's.
    this.controls = new ChartControls({
      chart: this,
      container,
      surface,
      indicators,
      movePane: (id, step) => this.movePane(id, step),
      removeIndicator: (id) => void this.removeIndicator(id),
      setIndicatorVisible: (id, visible) => void this.setIndicatorVisible(id, visible),
      candles: () => candles.data,
      intervalMs: () => {
        const period = this.feed.getPeriod()
        return (period ? periodMs(period) : null) ?? 60_000
      },
      title: () => {
        const symbol = this.feed.getSymbol()
        return (typeof symbol?.name === 'string' && symbol.name) || symbol?.ticker || ''
      },
      barColors: () => {
        const colors = resolvedColors(this.theme, this.settings)
        return { up: colors.up, down: colors.down }
      },
    }, { ...options.controls, ...(options.barDetails !== undefined ? { barDetails: options.barDetails } : {}) }, this.theme)
    const placeControls = (): void => this.controls.layout()
    indicators.onLegendLayoutChange(placeControls)
    indicators.onPaneCountChange(() => {
      surface.invalidateLayout()
      placeControls()
    })
    requestAnimationFrame(placeControls)

    const refresh = (): void => indicators.setCandles(candles.data)
    this.feed = new Feed({
      setBars: (bars) => {
        candles.setCandles(bars)
        refresh()
      },
      prependBars: (bars) => {
        const added = candles.prependCandles(bars)
        if (added > 0) refresh()
        return added
      },
      updateBar: (bar) => {
        candles.updateLast(bar)
        refresh()
      },
      oldestTime: () => candles.data[0]?.time ?? null,
      newestTime: () => candles.data[candles.data.length - 1]?.time ?? null,
    })
    if (options.styles) this.setStyles(options.styles)
    if (options.legend !== undefined) this.setLegend(options.legend)
    if (options.crosshair !== undefined) this.setCrosshair(options.crosshair)
    surface.onViewChange((range) => {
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
    this.indicators.setPrecision(precision)
    this.crosshair.setPrecision(precision)
    this.updateWatermark()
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
    this.indicators.setCurrentIntervalMs(ms)
    this.updateWatermark()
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

  /**
   * Add a built-in indicator by name ('VOL', 'MA', 'RSI'…) or a custom one by
   * the name it was created with. Returns its id, or null when no indicator has
   * that name.
   */
  createIndicator(name: string, options: CreateIndicatorOptions = {}): string | null {
    this.assertAlive()
    const definition = resolveIndicator(name)
    if (!definition) {
      console.warn(`[candl-charts] no indicator is called "${name}"`)
      return null
    }
    const instance = newInstance(definition, this.instances)
    if (options.params) {
      for (const [key, value] of Object.entries(options.params)) {
        if (!definition.params.some((param) => param.key === key)) {
          const known = definition.params.map((param) => param.key).join(', ') || 'none'
          console.warn(`[candl-charts] ${name} has no input "${key}"; its inputs are: ${known}`)
        } else if (Number.isFinite(value)) instance.params[key] = value
      }
    }
    const belongs: IndicatorPane = definition.placement === 'overlay' ? 'main' : 'separate'
    if (options.pane && options.pane !== belongs) instance.placement = options.pane === 'main' ? 'overlay' : 'pane'
    this.instances = [...this.instances, instance]
    this.names.set(instance.uid, typeof name === 'string' ? name.trim() : String(name))
    this.indicators.setInstances(this.instances)
    return instance.uid
  }

  /**
   * Define an indicator from a function and add it to this chart. The function
   * gets the bars (oldest first) and the inputs, and returns one value per bar,
   * or { lineName: values } for several lines. Other charts can then add it with
   * createIndicator(name). Returns its id on this chart.
   */
  createCustomIndicator(name: string, calc: CustomIndicatorCalc, options: CustomIndicatorOptions = {}): string | null {
    this.assertAlive()
    defineCustomIndicator(name, calc, options)
    return this.createIndicator(name)
  }

  /** Show or hide an indicator (by the id createIndicator returned); a hidden one keeps its row in the legend, dimmed. */
  setIndicatorVisible(id: string, visible: boolean): boolean {
    this.assertAlive()
    if (!this.instances.some((instance) => instance.uid === id)) return false
    this.instances = this.instances.map((instance) => {
      if (instance.uid !== id) return instance
      const next = { ...instance }
      if (visible) delete next.hidden
      else next.hidden = true
      return next
    })
    this.indicators.setInstances(this.instances)
    return true
  }

  /** Take an indicator off the chart, by the id createIndicator returned. */
  removeIndicator(id: string): boolean {
    this.assertAlive()
    const next = this.instances.filter((instance) => instance.uid !== id)
    if (next.length === this.instances.length) return false
    this.instances = next
    this.names.delete(id)
    this.indicators.setInstances(this.instances)
    return true
  }

  /** The indicators on the chart, in the order they were added. */
  getIndicators(): ChartIndicator[] {
    return this.instances.map((instance) => {
      const definition = resolveIndicator(this.names.get(instance.uid) ?? '')
      const placement = instance.placement ?? definition?.placement ?? 'overlay'
      return { id: instance.uid, name: this.names.get(instance.uid) ?? instance.id, params: { ...instance.params }, pane: placement === 'overlay' ? 'main' : 'separate', visible: instance.hidden !== true }
    })
  }

  setTheme(theme: ChartTheme): void {
    this.assertAlive()
    this.theme = theme === 'dark' ? 'dark' : 'light'
    this.surface.setTheme(this.theme)
    this.controls.setTheme(this.theme)
  }

  /**
   * Change how the chart looks: any part of the styles, e.g.
   * { candle: { type: 'area', bar: { upColor: '#26a69a' } }, grid: { show: false } }.
   * What you leave out stays as it is. A value that can't be used keeps the
   * current one, and a style the chart doesn't have is named in a console warning.
   */
  setStyles(styles: ChartStylesInput): void {
    this.assertAlive()
    if (typeof styles !== 'object' || styles === null) throw new TypeError('setStyles needs a styles object, e.g. { grid: { show: false } }')
    // The legend's parts and the crosshair's show live with setLegend and setCrosshair.
    const tooltip = styles.candle?.tooltip
    if (tooltip) {
      const parts: Partial<LegendParts> = {}
      if (tooltip.showRule === 'always' || tooltip.showRule === 'none') parts.show = tooltip.showRule === 'always'
      if (typeof tooltip.title?.show === 'boolean') parts.symbol = parts.period = parts.exchange = tooltip.title.show
      if (typeof tooltip.values?.show === 'boolean') parts.open = parts.high = parts.low = parts.close = tooltip.values.show
      if (typeof tooltip.change?.show === 'boolean') parts.change = tooltip.change.show
      if (typeof tooltip.volume?.show === 'boolean') parts.volume = tooltip.volume.show
      this.setLegend(parts)
    }
    if (typeof styles.crosshair?.show === 'boolean') this.setCrosshair({ show: styles.crosshair.show })
    const { settings, type, unsupported } = applyStyles(this.settings, this.chartType, styles)
    if (unsupported.length > 0) console.warn(`[candl-charts] setStyles: the chart has no style for ${unsupported.join(', ')}`)
    this.settings = settings
    this.surface.setChartSettings(settings)
    this.indicators.setChartSettings(settings)
    if (type !== this.chartType) {
      this.chartType = type
      this.surface.resetDataView()
      this.candles.setChartType(type as EngineChartType)
      this.indicators.setEnabled(!REBINNED_TYPES.has(type))
      const period = this.feed.getPeriod()
      const ms = period ? periodMs(period) : null
      if (ms) this.surface.setIntervalHint(ms)
    }
    this.controls.layout()
  }

  /** Every style the chart has, as it is now. */
  getStyles(): ChartStyles {
    const styles = stylesOf(this.settings, this.chartType)
    const legend = this.legend
    styles.candle.tooltip = {
      showRule: legend.show ? 'always' : 'none',
      title: { show: legend.symbol || legend.period || legend.exchange },
      values: { show: legend.open || legend.high || legend.low || legend.close },
      change: { show: legend.change },
      volume: { show: legend.volume },
    }
    styles.crosshair.show = this.cross.show
    return styles
  }

  /**
   * What the legend at the top left shows: true/false for all of it, or any of
   * { show, symbol, period, exchange, open, high, low, close, change, volume }.
   * What you leave out stays as it is.
   */
  setLegend(legend: LegendOptions): void {
    this.assertAlive()
    this.legend = mergeParts(this.legend, legend, DEFAULT_LEGEND, 'legend')
    this.crosshair.setLegend(this.legend)
    // The indicators' rows read their names (with or without inputs) and values from the chart settings.
    this.settings = { ...this.settings, legendIndicatorTitles: true, legendIndicatorInputs: this.legend.indicatorInputs, legendIndicatorValues: this.legend.indicatorValues }
    this.indicators.setChartSettings(this.settings)
    this.surface.invalidate()
  }

  getLegend(): LegendParts {
    return { ...this.legend }
  }

  /**
   * What the crosshair draws: true/false for all of it, or any of
   * { show, horizontalLine, verticalLine, priceLabel, timeLabel }.
   * Its colour, width and line style are in setStyles.
   */
  setCrosshair(crosshair: CrosshairOptions): void {
    this.assertAlive()
    this.cross = mergeParts(this.cross, crosshair, DEFAULT_CROSSHAIR, 'crosshair')
    this.crosshair.setCrosshair(this.cross)
  }

  getCrosshair(): CrosshairParts {
    return { ...this.cross }
  }

  /** Whether holding the mouse on a bar shows its details in a card. */
  setBarDetails(on: boolean): void {
    this.assertAlive()
    this.controls.setOptions({ barDetails: on !== false })
  }

  /**
   * Change the hover buttons: for the main chart and for indicator panes, which
   * buttons (built-in names or your own) and when they show. A group left out
   * stays as it is; `false` hides it.
   */
  setControls(options: ControlsOptions): void {
    this.assertAlive()
    this.controls.setOptions(options)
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
    this.controls.destroy()
    this.indicators.destroy()
    this.candles.destroy()
    this.surface.destroy()
  }

  isDisposed(): boolean {
    return this.disposed
  }

  /** What the watermark writes: the symbol, its period, its name and exchange. */
  private updateWatermark(): void {
    const symbol = this.feed.getSymbol()
    const period = this.feed.getPeriod()
    const units: Record<string, string> = { second: 's', minute: 'm', hour: 'H', day: 'D', week: 'W', month: 'M', year: 'Y' }
    // The legend's title: the market's name (or ticker), its period and where it trades.
    const interval = period ? `${period.span}${units[period.type] ?? ''}` : ''
    const name = typeof symbol?.name === 'string' && symbol.name ? symbol.name : symbol?.ticker ?? ''
    const market = typeof symbol?.exchange === 'string' && symbol.exchange ? symbol.exchange
      : typeof symbol?.market === 'string' ? symbol.market : ''
    this.crosshair.setTitle({ symbol: name, period: interval, exchange: market })
    this.surface.setWatermarkInfo({
      symbol: symbol?.ticker ?? '',
      interval: period ? `${period.span}${units[period.type] ?? ''}` : '',
      description: typeof symbol?.name === 'string' ? symbol.name : '',
      exchange: typeof symbol?.exchange === 'string' ? symbol.exchange : '',
    })
  }

  /** A pane one place up (-1) or down (1) among the panes. */
  private movePane(id: string, step: -1 | 1): void {
    const next = stepInSequence(this.indicators.paneSequence(), id, step)
    if (!next) return
    const isPane = (instance: IndicatorInstance): boolean =>
      (instance.placement ?? resolveIndicator(this.names.get(instance.uid) ?? '')?.placement) === 'pane'
    this.instances = applySequence(this.instances, next, isPane)
    this.indicators.setInstances(this.instances)
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('This chart was disposed; call init() for a new one.')
  }
}
