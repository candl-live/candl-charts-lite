import type { DrawingLayer } from '../drawings/drawing-layer'
import { scopedStorageKey } from '../drawings/storage-key'
import type { DrawingKind } from '../drawings/types'
import { workspaceStorage } from '../core/storage'
import { IndicatorLayer } from '../indicators/indicator-layer'
import { newCopy } from '../indicators/instances'
import type { IndicatorInstance } from '../indicators/runtime'
import { applySequence, stepInSequence } from '../panes/pane-layout'
import { ChartSurface } from '../surface/chart-surface'
import { CandleLayer } from '../surface/layers/candle-layer'
import { CrosshairLayer } from '../surface/layers/crosshair-layer'
import { ChartControls, type ControlsOptions } from './controls'
import { Feed } from './feed'
import { toBarData } from './bars'
import { listenForKeys } from './chart-keys'
import { drawingsIn, legendPartsOf, titlesOf, wireLayers } from './chart-wiring'
import { ChartEvents, type ChartEventHandler, type ChartEventName, type VisibleRange } from './events'
import { LoadingIndicator, loadingSettings, type LoadingSettings } from './loading'
import { onLocaleChange } from '../core/locale'
import { applyState, stateOf, type ChartState, type SetStateOptions } from './state'
import { lineColors, mergedParams, recoloured, type IndicatorColors, type IndicatorParams, type UpdateIndicatorOptions } from './indicator-update'
import { LoadWatch } from './load-watch'
import { PointerEvents } from './pointer-events'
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

/** The longest JSON importDrawings reads; the drawing tools hold the same limit when they load a saved set. */
const MAX_IMPORT_LENGTH = 16_000_000

/** Older bars are asked for once the view comes this close (in bars) to the oldest one. */
const LOAD_OLDER_WITHIN = 50
const DEFAULT_PRICE_PRECISION = 2

/** The drawing tools and their sidebar, as their own chunk loads them. */
type DrawingFeature = typeof import('./drawing-feature')

export interface CreateIndicatorOptions {
  /** Its inputs, e.g. { length: 50 }; any left out keep their defaults. An on/off input takes true or false. */
  params?: IndicatorParams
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
  /** Line colours by line name, where they were changed with updateIndicator. */
  colors?: Record<string, string>
}

/** A chart on a page: made by init(), removed by dispose(). */
export class Chart {
  private readonly surface: ChartSurface
  private readonly candles: CandleLayer
  private readonly indicators: IndicatorLayer
  private readonly crosshair: CrosshairLayer
  /** The drawing tools, once loaded (drawings option, a drawing call, or saved drawings). */
  private drawings: DrawingLayer | null = null
  private drawingsLoad: Promise<boolean> | null = null
  /** Drawing calls made before the tools loaded, applied in order once they have. */
  private readonly drawingQueue: Array<(layer: DrawingLayer) => void> = []
  /** A tool armed before the tools loaded. */
  private pendingTool: DrawingKind | null = null
  private indicatorsLoad: Promise<boolean> | null = null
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
  private readonly events = new ChartEvents()
  private readonly loads: LoadWatch
  private readonly loading: LoadingSettings
  private readonly spinner: LoadingIndicator | null
  private readonly pointer: PointerEvents
  /** Line colours given in line order for an indicator that hasn't drawn yet: applied once it has. */
  private readonly pendingColors = new Map<string, readonly string[]>()
  private lastRange: VisibleRange | null = null
  /** Whether the chart made the container position: relative (put back when it goes). */
  private madeRelative = false
  private readonly destroyListeners: Array<() => void> = []

  /** Charts are made by init(), which also keeps one chart per container: don't construct one yourself. */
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

    wireLayers(surface, candles, indicators, crosshair, () => this.drawings)
    indicators.onNeedsPaint(() => {
      if (this.pendingColors.size > 0) this.applyPendingColors()
      surface.invalidate()
    })
    // The chart draws in a box of its own inside the container, right of the drawing sidebar when there is one.
    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative'
      this.madeRelative = true
    }
    this.host = document.createElement('div')
    this.host.className = 'candl-chart'
    this.host.style.cssText = `position:absolute;top:0;right:0;bottom:0;left:${this.drawingOptions.toolbar ? TOOLBAR_WIDTH : 0}px`
    container.appendChild(this.host)
    surface.mount(this.host)
    surface.setChartSettings(this.settings)
    indicators.setChartSettings(this.settings)
    if (this.drawingOptions.keyboard !== false) {
      this.cleanups.push(listenForKeys(container, {
        drawings: () => this.drawings,
        undo: () => this.undoDrawing(),
        redo: () => this.redoDrawing(),
        tool: () => this.getDrawingTool(),
        clearTool: () => void this.setDrawingTool(null),
      }))
    }
    this.pointer = new PointerEvents(this.host, surface, () => candles.data, this.events)
    this.events.onWatched = (name, watched) => this.pointer.watch(name, watched)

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
      title: () => titlesOf(this.feed.getSymbol(), null).legend.symbol,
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

    // A new language for the page: axis labels change width, and the buttons' names change.
    this.cleanups.push(onLocaleChange(() => {
      surface.invalidateLayout()
      surface.invalidate()
      this.controls.refreshWords()
    }))

    this.loading = loadingSettings(options.loading)
    this.spinner = this.loading.indicator ? new LoadingIndicator(this.host, this.theme) : null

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
      // A page of newer bars goes in as one change, not bar by bar.
      appendBars: (bars) => {
        if (candles.appendCandles(bars) > 0) refresh()
      },
      loadStarted: (phase) => {
        if (phase === 'init') this.spinner?.show()
        this.events.emit('loading', { type: phase, loading: true })
      },
      loaded: (phase, count) => {
        this.loads.succeeded()
        if (phase === 'init') this.spinner?.hide()
        this.events.emit('loading', { type: phase, loading: false })
        this.events.emit('dataLoaded', { type: phase, count, total: candles.data.length })
      },
      loadFailed: (phase, error) => {
        // The feed waits before it asks again; the chart asks once the wait is over.
        if (this.loading.retry) this.loads.failed()
        if (phase === 'init') this.spinner?.hide()
        this.events.emit('loading', { type: phase, loading: false })
        this.events.emit('error', { phase, error })
      },
      oldestTime: () => candles.data[0]?.time ?? null,
      newestTime: () => candles.data[candles.data.length - 1]?.time ?? null,
    })
    this.feed.setLoadTimeout(this.loading.timeoutMs)
    this.loads = new LoadWatch({
      subscribeFailed: (error) => this.events.emit('error', { phase: 'subscribe', error }),
      retry: () => {
        if (!this.feed.retry()) this.page()
      },
    })
    this.applyPriceAxisButtons(options.controls?.priceAxis)
    // The drawing tools are their own download: fetched now when the chart is given them, else when first used.
    if (options.drawings) void this.loadDrawings()
    if (options.styles) this.setStyles(options.styles)
    if (options.legend !== undefined) this.setLegend(options.legend)
    if (options.crosshair !== undefined) this.setCrosshair(options.crosshair)
    surface.onViewChange((range) => {
      if (range.count === 0) return
      this.page()
      if (!this.events.has('visibleRangeChange')) return
      const shown = surface.visibleTimeRange()
      if (this.lastRange && this.lastRange.from === shown.from && this.lastRange.to === shown.to) return
      this.lastRange = shown
      this.events.emit('visibleRangeChange', { ...shown })
    })
  }

  /**
   * Listen for something the chart does: 'error' (a load or a part of the
   * library failed), 'dataLoaded', 'visibleRangeChange', 'crosshairMove' and
   * 'click'. Returns a function that stops listening.
   */
  on<Name extends ChartEventName>(event: Name, handler: ChartEventHandler<Name>): () => void {
    this.assertAlive()
    return this.events.on(event, handler)
  }

  /** The market to show. Changing it loads its bars through the data loader. */
  setSymbol(symbol: SymbolInfo): void {
    this.assertAlive()
    this.feed.setSymbol(symbol)
    this.loads.reset()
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
    this.loads.reset()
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
    // Watched, so on('dataLoaded') hears of each answer. What isn't a loader goes as it is, for the feed to refuse.
    const usable = typeof loader === 'object' && loader !== null && typeof loader.getBars === 'function'
    this.feed.setDataLoader(usable ? this.loads.wrap(loader) : loader)
    this.loads.reset()
  }

  /**
   * Everything a page would want back next time, as plain JSON: the symbol and
   * period, the theme, styles, legend and crosshair, the indicators, this
   * symbol's drawings and the time window. Give it to setState to restore.
   */
  getState(): ChartState {
    return stateOf(this)
  }

  /**
   * Put back what getState gave. The bars load through the data loader as
   * usual and the time window is restored once they're in. `options` leaves
   * parts out, e.g. { symbol: false, period: false } to keep what the chart shows.
   */
  setState(state: ChartState, options?: SetStateOptions): void {
    this.assertAlive()
    applyState(this, state, options)
  }

  /** Drop the bars and load them again from the data loader: after a failed first load, or when the data changed underneath. */
  reload(): void {
    this.assertAlive()
    this.loads.reset()
    this.feed.reload()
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
    instance.params = mergedParams(instance.params, options.params, definition, name)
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
  createCustomIndicator(name: string, calc: CustomIndicatorCalc, options: CustomIndicatorOptions = {}): string {
    this.assertAlive()
    defineCustomIndicator(name, calc, options)
    // Just defined, so it is there to add.
    return this.createIndicator(name) as string
  }

  /**
   * Change an indicator already on the chart (by the id createIndicator
   * returned): its inputs, its line colours (in line order, or by line name),
   * or where it draws. What is left out stays as it is. False when the chart
   * has no such indicator.
   */
  updateIndicator(id: string, changes: UpdateIndicatorOptions): boolean {
    this.assertAlive()
    const current = this.instances.find((instance) => instance.uid === id)
    const name = this.names.get(id) ?? ''
    const definition = resolveIndicator(name)
    if (!current || !definition) return false
    if (typeof changes !== 'object' || changes === null) throw new TypeError('updateIndicator needs what to change, e.g. { params: { length: 50 } }')
    let next: IndicatorInstance = { ...current, params: mergedParams(current.params, changes.params, definition, name) }
    if (changes.pane === 'main' || changes.pane === 'separate') {
      const belongs: IndicatorPane = definition.placement === 'overlay' ? 'main' : 'separate'
      if (changes.pane === belongs) delete next.placement
      else next.placement = changes.pane === 'main' ? 'overlay' : 'pane'
    }
    if (changes.colors) {
      const painted = recoloured(next, changes.colors, this.indicators.styleParts(id))
      if (painted) next = painted
      // In line order, before its first run: the lines aren't known yet.
      else this.pendingColors.set(id, changes.colors as readonly string[])
    }
    this.replaceInstance(next)
    return true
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
    if (!this.drawings.hasDrawing(id)) return false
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
    if (typeof json !== 'string' || json.length > MAX_IMPORT_LENGTH) throw new TypeError('importDrawings needs the JSON exportDrawings gave')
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
    return this.drawings.drawingIds().length
  }

  /**
   * Resolves once what this chart uses has loaded: the drawing tools (given the
   * drawings option, or once one was used) and the built-in indicators' scripts
   * (once one was added). Calls made before then are kept and applied in order.
   */
  ready(): Promise<boolean> {
    return Promise.all([this.drawingsLoad, this.indicatorsLoad]).then((loaded) => loaded.every((part) => part !== false))
  }

  /** The time window the chart shows, in epoch milliseconds (it can reach past the loaded bars); null before any bars loaded. */
  getVisibleRange(): VisibleRange | null {
    if (this.candles.data.length === 0) return null
    const shown = this.surface.visibleTimeRange()
    return { from: shown.from, to: shown.to }
  }

  /** Show the time window from `from` to `to` (epoch milliseconds). Nothing happens before the bars loaded. */
  setVisibleRange(range: VisibleRange): void {
    this.assertAlive()
    if (typeof range !== 'object' || range === null || !Number.isFinite(range.from) || !Number.isFinite(range.to) || !(range.to > range.from)) {
      throw new TypeError('setVisibleRange needs { from, to } in milliseconds, with to after from')
    }
    this.surface.setVisibleTimeRange(range.from, range.to)
  }

  /** Scroll so the chart's right edge is at `timestamp` (epoch milliseconds), keeping the zoom. */
  scrollToTime(timestamp: number): void {
    this.assertAlive()
    if (!Number.isFinite(timestamp)) throw new TypeError('scrollToTime needs a time in milliseconds')
    this.surface.scrollToTime(timestamp)
  }

  /**
   * The chart as a picture: a data URL of the chart as it is now (bars, indicators,
   * drawings, legend and axes; not the buttons or the drawing sidebar).
   * `type` is 'image/png' (default), 'image/jpeg' or 'image/webp'.
   */
  toImage(options: { type?: 'image/png' | 'image/jpeg' | 'image/webp'; quality?: number } = {}): string {
    if (this.disposed) return ''
    // Drawn now: a chart off screen isn't painted, and a change made a moment ago waits for the next frame.
    this.surface.paintForPicture()
    const canvas = this.host.querySelector('canvas')
    return canvas ? canvas.toDataURL(options.type ?? 'image/png', options.quality) : ''
  }

  /** Take an indicator off the chart, by the id createIndicator returned. */
  removeIndicator(id: string): boolean {
    this.assertAlive()
    const next = this.instances.filter((instance) => instance.uid !== id)
    if (next.length === this.instances.length) return false
    this.instances = next
    this.names.delete(id)
    this.pendingColors.delete(id)
    this.indicators.setInstances(this.instances)
    return true
  }

  /** The indicators on the chart, in the order they were added. */
  getIndicators(): ChartIndicator[] {
    return this.instances.map((instance) => {
      const definition = resolveIndicator(this.names.get(instance.uid) ?? '')
      const placement = instance.placement ?? definition?.placement ?? 'overlay'
      const colors = lineColors(instance.styles as Record<string, { color?: unknown }> | undefined)
      return {
        id: instance.uid, name: this.names.get(instance.uid) ?? instance.id, params: { ...instance.params },
        pane: placement === 'overlay' ? 'main' : 'separate', visible: instance.hidden !== true, ...(colors ? { colors } : {}),
      }
    })
  }

  setTheme(theme: ChartTheme): void {
    this.assertAlive()
    this.theme = theme === 'dark' ? 'dark' : 'light'
    this.surface.setTheme(this.theme)
    this.controls.setTheme(this.theme)
    this.toolbar?.setTheme(this.theme)
    this.spinner?.setTheme(this.theme)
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
    if (tooltip) this.setLegend(legendPartsOf(tooltip))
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
    this.loads.dispose()
    this.spinner?.dispose()
    this.pointer.destroy()
    this.events.clear()
    this.pendingColors.clear()
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    this.drawingQueue.length = 0
    this.drawings?.destroy()
    this.toolbar?.destroy()
    this.controls.destroy()
    this.host.remove()
    this.indicators.destroy()
    this.candles.destroy()
    this.surface.destroy()
    if (this.madeRelative) this.container.style.position = ''
    for (const listener of this.destroyListeners.splice(0)) listener()
  }

  /** @internal Called once the chart is gone (the registry forgets it). */
  onDestroy(listener: () => void): void {
    this.destroyListeners.push(listener)
  }

  isDisposed(): boolean {
    return this.disposed
  }

  /** What the watermark writes: the symbol, its period, its name and exchange. */
  private updateWatermark(): void {
    const titles = titlesOf(this.feed.getSymbol(), this.feed.getPeriod())
    this.crosshair.setTitle(titles.legend)
    this.surface.setWatermarkInfo(titles.watermark)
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

  /** Ask for older or newer bars when the view is at an end of what's loaded (the feed holds back while one is loading, or after a failure). */
  private page(): void {
    if (this.disposed) return
    const range = this.surface.visibleRange()
    if (range.count === 0) return
    if (range.start <= LOAD_OLDER_WITHIN) this.feed.loadOlder()
    if (range.end >= this.candles.data.length - 1) this.feed.loadNewer()
  }

  private replaceInstance(next: IndicatorInstance): void {
    this.instances = this.instances.map((instance) => (instance.uid === next.uid ? next : instance))
    this.indicators.setInstances(this.instances)
  }

  /** Colours given in line order take once the indicator has drawn its lines. */
  private applyPendingColors(): void {
    for (const [id, colors] of [...this.pendingColors]) {
      const instance = this.instances.find((entry) => entry.uid === id)
      const painted = instance ? recoloured(instance, colors as IndicatorColors, this.indicators.styleParts(id)) : null
      if (instance && !painted) continue
      this.pendingColors.delete(id)
      if (painted) this.replaceInstance(painted)
    }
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

  /** Resolves true once the drawing tools are on the chart, false when they failed to load. */
  private loadDrawings(): Promise<boolean> {
    this.drawingsLoad ??= import('./drawing-feature').then(
      (feature) => {
        this.attachDrawings(feature)
        return true
      },
      (error: unknown) => {
        console.warn('[candl-charts] the drawing tools failed to load', error)
        if (this.disposed) return false
        // No sidebar came: the chart takes back the room it kept for it.
        this.setSidebarRoom(false)
        // A later drawing call tries again.
        this.drawingsLoad = null
        this.events.emit('error', { phase: 'chunk', chunk: 'drawings', error })
        return false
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
        lockAll: (locked) => drawings.setDrawingsLocked(drawings.drawingIds(), locked),
        hideAll: (hidden) => drawings.setDrawingsHidden(drawings.drawingIds(), hidden),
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

  private loadIndicatorRuntime(): Promise<boolean> {
    this.indicatorsLoad ??= import('../indicators/script-runtime').then(
      (runtime) => {
        if (!this.disposed) this.indicators.attachRuntime(runtime)
        return true
      },
      (error: unknown) => {
        console.warn('[candl-charts] the built-in indicators failed to load', error)
        if (this.disposed) return false
        this.indicatorsLoad = null
        this.events.emit('error', { phase: 'chunk', chunk: 'indicators', error })
        return false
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
