/**
 * ChartSurface — the base of the sibling-layer architecture.
 *
 * Owns everything the feature layers share and nothing they specialise in:
 *  - the <canvas>, DPR scaling, resize handling and a coalesced RAF paint loop;
 *  - the coordinate space: a TimeScale (bar-index viewport, pan/zoom) and a
 *    per-frame PriceScale that AUTO-FITS to whatever extents the layers report
 *    (the candle layer drives it — see Layer.priceExtents);
 *  - a z-ordered layer registry (registerLayer) and pointer dispatch with
 *    topmost-first refusal; if no layer claims a press the surface pans/zooms;
 *  - touch gestures: `touch-action: none` on the canvas so the browser never
 *    steals a drag, single-finger pan, two-finger pinch zoom, and pointercancel
 *    handling that resets gesture state WITHOUT emitting anything;
 *  - grid + axis chrome (the dotted grid, price/time labels, axis rules).
 *
 * It knows nothing about candles or orders. Reuses the proven
 * scale + tick math from ../chart/scales.
 */
import type { WatermarkInfo } from '../../chart/watermark'
import { DEFAULT_CHART_SETTINGS, timeAxisHeight, type ChartColors, type ChartSettings } from '../../chart/themes'
import { UTC_ZONE, settingClock, type ZoneClock } from '../../chart/timezones'
import type { SavedPriceScale } from '../../chart/price-scale-state'
import type { Theme } from '../../core/types'
import { TimeScale, PriceScale, computeTimeTicks, type PriceMode, type TimeStyle } from '../../chart/scales'
import type { Layer, MainRegion, PaneScaleHandle, RegisterOptions, SurfaceFrame } from '../types'
import { SurfaceInputController } from '../input-controller'
import { PRICE_AXIS_W } from '../layout'
import { emitUserView, setVisibleTimeRange, scrollToTime, setTimes, setVisibleRange, clampView, resetScale, savedView, restoreView, setTimeViewStart, zoomBy, panBy, centerOnTime, showWindow, panBars, scrollToEdge, resetView, nudgeView, restingBarCount, fitRecentBars, getStats } from './viewport'
import { buildPriceScale, emitScaleMode, savedPriceScale, restorePriceScale, setPriceMode, setPriceLog, setPriceInverted, setPriceAuto, holdPriceRange, setLockRatio, currentPriceToBarRatio, setMainSeriesOnly, releasePriceRange, isPriceAuto, getPriceScaleState, setPricePercent, resetPriceScale, priceAtY } from './price-scale'
import { scaleControlRects, setScaleButtons, priceLogControlHit, activatePendingScaleControl, setPriceLogControlHover, scaleButtonsShown, drawPriceLogControl } from './scale-controls'
import { updateAxisWidth, drawSessionBreaks, drawAxisLabels } from './axes'
import { paint, makeFrame } from './paint'
import { Overlay, composite, paintOverlay } from './overlay'
import { mount, destroy, resize } from './lifecycle'

export type { SavedPriceScale } from '../../chart/price-scale-state'

/** The price axis's menu reads these. */
export interface PriceScaleState {
  auto: boolean
  mode: PriceMode
  percent: boolean
  log: boolean
  inverted: boolean
  /** The locked ratio, or null. */
  lockRatio: number | null
  /** The price one bar spans now (shown beside Lock price to bar ratio). */
  ratio: number | null
  mainOnly: boolean
}

export interface ChartSurfaceOptions {
  theme?: Theme
  pricePrecision?: number
}

export type ScaleControlId = 'log' | 'percent' | 'auto'


interface LayerEntry {
  layer: Layer
  z: number
  overlay: boolean
}

/** A surface's layers, in the orders its paints and pointer moves walk them. */
interface LayerLists {
  lowest: readonly Layer[]
  topmost: readonly Layer[]
  /** On the chart's canvas, lowest first. */
  base: readonly Layer[]
  /** On the overlay, lowest first. */
  over: readonly Layer[]
}

/** The bar-index window currently on screen (see {@link ChartSurface.visibleRange}). */
export interface VisibleRange {
  start: number
  end: number
  count: number
}

interface SurfaceDataState {
  readonly ts: TimeScale
  readonly timesArr: number[]
  readonly viewInitialised: boolean
  readonly priceZoom: number
  readonly priceOffset: number
  readonly priceMode: PriceMode
  readonly priceLo: number
  readonly priceHi: number
  readonly lastFrame: SurfaceFrame | null
  readonly precision: number
}

export class ChartSurface {
  /** @internal */ container: HTMLElement | null = null
  /** @internal */ canvas: HTMLCanvasElement
  /** @internal */ ctx: CanvasRenderingContext2D
  /** @internal */ ro: ResizeObserver | null = null
  /** Tells when the chart goes off screen and comes back. */
  /** @internal */ io: IntersectionObserver | null = null
  /** @internal */ stopPixelRatioWatch: (() => void) | null = null
  /** @internal */ stopFontWatch: (() => void) | null = null
  /** Off screen nothing is painted; `missedPaint` says something asked to be. */
  private onScreen = true
  private missedPaint = false
  /** @internal */ raf = 0
  /** @internal */ dirty = false
  /** @internal */ destroyed = false

  /** @internal */ width = 0
  /** @internal */ height = 0
  /** @internal */ dpr = 1

  /** @internal */ theme: Theme
  /** @internal */ chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS
  /** The zone of the exchange the chart's market trades on (Chart settings' Exchange). */
  private exchangeZone = UTC_ZONE
  private exchangeKnown = false
  private sessionStart = 0
  private timeStyleCache: { settings: ChartSettings; zone: string; style: TimeStyle } | null = null
  /** The pointer is over the price scale: its mode buttons show when they show on hover. */
  /** @internal */ priceAxisHover = false
  /** @internal */ precision: number
  /** @internal */ ts = new TimeScale()
  /** Manual vertical zoom/offset applied on top of the auto-fit (1 = fit). */
  /** @internal */ priceZoom = 1
  /** @internal */ priceOffset = 0
  /** Regular, Percent, Indexed to 100 or Log (the price axis's menu). */
  /** @internal */ priceMode: PriceMode = 'regular'
  /** Invert scale: higher prices lower down. */
  /** @internal */ priceInverted = false
  /** Auto unticked: the price range held where it was, whatever the bars do. */
  /** @internal */ priceFrozen: { min: number; max: number } | null = null
  /** Lock price to bar ratio: the price one bar's width spans, kept as the time scale zooms. */
  /** @internal */ lockRatio: number | null = null
  /** Go to's mark on the time axis: the bar it went to; `short`: history ran out first. */
  /** @internal */ timeMark: { time: number; short: boolean } | null = null
  /** The price held at the middle of the chart while the ratio is locked (null: the bars' middle, at the next paint). */
  /** @internal */ lockMid: number | null = null
  /** Scale price chart only: the series alone fits the scale, not indicators on it. */
  /** @internal */ mainSeriesOnly = false
  /** The price scale of the last paint. */
  /** @internal */ lastPriceScale: PriceScale | null = null
  /** @internal */ priceLogControlHover = false
  /** @internal */ priceFitFloor: { min: number; max: number } | null = null
  /** @internal */ hoveredScaleControl: ScaleControlId | null = null
  /** The price axis's buttons, left to right. */
  /** @internal */ scaleButtons: ScaleControlId[] = ['auto', 'log']
  /** @internal */ shownScaleHover: ScaleControlId | null = null
  /** @internal */ pendingScaleControl: ScaleControlId | null = null
  private plotDoubleClickHandler: ((x: number, y: number) => void) | null = null
  /** Where the price chart sits in the content height, among the indicator
   *  panes (see setMainRegion); until set, it has all of it. */
  private mainRegionProvider: ((contentHeight: number) => MainRegion) | null = null
  /** @internal */ watermarkInfo: WatermarkInfo = { symbol: '', interval: '', description: '', exchange: '' }
  /** @internal */ watermarkInset = 0
  /** How much of the plot's left edge the drawing toolbar covers (px): bars under it aren't seen. */
  /** @internal */ coveredLeft = 0
  /** The indicator pane at a canvas y, for adjusting its own scale (see setPaneScaleProvider). */
  private paneScaleProvider: ((y: number) => PaneScaleHandle | null) | null = null
  /** @internal */ viewInitialised = false
  /** The first view was set before the chart knew its width: fit it on the first resize. */
  /** @internal */ restingFitPending = false

  /** @internal */ layers: LayerEntry[] = []
  /** Subscribers to viewport moves (history backfill, pane sync). */
  /** @internal */ viewListeners = new Set<(range: VisibleRange) => void>()
  /** Paint timestamps within the last second — length is the current FPS. */
  /** @internal */ paintTimes: number[] = []
  /** Price domain of the last paint (visible min/max, incl. padding). */
  /** @internal */ priceLo = 0
  /** @internal */ priceHi = 1
  /** Primary-series bar times (kept for time→index lookup in setVisibleRange). */
  /** @internal */ timesArr: number[] = []
  /** The last frame handed to layers — exposed for coordinate-transform tests. */
  /** @internal */ lastFrame: SurfaceFrame | null = null
  /** @internal */ input: SurfaceInputController
  /** The canvas over the chart that the crosshair and the legend draw on. */
  /** @internal */ readonly overlay = new Overlay()

  constructor(opts: ChartSurfaceOptions = {}) {
    this.theme = opts.theme ?? 'dark'
    this.precision = opts.pricePrecision ?? 2
    this.canvas = document.createElement('canvas')
    this.canvas.style.display = 'block'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    // The chart owns EVERY gesture on its canvas. Without this the browser
    // claims touch drags for scrolling after ~10px (pointercancel, no
    // pointerup) and every touch drag/pan dies mid-gesture.
    this.canvas.style.touchAction = 'none'
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('2D context unavailable')
    this.ctx = ctx
    // The scale's mode buttons show while the pointer is over the scale (when set to).
    const axisHover = (over: boolean): void => {
      if (this.priceAxisHover === over) return
      this.priceAxisHover = over
      if (this.chartSettings.scaleModesButtons === 'hover') this.invalidate()
    }
    // The canvas is the event's target, so where the pointer is on it comes with the event: no layout read.
    this.canvas.addEventListener('pointermove', (event) => {
      axisHover(event.offsetX >= this.width - this.axisWidth)
    })
    this.canvas.addEventListener('pointerleave', () => axisHover(false))
    this.input = new SurfaceInputController(this.canvas, {
      size: () => ({ width: this.width, height: this.height }),
      priceAxisWidth: () => this.axisWidth,
      mainRegion: () => this.computeMainRegion(this.computeContentHeight()),
      paneScaleAt: (y) => this.paneScaleProvider?.(y) ?? null,
      contentPlotHeight: () => this.computeContentHeight(),
      timeScale: () => this.ts,
      priceZoom: () => this.priceZoom,
      setPriceZoom: (zoom) => {
        const next = Math.max(0.08, Math.min(20, zoom))
        // Locked to the bars, stretching the price axis zooms the time axis with it.
        if (this.lockRatio !== null) this.zoomBy(next / this.priceZoom)
        this.priceZoom = next
      },
      priceOffset: () => this.priceOffset,
      setPriceOffset: (offset) => {
        this.priceOffset = Math.max(-20, Math.min(20, offset))
      },
      isPriceAutoScale: () => this.isPriceAuto(),
      isPriceInverted: () => this.priceInverted,
      resetScale: (target) => {
        this.resetScale(target)
        this.emitUserView()
      },
      plotDoubleClick: (x, y) => {
        if (this.plotDoubleClickHandler) this.plotDoubleClickHandler(x, y)
        else this.resetScale('all')
      },
      priceLogControlHit: (x, y) => this.priceLogControlHit(x, y),
      setPriceLogControlHover: (hover) => this.setPriceLogControlHover(hover),
      togglePriceLog: () => {
        this.activatePendingScaleControl()
      },
      topmostLayers: () => this.layerLists().topmost,
      layers: () => this.layerLists().lowest,
      clampView: () => this.clampView(),
      // Every pan, zoom or scroll the user makes ends here (and in resetScale):
      // the one place a user-made view change can be told apart from the view
      // following new data.
      invalidateGeometry: () => {
        this.invalidateGeometry()
        this.emitUserView()
      },
      invalidate: () => this.invalidate(),
      invalidateOverlay: () => this.invalidateOverlay(),
    })
  }

  /** @internal */ userViewListeners = new Set<() => void>()
  /** @internal */ lastUserView = { start: NaN, end: NaN }

  /**
   * Notified when the user moves the time window: pan, zoom, scroll or reset.
   * Not when the view follows new data. Layout sync (time / date range)
   * follows these, so a live tick on one chart never drags the others.
   */
  onUserViewChange(cb: () => void): () => void {
    this.userViewListeners.add(cb)
    return () => {
      this.userViewListeners.delete(cb)
    }
  }

  /** @internal */ emitUserView(): void { emitUserView(this) }

  /** The visible time window, extrapolated past the loaded bars like the time axis. */
  visibleTimeRange(): { from: number; to: number } {
    return { from: this.ts.indexToTime(this.ts.view.start), to: this.ts.indexToTime(this.ts.view.end) }
  }

  /**
   * Shows the time window [from, to], unsnapped and allowed past the loaded
   * bars (unlike setVisibleRange), so two charts on different timeframes can
   * line up. Doesn't count as a user view change.
   */
  setVisibleTimeRange(from: number, to: number): void { setVisibleTimeRange(this, from, to) }

  /** Scrolls so the right edge sits at time `to`, keeping this chart's zoom. Doesn't count as a user view change. */
  scrollToTime(to: number): void { scrollToTime(this, to) }

  // ----- lifecycle ---------------------------------------------------------

  mount(container: HTMLElement): void { mount(this, container) }

  destroy(): void { destroy(this) }

  resize(): void { resize(this) }

  // ----- layers ------------------------------------------------------------

  private layerListCache: LayerLists & { from: LayerEntry[] } | null = null

  /**
   * The layers from the lowest up and from the topmost down (the lists every pointer move walks), and those
   * on the chart's canvas and on the overlay (the lists each paint draws): made once per change.
   */
  /** @internal */ layerLists(): LayerLists {
    const cached = this.layerListCache
    if (cached && cached.from === this.layers) return cached
    const lowest = this.layers.map((entry) => entry.layer)
    this.layerListCache = {
      from: this.layers,
      lowest,
      topmost: [...lowest].reverse(),
      base: this.layers.filter((entry) => !entry.overlay).map((entry) => entry.layer),
      over: this.layers.filter((entry) => entry.overlay).map((entry) => entry.layer),
    }
    return this.layerListCache
  }

  registerLayer(layer: Layer, opts: RegisterOptions): () => void {
    const entry: LayerEntry = { layer, z: opts.z, overlay: opts.overlay === true }
    this.layers.push(entry)
    this.layers.sort((a, b) => a.z - b.z)
    this.layerListCache = null
    this.invalidateGeometry()
    return () => {
      const i = this.layers.indexOf(entry)
      if (i < 0) return
      this.layers.splice(i, 1)
      this.layerListCache = null
      this.input.releaseLayer(layer)
      this.invalidateGeometry()
    }
  }

  setTheme(theme: Theme): void {
    this.theme = theme
    this.invalidate()
  }

  /** The chart's settings, pushed in by whoever owns them: the surface never
   *  reads them from anywhere of its own accord. */
  setChartSettings(settings: ChartSettings): void {
    this.chartSettings = settings
    this.invalidateGeometry()
  }

  // null: unknown (breaks on the chart's zone)
  setExchangeZone(zone: string | null, sessionStart = 0): void {
    if (this.exchangeZone === (zone ?? UTC_ZONE) && this.exchangeKnown === (zone !== null) && this.sessionStart === sessionStart) return
    this.exchangeZone = zone ?? UTC_ZONE
    this.exchangeKnown = zone !== null
    this.sessionStart = sessionStart
    this.invalidate()
  }

  /** @internal */
  sessionClock(): { clock: ZoneClock; start: number } {
    return { clock: this.exchangeKnown ? this.exchangeClock() : this.timeStyle().clock, start: this.sessionStart }
  }

  /** How this chart writes times: its settings' zone, clock and date format. */
  timeStyle(): TimeStyle {
    const cached = this.timeStyleCache
    if (cached && cached.settings === this.chartSettings && cached.zone === this.exchangeZone) return cached.style
    const s = this.chartSettings
    const style: TimeStyle = { clock: settingClock(s.timezone, this.exchangeZone), hour12: s.hour12, dayOfWeek: s.dayOfWeek, dateFormat: s.dateFormat }
    this.timeStyleCache = { settings: s, zone: this.exchangeZone, style }
    return style
  }

  /** The exchange's own clock: where its sessions (days) begin. */
  /** @internal */ exchangeClock() {
    return settingClock('exchange', this.exchangeZone)
  }

  /** Where text on the chart's left starts (clear of the drawing toolbar), for the watermark's left corners. */
  setWatermarkInset(px: number): void {
    if (px === this.watermarkInset) return
    this.watermarkInset = px
    this.invalidate()
  }

  /** How much of the plot's left edge the drawing toolbar covers, so Percent and Indexed
   *  start from the first bar seen right of it, not one hidden under it. */
  setCoveredLeft(px: number): void {
    const next = Number.isFinite(px) && px > 0 ? px : 0
    if (next === this.coveredLeft) return
    this.coveredLeft = next
    this.invalidate()
  }

  /** What the chart shows, for its symbol watermark (drawn when chart settings turn it on). */
  setWatermarkInfo(info: WatermarkInfo): void {
    this.watermarkInfo = { ...info }
    this.invalidate()
  }

  setPrecision(p: number): void {
    this.precision = p
    this.invalidate()
  }

  getPrecision(): number {
    return this.precision
  }

  /** Where the price chart goes among the indicator panes, for a given
   *  content height (the indicator layer lays the panes out). Null: everywhere. */
  setMainRegion(provider: ((contentHeight: number) => MainRegion) | null): void {
    this.mainRegionProvider = provider
    this.invalidateGeometry()
  }

  /** Where to find an indicator pane's own scale at a canvas y: its axis can
   *  then be dragged, double-clicked and its values moved, as the price chart's. */
  setPaneScaleProvider(provider: ((y: number) => PaneScaleHandle | null) | null): void {
    this.paneScaleProvider = provider
  }

  /** The panes' layout changed (added, moved, resized): lay the chart out again. */
  invalidateLayout(): void {
    this.invalidateGeometry()
  }

  /**
   * Hint the bar interval (ms) for a series too short to infer it (a single
   * candle keeps the 60s default otherwise, mislabelling daily/weekly charts).
   * A 2+ bar series overrides this with the measured min positive delta.
   */
  setIntervalHint(ms: number): void {
    if (Number.isFinite(ms) && ms > 0 && this.timesArr.length < 2) {
      this.ts.intervalMs = ms
      this.invalidateGeometry()
    }
  }

  /**
   * Feed the primary series' bar times (the candle layer calls this when its
   * data changes) so the time scale can map index↔time↔x and clamp the viewport.
   *
   * Viewport policy when bars are appended (a new live bar): the chart OWNS the
   * user's zoom and pan across data updates — the host never has to restore them.
   *   - If the view was anchored to the realtime (right) edge, we translate it by
   *     the number of new bars so it keeps FOLLOWING at the same zoom.
   *   - If the user has scrolled back into history, the view is left exactly where
   *     it is — new bars append off-screen to the right; zoom and pan are untouched.
   *   - If bars are PREPENDED (scroll-left history backfill), every existing bar
   *     slides right in index space, so the viewport slides with them by the same
   *     count — otherwise arriving history would yank the chart backwards in time
   *     under the user's cursor.
   */
  setTimes(times: number[]): void { setTimes(this, times) }

  /**
   * Notified whenever the visible bar window moves (pan, zoom, or new data).
   * The chart pane uses this to page in older history as the left edge nears
   * bar 0. Returns an unsubscribe function.
   */
  onViewChange(cb: (range: VisibleRange) => void): () => void {
    this.viewListeners.add(cb)
    return () => {
      this.viewListeners.delete(cb)
    }
  }

  /**
   * The visible window in bar-index space. `start` can be negative once the user
   * pans past the oldest loaded bar, which is exactly the state that should pull
   * more history in.
   */
  visibleRange(): VisibleRange {
    return { start: this.ts.view.start, end: this.ts.view.end, count: this.ts.count }
  }

  /** Hard-reset all data-derived geometry for a new instrument generation. */
  resetDataView(): void {
    this.ts = new TimeScale()
    this.timesArr = []
    this.viewInitialised = false
    this.priceZoom = 1
    this.priceOffset = 0
    this.priceLo = 0
    this.priceHi = 1
    this.lastFrame = null
    this.invalidateGeometry()
  }

  /** The data-derived state as it stands, to put back with restoreDataState() if a swap of market fails part-way. */
  captureDataState(): SurfaceDataState {
    return {
      ts: this.ts,
      timesArr: this.timesArr,
      viewInitialised: this.viewInitialised,
      priceZoom: this.priceZoom,
      priceOffset: this.priceOffset,
      priceMode: this.priceMode,
      priceLo: this.priceLo,
      priceHi: this.priceHi,
      lastFrame: this.lastFrame,
      precision: this.precision,
    }
  }

  /** Restore an exact pre-transaction surface state after an internal failure. */
  restoreDataState(snapshot: SurfaceDataState): void {
    this.ts = snapshot.ts
    this.timesArr = snapshot.timesArr
    this.viewInitialised = snapshot.viewInitialised
    this.priceZoom = snapshot.priceZoom
    this.priceOffset = snapshot.priceOffset
    this.priceMode = snapshot.priceMode
    this.priceLo = snapshot.priceLo
    this.priceHi = snapshot.priceHi
    this.lastFrame = snapshot.lastFrame
    this.precision = snapshot.precision
    this.invalidateGeometry()
  }

  /** Set the visible window by time (public consumer API). Snaps to bar indices. */
  setVisibleRange(fromTime: number, toTime: number): void { setVisibleRange(this, fromTime, toTime) }

  /** Retire layer hit geometry synchronously, then schedule one coalesced paint. */
  invalidateGeometry(): void {
    for (const entry of this.layers) entry.layer.invalidateInteractions?.()
    if (!this.destroyed && this.viewListeners.size > 0) {
      const range = this.visibleRange()
      for (const listener of this.viewListeners) listener(range)
    }
    this.invalidate()
  }

  /**
   * Repaint only the overlay (the crosshair and the legend), on the frame of the last full paint. A full paint
   * waiting draws the overlay too, so this asks for nothing then.
   */
  invalidateOverlay(): void {
    if (this.dirty || this.destroyed) return
    if (!this.onScreen) {
      this.missedPaint = true
      return
    }
    this.overlay.request(() => {
      if (this.dirty || this.destroyed) return
      this.paintTimes.push(performance.now())
      paintOverlay(this, this.layerLists().over)
    })
  }

  /** @internal The chart and its overlay as one canvas, for a picture of it. */
  pictureCanvas(): HTMLCanvasElement {
    return composite(this)
  }

  invalidate(): void {
    if (this.dirty || this.destroyed) return
    if (!this.onScreen) {
      this.missedPaint = true
      return
    }
    this.dirty = true
    this.raf = requestAnimationFrame(() => {
      this.dirty = false
      this.paint()
    })
  }

  /** Paints at once, in place of the frame that was waiting (after a resize cleared the canvas). */
  /** @internal */ paintNow(): void {
    if (this.destroyed || !this.onScreen) return
    if (this.dirty) {
      cancelAnimationFrame(this.raf)
      this.dirty = false
    }
    this.paint()
  }

  /** The chart came on screen or left it. Coming back paints what was missed, once. */
  /**
   * Paints at once, on screen or off, whatever frame was waiting: the canvas as the chart is now, for a picture of
   * it. A paint that moved the axis tags asks for another (the labels beside them); those are done here too.
   */
  /** @internal */ paintForPicture(): void {
    if (this.destroyed) return
    for (let pass = 0; pass < 3; pass++) {
      if (this.dirty) {
        cancelAnimationFrame(this.raf)
        this.dirty = false
      }
      this.missedPaint = false
      this.paint()
      if (!this.dirty && !this.missedPaint) break
    }
  }

  /** @internal */ setOnScreen(onScreen: boolean): void {
    if (this.onScreen === onScreen) return
    this.onScreen = onScreen
    if (!onScreen || !this.missedPaint) return
    this.missedPaint = false
    this.invalidate()
  }

  // ----- viewport ----------------------------------------------------------

  /** @internal */ clampView(): void { clampView(this) }

  /** @internal */ resetScale(target: 'price' | 'time' | 'all'): void { resetScale(this, target) }

  /** @internal */ buildPriceScale(plotTop: number, plotHeight: number): PriceScale { return buildPriceScale(this, plotTop, plotHeight) }

  /** @internal */ computeContentHeight(): number {
    return Math.max(0, this.height - this.timeAxisHeight())
  }

  /** @internal */ computeMainRegion(contentHeight: number): MainRegion {
    const region = this.mainRegionProvider?.(contentHeight)
    if (!region) return { top: 0, height: contentHeight }
    const top = Math.max(0, Math.min(contentHeight, region.top))
    return { top, height: Math.max(0, Math.min(contentHeight - top, region.height)) }
  }

  /** What a double-click on the chart itself does; until set, it resets both axes. */
  onPlotDoubleClick(handler: ((x: number, y: number) => void) | null): void {
    this.plotDoubleClickHandler = handler
  }

  /** @internal */ scaleControlRects(): Array<{ id: ScaleControlId; x: number; y: number; width: number; height: number }> { return scaleControlRects(this) }

  /** The price axis's buttons, left to right: 'auto' (fit the bars again), 'log', 'percent'. */
  setScaleButtons(buttons: readonly ScaleControlId[]): void { setScaleButtons(this, buttons) }

  /** The buttons' top: always the foot of the price axis, so they stay put
   *  while the live price tag moves past (they're drawn over it); null when
   *  the price chart is too short to hold them. */
  /** @internal */ logControlY(top: number, height: number): number | null {
    if (height < 30) return null
    return top + height - 30
  }

  private priceLogControlHit(x: number, y: number): boolean { return priceLogControlHit(this, x, y) }

  private activatePendingScaleControl(): void { activatePendingScaleControl(this) }

  /** @internal */ scaleModeListeners = new Set<(scale: SavedPriceScale) => void>()

  /** Notified when the price scale's mode, invert, Auto, ratio lock or fit
   *  changes: the chart keeps them with its other settings. */
  onPriceScaleModeChange(cb: (scale: SavedPriceScale) => void): () => void {
    this.scaleModeListeners.add(cb)
    return () => {
      this.scaleModeListeners.delete(cb)
    }
  }

  /** @internal */ emitScaleMode(): void { emitScaleMode(this) }

  /** The price scale as the chart keeps it: only what differs from the defaults. */
  savedPriceScale(): SavedPriceScale { return savedPriceScale(this) }

  /** Puts back a kept price scale. */
  restorePriceScale(saved: SavedPriceScale | undefined): void { restorePriceScale(this, saved) }

  setPriceMode(mode: PriceMode): void { setPriceMode(this, mode) }

  setPriceLog(on: boolean): void { setPriceLog(this, on) }

  setPriceInverted(on: boolean): void { setPriceInverted(this, on) }

  /** Auto: the scale fits the bars on screen (and the ratio lock is off); off, it holds the range shown now. */
  setPriceAuto(on: boolean): void { setPriceAuto(this, on) }

  /** Auto off: the range shown now is held, with no stretch or ratio lock on top. */
  /** @internal */ holdPriceRange(): void { holdPriceRange(this) }

  /** Lock price to bar ratio: on, the price a bar's width spans now is kept
   *  as the time scale zooms (Auto goes off); off, the scale stays as it is. */
  setLockRatio(on: boolean): void { setLockRatio(this, on) }

  /** How much price one bar's width spans on screen now (price per pixel × pixels per bar). */
  currentPriceToBarRatio(): number | null { return currentPriceToBarRatio(this) }

  /** Scale price chart only: indicators on the price chart leave its fit to the bars. */
  setMainSeriesOnly(on: boolean): void { setMainSeriesOnly(this, on) }

  /** Another market: Auto again, and no ratio lock (both were in the old prices). */
  releasePriceRange(): void { releasePriceRange(this) }

  /** @internal */ isPriceAuto(): boolean { return isPriceAuto(this) }

  /** The time window to keep across a reload: its width in bars, and how far
   *  its right edge sits past the newest bar (negative: scrolled back). */
  savedView(): { bars: number; offset: number } | null { return savedView(this) }

  /** Puts back a window from savedView(), against the bars loaded now. */
  restoreView(view: { bars: number; offset: number }): void { restoreView(this, view) }

  private setPriceLogControlHover(hover: boolean): void { setPriceLogControlHover(this, hover) }

  // ----- paint -------------------------------------------------------------

  /** Which axis strip (if any) sits under canvas-local (x, y). */
  axisRegionAt(x: number, y: number): 'price' | 'time' | null {
    const plotWidth = Math.max(0, this.width - this.axisWidth)
    const contentHeight = this.computeContentHeight()
    const main = this.computeMainRegion(contentHeight)
    if (x >= plotWidth && x <= this.width && y >= main.top && y < main.top + main.height) return 'price'
    if (y >= contentHeight && y <= this.height && x >= 0 && x < plotWidth) return 'time'
    return null
  }

  getPriceScaleState(): PriceScaleState { return getPriceScaleState(this) }

  /** Reposition the time view's left edge, preserving the current range. */
  setTimeViewStart(start: number): void { setTimeViewStart(this, start) }

  /** Minimum price range the auto-fit must keep covering (after a series is cut short at its end), or null. */
  setPriceFitFloor(range: { min: number; max: number } | null): void {
    this.priceFitFloor = range && range.max > range.min ? { ...range } : null
    this.invalidateGeometry()
  }

  setPricePercent(on: boolean): void { setPricePercent(this, on) }

  resetPriceScale(): void { resetPriceScale(this) }

  /** Visible price band of the last paint (lowest/highest on-screen price). */
  getVisiblePriceRange(): { min: number; max: number } {
    return { min: this.priceLo, max: this.priceHi }
  }

  /** Price at a plot-relative y (main pane only); null outside or unpainted. */
  priceAtY(y: number): number | null { return priceAtY(this, y) }

  /** The last frame's converters (priceToY / timeToX / …) — for transform tests. */
  getFrame(): SurfaceFrame | null {
    return this.lastFrame
  }

  /** Zooms the time axis by `factor` (> 1 out, < 1 in), keeping the right
   *  edge put like every zoom gesture; the chart's zoom buttons use it. */
  zoomBy(factor: number): void { zoomBy(this, factor) }

  /** Scrolls the time axis by `fraction` of the visible width (< 0 back in time). */
  panBy(fraction: number): void { panBy(this, fraction) }

  /** The bar holding `time` in the middle of the chart, at the zoom it has (Go to). */
  centerOnTime(time: number): void { centerOnTime(this, time) }

  /** From the bar holding `from` to the one holding `to`, or with `to` null
   *  to the latest bar with the right margin after it (the range buttons and
   *  Go to's custom range). A view change of the user's: it's kept. */
  showWindow(from: number, to: number | null): void { showWindow(this, from, to) }

  /** Go to's mark on the time axis: the bar holding `time`, red when `short`
   *  (history ran out before it); null clears it, and so does a scroll or zoom. */
  setTimeMark(mark: { time: number; short: boolean } | null): void {
    this.timeMark = mark
    this.invalidate()
  }

  /** Scrolls the time axis by whole bars (< 0 back in time): the arrow keys. */
  panBars(bars: number): void { panBars(this, bars) }

  /** The first bar loaded at the left edge, or the latest at the right with
   *  the right margin after it (Alt+Shift+← and →), at the zoom the chart has. */
  scrollToEdge(edge: 'first' | 'last'): void { scrollToEdge(this, edge) }

  /** Both axes back to their defaults: the newest bars at the default zoom, price auto-fit. */
  resetView(): void { resetView(this) }

  /** Programmatically pan the viewport by `bars` (for tests / host controls). */
  nudgeView(bars: number): void { nudgeView(this, bars) }

  /** Fit the newest part of the series to a chart-type-appropriate bar density. */
  /** How many bars the chart shows at rest (its first view, and a reset):
   *  160, except on a chart narrower than 500px (a small screen), which gets about
   *  6px a bar (~55 bars): 160 there would be 2px each, the candles a grey blur. */
  restingBarCount(): number { return restingBarCount(this) }

  fitRecentBars(count: number): void { fitRecentBars(this, count) }

  /** Live render stats for a perf readout: FPS + how many bars are on screen. */
  getStats(): { fps: number; visibleBars: number; totalBars: number } { return getStats(this) }

  /** The price axis: 64px, wider when its labels need it (a coin at
   *  0.00001234, a price in the millions), so no digit is cut off. It widens
   *  at once and narrows only once clearly too wide, so it holds still as the
   *  price moves. */
  /** @internal */ axisWidth = PRICE_AXIS_W

  /** The time axis's height: taller for bigger scale text. */
  timeAxisHeight(): number {
    return timeAxisHeight(this.chartSettings.scaleTextSize)
  }

  /** The price axis's width now. */
  priceAxisWidth(): number {
    return this.axisWidth
  }

  /** The price chart's band on the canvas, px: above the time axis, without the indicator panes. */
  mainRegion(): MainRegion {
    return this.computeMainRegion(this.computeContentHeight())
  }

  /** @internal */ updateAxisWidth(): void { updateAxisWidth(this) }

  private paint(): void { paint(this) }

  /** While a snapshot is taken: the axis's buttons mean nothing in a still. */
  /** @internal */ scaleControlsHidden = false

  setScaleControlsHidden(hidden: boolean): void {
    if (this.scaleControlsHidden === hidden) return
    this.scaleControlsHidden = hidden
    this.invalidate()
  }

  /** A line at each bar on screen that opens a new day on the exchange's clock. */
  /** @internal */ drawSessionBreaks(ctx: CanvasRenderingContext2D, colour: string, plotWidth: number, contentHeight: number): void { drawSessionBreaks(this, ctx, colour, plotWidth, contentHeight) }

  /** The scale's mode buttons show: always, never, or while the pointer is on the scale. */
  /** @internal */ scaleButtonsShown(): boolean { return scaleButtonsShown(this) }

  /** @internal */ drawPriceLogControl(ctx: CanvasRenderingContext2D, colors: ChartColors): void { drawPriceLogControl(this, ctx, colors) }

  /** @internal */ drawAxisLabels(
    colors: ChartColors,
    plotWidth: number,
    plotTop: number,
    plotHeight: number,
    contentHeight: number,
    priceTicks: number[],
    timeTicks: ReturnType<typeof computeTimeTicks>,
    scale: PriceScale,
    percentBaseline: number | null,
    time: TimeStyle,
  ): void {
    drawAxisLabels(this, colors, plotWidth, plotTop, plotHeight, contentHeight, priceTicks, timeTicks, scale, percentBaseline, time)
  }

  /** Go to's mark as drawn now, for tests. */
  getTimeMark(): { time: number; short: boolean } | null {
    return this.timeMark ? { ...this.timeMark } : null
  }

  /** @internal */ makeFrame(
    plotWidth: number,
    plotTop: number,
    plotHeight: number,
    contentHeight: number,
    scale: PriceScale,
    colors: ChartColors,
    percentBaseline: number | null,
    time: TimeStyle,
  ): SurfaceFrame {
    return makeFrame(this, plotWidth, plotTop, plotHeight, contentHeight, scale, colors, percentBaseline, time)
  }

}
