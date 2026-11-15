import type { Candle } from '../core/types'
import type { DrawingLayer } from '../drawings/drawing-layer'
import { scopedStorageKey } from '../drawings/storage-key'
import type { DrawingKind } from '../drawings/types'
import { workspaceStorage } from '../core/storage'
import { IndicatorLayer } from '../indicators/indicator-layer'
import { newCopy } from '../indicators/instances'
import type { IndicatorInstance } from '../indicators/runtime'
import { applySequence, stepInSequence } from '../panes/pane-layout'
import { PaneDividerLayer } from '../panes/pane-divider-layer'
import { ChartSurface } from '../surface/chart-surface'
import { CandleLayer } from '../surface/layers/candle-layer'
import { CrosshairLayer } from '../surface/layers/crosshair-layer'
import { ChartControls, type ControlsOptions } from './controls'
import { Feed } from './feed'
import type { DrawingToolbar } from './drawing-toolbar'
import { TOOLBAR_WIDTH } from './toolbar-width'
import { resolveDrawingTool, supportedDrawingTools, type ChartDrawing, type DrawingOptions } from './drawings'
import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND, mergeParts, type CrosshairOptions, type CrosshairParts, type LegendOptions, type LegendParts } from './options'
import { defineCustomIndicator, isBuiltinIndicator, resolveIndicator, type CustomIndicatorCalc, type CustomIndicatorOptions, type IndicatorPane } from './indicators'
import { periodMs } from './period'
import { applyStyles, initialSettings, REBINNED_TYPES, stylesOf, type ChartStyles, type ChartStylesInput, type ChartType } from './styles'
import { resolvedColors, type ChartSettings } from '../chart/themes'
import type { ChartType as EngineChartType } from '../chart/chart-types'
import type { ChartOptions, ChartTheme, DataLoader, BarData, Period, SymbolInfo } from './types'

/** Older bars are asked for once the view comes this close (in bars) to the oldest one. */
const LOAD_OLDER_WITHIN = 50
const DEFAULT_PRICE_PRECISION = 2

/** The drawing tools and their sidebar, as their own chunk loads them. */
type DrawingFeature = typeof import('./drawing-feature')

/** Saved drawings an exportDrawings() string or the store holds: anything else is left out of a count. */
function drawingsIn(value: unknown): unknown[] {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string' && typeof (item as { kind?: unknown }).kind === 'string')
    : []
}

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
  /** The drawing tools, once loaded (drawings option, a drawing call, or saved drawings). */
  private drawings: DrawingLayer | null = null
  private drawingsLoad: Promise<void> | null = null
  /** Drawing calls made before the tools loaded, applied in order once they have. */
  private readonly drawingQueue: Array<(layer: DrawingLayer) => void> = []
  /** A tool armed before the tools loaded. */
  private pendingTool: DrawingKind | null = null
  private indicatorsLoad: Promise<void> | null = null
  private precision = DEFAULT_PRICE_PRECISION
  private readonly drawingOptions: DrawingOptions
  private readonly allowedTools: ReadonlySet<string>
  private readonly cleanups: Array<() => void> = []
  /** Where the chart draws: the container, less the drawing sidebar when it shows. */
  private readonly host: HTMLDivElement
  private toolbar: DrawingToolbar | null = null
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
      // The magnet the drawing tools use: the crosshair follows it too.
      magnet: () => this.drawings?.getMagnet() ?? { on: this.drawingOptions.magnet === 'weak' || this.drawingOptions.magnet === 'strong', strength: this.drawingOptions.magnet === 'strong' ? 3 : 1 },
      // A candle's wick is the middle column of its odd-width body; a bar chart's stick sits on the rounded centre.
      stickX: (centerX) => (this.chartType === 'bars' || this.chartType === 'hlcbars' || this.chartType === 'highlow'
        ? Math.round(centerX) : Math.round(centerX - 0.5)) + 0.5,
      onRowsChange: (rows) => this.controls?.setRows(rows),
    })
    this.surface = surface
    this.candles = candles
    this.indicators = indicators
    this.crosshair = crosshair
    this.drawingOptions = options.drawings ?? {}
    const allowed = (this.drawingOptions.tools ?? supportedDrawingTools().map((tool) => tool.name))
      .map((name) => {
        const kind = resolveDrawingTool(name)
        if (!kind) console.warn(`[candl-charts] drawings.tools: no drawing tool is called "${name}"`)
        return kind
      })
      .filter((kind): kind is DrawingKind => kind !== null)
    this.allowedTools = new Set(allowed)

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
    // The drawings go at z 30 when they load (attachDrawings).
    // An open-ended drawing (a path, a polyline) finishes on a double-click.
    surface.onPlotDoubleClick(() => void this.drawings?.finishDraft())
    // The indicators' value tags keep clear of the last-price tag (drawn first).
    indicators.setPriceTagBand(() => candles.axisTagBand())
    surface.registerLayer(new PaneDividerLayer(indicators), { z: 38 })
    // On top of everything, and never in the way: the crosshair and the legend.
    crosshair.onNeedsPaint(() => surface.invalidate())
    surface.registerLayer(crosshair, { z: 40 })
    // The chart draws in a box of its own inside the container, right of the drawing sidebar when there is one.
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative'
    this.host = document.createElement('div')
    this.host.className = 'candl-chart'
    this.host.style.cssText = `position:absolute;top:0;right:0;bottom:0;left:${this.drawingOptions.toolbar ? TOOLBAR_WIDTH : 0}px`
    container.appendChild(this.host)
    surface.mount(this.host)
    surface.setChartSettings(this.settings)
    indicators.setChartSettings(this.settings)
    if (this.drawingOptions.keyboard !== false) this.listenForKeys(container)

    // The hover buttons: the main chart's (zoom, scroll, reset) and each indicator pane's.
    this.controls = new ChartControls({
      chart: this,
      container: this.host,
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
    this.applyPriceAxisButtons(options.controls?.priceAxis)
    // The drawing tools are their own download: fetched now when the chart is given them, else when first used.
    if (options.drawings) void this.loadDrawings()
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
    this.precision = precision
    this.surface.setPrecision(precision)
    this.candles.setPrecision(precision)
    this.indicators.setPrecision(precision)
    this.crosshair.setPrecision(precision)
    this.drawings?.setPrecision(precision)
    // Each symbol keeps its own drawings: a symbol with saved ones brings the drawing tools in to show them.
    if (this.drawings) this.drawings.setStorageScope(symbol.ticker)
    else if (drawingsIn(this.storedDrawings()).length > 0) void this.loadDrawings()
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
    this.drawings?.setCurrentIntervalMs(ms)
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
    const instance = newCopy(definition.id, Object.fromEntries(definition.params.map((param) => [param.key, param.default])), this.instances)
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
    // A built-in's script runs in the script engine, its own download: fetched the first time one is added.
    if (isBuiltinIndicator(definition.id)) void this.loadIndicatorRuntime()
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

  /**
   * Arm a drawing tool (a name from getSupportedDrawingTools, e.g. 'trend-line'):
   * the next clicks on the chart place it. null puts the pointer back. After a
   * drawing is placed the tool goes back to null by itself (drawings.onToolChange says so).
   */
  setDrawingTool(name: string | null): boolean {
    this.assertAlive()
    if (name === null) {
      if (this.drawings) this.drawings.setTool('crosshair')
      else this.pendingTool = null
      this.toolChanged()
      return true
    }
    const kind = resolveDrawingTool(name)
    if (!kind || !this.allowedTools.has(kind)) {
      console.warn(`[candl-charts] the drawing tool "${name}" isn't available on this chart`)
      return false
    }
    if (this.drawings) this.drawings.setTool(kind)
    else {
      this.pendingTool = kind
      void this.loadDrawings()
    }
    this.toolChanged()
    return true
  }

  /** The armed drawing tool, or null. */
  getDrawingTool(): string | null {
    if (!this.drawings) return this.pendingTool
    const tool = this.drawings.getTool()
    return tool === 'crosshair' || tool === 'arrow' ? null : tool
  }

  /** The drawings on this symbol, back to front (none listed until the drawing tools have loaded: see ready()). */
  getDrawings(): ChartDrawing[] {
    if (!this.drawings) return []
    return this.drawings.listDrawings().map((drawing) => ({
      id: drawing.id,
      type: drawing.kind,
      name: drawing.name ?? '',
      visible: drawing.hidden !== true,
      locked: drawing.locked === true,
    }))
  }

  /** Before the drawing tools have loaded, the removal waits for them and this says true. */
  removeDrawing(id: string): boolean {
    this.assertAlive()
    if (!this.drawings) {
      this.withDrawings((layer) => layer.removeDrawings([id]))
      return true
    }
    if (!this.drawings.listDrawings().some((drawing) => drawing.id === id)) return false
    this.drawings.removeDrawings([id])
    return true
  }

  /** Remove every drawing on this symbol (one undo step). */
  clearDrawings(): void {
    this.assertAlive()
    this.withDrawings((layer) => layer.clearAll())
  }

  setDrawingVisible(id: string, visible: boolean): void {
    this.assertAlive()
    this.withDrawings((layer) => layer.setDrawingsHidden([id], !visible))
  }

  setDrawingLocked(id: string, locked: boolean): void {
    this.assertAlive()
    this.withDrawings((layer) => layer.setDrawingsLocked([id], locked))
  }

  /** Undo or redo the last change to the drawings. */
  undoDrawing(): void {
    this.assertAlive()
    // Before the drawing tools load there's nothing to undo.
    const drawings = this.drawings
    if (!drawings) return
    if (drawings.isDrafting()) drawings.cancelDraft()
    else drawings.undo()
  }

  redoDrawing(): void {
    this.assertAlive()
    this.drawings?.redo()
  }

  /** This symbol's drawings as JSON, to save and give back to importDrawings later. */
  exportDrawings(): string {
    // Before the drawing tools load, the saved drawings are what there is.
    if (!this.drawings) return JSON.stringify(drawingsIn(this.storedDrawings()))
    return JSON.stringify(this.drawings.exportDrawings())
  }

  /** Replace this symbol's drawings with ones exportDrawings gave (anything that isn't a drawing is left out). */
  importDrawings(json: string): number {
    this.assertAlive()
    let parsed: unknown
    try {
      parsed = JSON.parse(json)
    } catch {
      throw new TypeError('importDrawings needs the JSON exportDrawings gave')
    }
    if (!Array.isArray(parsed)) throw new TypeError('importDrawings needs the JSON exportDrawings gave')
    const symbol = this.feed.getSymbol()
    workspaceStorage.setItem(scopedStorageKey(symbol?.ticker ?? ''), JSON.stringify(parsed))
    if (!this.drawings) {
      // The drawing tools read them from the store when they load.
      void this.loadDrawings()
      return drawingsIn(parsed).length
    }
    this.drawings.reloadFromStorage()
    this.surface.invalidate()
    return this.drawings.listDrawings().length
  }

  /**
   * Resolves once what this chart uses has loaded: the drawing tools (given the
   * drawings option, or once one was used) and the built-in indicators' scripts
   * (once one was added). Calls made before then are kept and applied in order.
   */
  ready(): Promise<void> {
    return Promise.all([this.drawingsLoad, this.indicatorsLoad]).then(() => undefined)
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
    this.toolbar?.setTheme(this.theme)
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
    this.drawings?.setChartSettings(settings)
    this.drawings?.setTimeClock(this.surface.timeStyle().clock)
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
    this.drawings?.setChartSettings(this.settings)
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
    this.crosshair.setCrosshair({ ...this.cross, show: this.cross.show && this.getDrawingTool() === null })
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
    if (options.priceAxis !== undefined) this.applyPriceAxisButtons(options.priceAxis)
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
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.drawingQueue.length = 0
    this.drawings?.destroy()
    this.toolbar?.destroy()
    this.controls.destroy()
    this.host.remove()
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

  /** The price axis's buttons: which, and when they show. */
  private applyPriceAxisButtons(group: ControlsOptions['priceAxis']): void {
    const known = ['auto', 'log', 'percent']
    const buttons = group === false ? [] : (group?.buttons ?? ['auto', 'log']).filter((button) => {
      if (known.includes(button)) return true
      console.warn(`[candl-charts] no price axis button is called "${button}"; they are: ${known.join(', ')}`)
      return false
    })
    const show = group === false ? 'never' : group?.show === 'always' || group?.show === 'never' ? group.show : 'hover'
    this.surface.setScaleButtons(buttons)
    this.settings = { ...this.settings, scaleModesButtons: show }
    this.surface.setChartSettings(this.settings)
    this.indicators.setChartSettings(this.settings)
    this.drawings?.setChartSettings(this.settings)
  }

  /** The tool changed: the drawing layer's crosshair shows only while one is armed, and the host hears of it. */
  private toolChanged(): void {
    this.toolbar?.sync()
    const tool = this.getDrawingTool()
    this.drawings?.setCrosshairSuppressed(tool === null)
    this.crosshair.setCrosshair({ ...this.cross, show: tool === null && this.cross.show })
    this.drawingOptions.onToolChange?.(tool)
  }

  /** Keys while the chart has focus: Escape, Delete, Enter, undo and redo. */
  private listenForKeys(container: HTMLElement): void {
    if (!container.hasAttribute('tabindex')) container.tabIndex = 0
    const focus = (): void => container.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as Element | null
      if (target && target !== container && target.closest('input, textarea, select, [contenteditable]')) return
      const key = event.key.toLowerCase()
      const mod = (event.metaKey || event.ctrlKey) && !event.altKey
      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault()
        this.undoDrawing()
      } else if (mod && ((key === 'z' && event.shiftKey) || key === 'y')) {
        event.preventDefault()
        this.redoDrawing()
      } else if (event.key === 'Enter') {
        if (this.drawings?.finishDraft()) event.preventDefault()
      } else if (event.key === 'Escape') {
        const drawings = this.drawings
        if (drawings?.isDrafting()) drawings.cancelDraft()
        else if (this.getDrawingTool() !== null) this.setDrawingTool(null)
        else if (drawings && !drawings.cancelGesture()) drawings.selectIds([])
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && this.drawings?.getSelected()) {
        event.preventDefault()
        this.drawings.deleteSelected()
      }
    }
    container.addEventListener('pointerdown', focus)
    container.addEventListener('keydown', onKey)
    this.cleanups.push(() => {
      container.removeEventListener('pointerdown', focus)
      container.removeEventListener('keydown', onKey)
    })
  }

  /** This symbol's saved drawings, as the store has them. */
  private storedDrawings(): unknown {
    try {
      return JSON.parse(workspaceStorage.getItem(scopedStorageKey(this.feed.getSymbol()?.ticker ?? '')) ?? '[]')
    } catch {
      return []
    }
  }

  /** Run `change` on the drawing tools: now, or once they have loaded (which this starts). */
  private withDrawings(change: (layer: DrawingLayer) => void): void {
    if (this.drawings) {
      change(this.drawings)
      return
    }
    this.drawingQueue.push(change)
    void this.loadDrawings()
  }

  private loadDrawings(): Promise<void> {
    this.drawingsLoad ??= import('./drawing-feature').then(
      (feature) => this.attachDrawings(feature),
      (error: unknown) => {
        console.warn('[candl-charts] the drawing tools failed to load', error)
        // No sidebar came: the chart takes back the room it kept for it.
        this.setSidebarRoom(false)
        // A later drawing call tries again.
        this.drawingsLoad = null
      },
    )
    return this.drawingsLoad
  }

  /** The drawing tools have loaded: put them on the chart as it is now, then apply what was asked meanwhile. */
  private attachDrawings({ DrawingLayer, DrawingToolbar }: DrawingFeature): void {
    if (this.disposed || this.drawings) return
    const { surface, candles, indicators } = this
    const drawings = new DrawingLayer({
      getCandles: () => candles.data,
      intervalMs: 60_000,
      onToolAutoReset: () => this.toolChanged(),
      paneAt: (y) => indicators.paneAt(y),
      // Drawings go on the indicator panes too, against each pane's own scale.
      paneRegions: () => indicators.paneRegions(),
      // Over an indicator's plot, the pointer says it can be picked.
      hoverTarget: (x, y) => indicators.hover(x, y),
    })
    this.drawings = drawings
    // The chart's own crosshair and legend draw at rest; the drawing layer's crosshair shows where a point lands while a tool is armed.
    drawings.setCrosshairSuppressed(true)
    drawings.setMagnet(this.drawingOptions.magnet === 'weak' || this.drawingOptions.magnet === 'strong', this.drawingOptions.magnet === 'strong' ? 3 : 1)
    drawings.onNeedsPaint(() => surface.invalidate())
    this.cleanups.push(drawings.onChange(() => {
      this.toolbar?.sync()
      this.drawingOptions.onChange?.()
    }))
    surface.registerLayer(drawings, { z: 30 })
    drawings.setChartSettings(this.settings)
    drawings.setTimeClock(surface.timeStyle().clock)
    drawings.setPrecision(this.precision)
    const period = this.feed.getPeriod()
    const ms = period ? periodMs(period) : null
    if (ms) drawings.setCurrentIntervalMs(ms)
    const symbol = this.feed.getSymbol()
    if (symbol) drawings.setStorageScope(symbol.ticker)
    if (this.drawingOptions.toolbar) {
      this.setSidebarRoom(true)
      this.toolbar = new DrawingToolbar(this.container, {
        tool: () => drawings.getTool(),
        setTool: (tool) => {
          drawings.setTool(tool)
          this.toolChanged()
          this.host.parentElement?.focus({ preventScroll: true })
        },
        allowed: (kind) => this.allowedTools.has(kind),
        magnet: () => drawings.getMagnet().on,
        setMagnet: (on) => drawings.setMagnet(on, drawings.getMagnet().strength),
        stats: () => drawings.drawingStats(),
        lockAll: (locked) => drawings.setDrawingsLocked(drawings.listDrawings().map((drawing) => drawing.id), locked),
        hideAll: (hidden) => drawings.setDrawingsHidden(drawings.listDrawings().map((drawing) => drawing.id), hidden),
        removeAll: () => drawings.clearAll(),
      }, this.theme)
    }
    const tool = this.pendingTool
    this.pendingTool = null
    if (tool) drawings.setTool(tool)
    drawings.setCrosshairSuppressed(this.getDrawingTool() === null)
    for (const change of this.drawingQueue.splice(0)) change(drawings)
    this.toolbar?.sync()
    surface.invalidate()
  }

  /** Room for the drawing sidebar down the chart's left edge: kept while it loads and shows, given back when there is none. */
  private setSidebarRoom(on: boolean): void {
    const left = `${on ? TOOLBAR_WIDTH : 0}px`
    if (this.host.style.left === left) return
    this.host.style.left = left
    this.surface.resize()
    this.controls.layout()
  }

  private loadIndicatorRuntime(): Promise<void> {
    this.indicatorsLoad ??= import('../indicators/script-runtime').then(
      (runtime) => {
        if (!this.disposed) this.indicators.attachRuntime(runtime)
      },
      (error: unknown) => {
        console.warn('[candl-charts] the built-in indicators failed to load', error)
        this.indicatorsLoad = null
      },
    )
    return this.indicatorsLoad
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
