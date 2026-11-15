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
import { drawGridColumns, drawGridRows } from '../../chart/grid'
import { drawWatermark, watermarkLines, type WatermarkInfo } from '../../chart/watermark'
import { FONT_FAMILY, DEFAULT_CHART_SETTINGS, dashPattern, resolvedColors, scaleFont, timeAxisHeight, type ChartColors, type ChartSettings } from '../../chart/themes'
import { UTC_ZONE, settingClock } from '../../chart/timezones'
import type { SavedPriceScale } from '../../chart/price-scale-state'
import { isDarkTheme, type Theme } from '../../core/types'
import { reject } from '../../core/validate'
import {
  TimeScale,
  PriceScale,
  formatPrice,
  computeTimeTicks,
  formatTimeTickLabel,
  formatPercentChange,
  formatIndexed,
  indexedTicks,
  percentTicks,
  type PriceMode,
  type TimeStyle,
} from '../../chart/scales'
import type { Layer, MainRegion, PaneScaleHandle, RegisterOptions, SurfaceFrame } from '../types'
import { SurfaceInputController } from '../input-controller'
import { PRICE_AXIS_W } from '../layout'
import { MIN_VISIBLE_BARS, clampRange, edgeView, maxVisibleBars, rightAnchoredView } from '../zoom'
import { viewShiftFor } from '../view-shift'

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
  private container: HTMLElement | null = null
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private ro: ResizeObserver | null = null
  private raf = 0
  private dirty = false
  private destroyed = false

  private width = 0
  private height = 0
  private dpr = 1

  private theme: Theme
  private chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS
  /** The zone of the exchange the chart's market trades on (Chart settings' Exchange). */
  private exchangeZone = UTC_ZONE
  private timeStyleCache: { settings: ChartSettings; zone: string; style: TimeStyle } | null = null
  /** The pointer is over the price scale: its mode buttons show when they show on hover. */
  private priceAxisHover = false
  private precision: number
  private ts = new TimeScale()
  /** Manual vertical zoom/offset applied on top of the auto-fit (1 = fit). */
  private priceZoom = 1
  private priceOffset = 0
  /** Regular, Percent, Indexed to 100 or Log (the price axis's menu). */
  private priceMode: PriceMode = 'regular'
  /** Invert scale: higher prices lower down. */
  private priceInverted = false
  /** Auto unticked: the price range held where it was, whatever the bars do. */
  private priceFrozen: { min: number; max: number } | null = null
  /** Lock price to bar ratio: the price one bar's width spans, kept as the time scale zooms. */
  private lockRatio: number | null = null
  /** Go to's mark on the time axis: the bar it went to; `short`: history ran out first. */
  private timeMark: { time: number; short: boolean } | null = null
  /** The price held at the middle of the chart while the ratio is locked (null: the bars' middle, at the next paint). */
  private lockMid: number | null = null
  /** Scale price chart only: the series alone fits the scale, not indicators on it. */
  private mainSeriesOnly = false
  /** The price scale of the last paint. */
  private lastPriceScale: PriceScale | null = null
  private priceLogControlHover = false
  private priceFitFloor: { min: number; max: number } | null = null
  private hoveredScaleControl: ScaleControlId | null = null
  /** The price axis's buttons, left to right. */
  private scaleButtons: ScaleControlId[] = ['auto', 'log']
  private shownScaleHover: ScaleControlId | null = null
  private pendingScaleControl: ScaleControlId | null = null
  private plotDoubleClickHandler: ((x: number, y: number) => void) | null = null
  /** Where the price chart sits in the content height, among the indicator
   *  panes (see setMainRegion); until set, it has all of it. */
  private mainRegionProvider: ((contentHeight: number) => MainRegion) | null = null
  private watermarkInfo: WatermarkInfo = { symbol: '', interval: '', description: '', exchange: '' }
  private watermarkInset = 0
  /** How much of the plot's left edge the drawing toolbar covers (px): bars under it aren't seen. */
  private coveredLeft = 0
  /** The indicator pane at a canvas y, for adjusting its own scale (see setPaneScaleProvider). */
  private paneScaleProvider: ((y: number) => PaneScaleHandle | null) | null = null
  private viewInitialised = false
  /** The first view was set before the chart knew its width: fit it on the first resize. */
  private restingFitPending = false

  private layers: LayerEntry[] = []
  /** Subscribers to viewport moves (history backfill, pane sync). */
  private viewListeners = new Set<(range: VisibleRange) => void>()
  /** Paint timestamps within the last second — length is the current FPS. */
  private paintTimes: number[] = []
  /** Price domain of the last paint (visible min/max, incl. padding). */
  private priceLo = 0
  private priceHi = 1
  /** Primary-series bar times (kept for time→index lookup in setVisibleRange). */
  private timesArr: number[] = []
  /** The last frame handed to layers — exposed for coordinate-transform tests. */
  private lastFrame: SurfaceFrame | null = null
  private input: SurfaceInputController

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
    this.canvas.addEventListener('pointermove', (event) => {
      const x = event.clientX - this.canvas.getBoundingClientRect().left
      axisHover(x >= this.width - this.axisWidth)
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
      topmostLayers: () => [...this.layers].reverse().map((entry) => entry.layer),
      layers: () => this.layers.map((entry) => entry.layer),
      clampView: () => this.clampView(),
      // Every pan, zoom or scroll the user makes ends here (and in resetScale):
      // the one place a user-made view change can be told apart from the view
      // following new data.
      invalidateGeometry: () => {
        this.invalidateGeometry()
        this.emitUserView()
      },
      invalidate: () => this.invalidate(),
    })
  }

  private userViewListeners = new Set<() => void>()
  private lastUserView = { start: NaN, end: NaN }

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

  private emitUserView(): void {
    const { start, end } = this.ts.view
    // Price-axis drags also land here; only a moved time window counts.
    if (start === this.lastUserView.start && end === this.lastUserView.end) return
    this.lastUserView = { start, end }
    // Go to's mark is for the view it went to.
    if (this.timeMark) {
      this.timeMark = null
      this.invalidate()
    }
    for (const listener of this.userViewListeners) listener()
  }

  /** The visible time window, extrapolated past the loaded bars like the time axis. */
  visibleTimeRange(): { from: number; to: number } {
    return { from: this.ts.indexToTime(this.ts.view.start), to: this.ts.indexToTime(this.ts.view.end) }
  }

  /**
   * Shows the time window [from, to], unsnapped and allowed past the loaded
   * bars (unlike setVisibleRange), so two charts on different timeframes can
   * line up. Doesn't count as a user view change.
   */
  setVisibleTimeRange(from: number, to: number): void {
    if (this.ts.count === 0 || !(to > from)) return
    this.ts.view = { start: this.ts.timeToIndex(from), end: this.ts.timeToIndex(to) }
    this.clampView()
    this.lastUserView = { start: this.ts.view.start, end: this.ts.view.end }
    this.invalidateGeometry()
  }

  /** Scrolls so the right edge sits at time `to`, keeping this chart's zoom. Doesn't count as a user view change. */
  scrollToTime(to: number): void {
    if (this.ts.count === 0) return
    const width = this.ts.view.end - this.ts.view.start
    const end = this.ts.timeToIndex(to)
    this.ts.view = { start: end - width, end }
    this.clampView()
    this.lastUserView = { start: this.ts.view.start, end: this.ts.view.end }
    this.invalidateGeometry()
  }

  // ----- lifecycle ---------------------------------------------------------

  mount(container: HTMLElement): void {
    if (this.destroyed) {
      reject('mount ignored — this chart was destroyed; create a new instance')
      return
    }
    // Stage a remount so a DOM/observer failure cannot detach a previously
    // healthy surface or leave its resize observer disconnected.
    const previousContainer = this.container
    const previousParent = this.canvas.parentElement
    const previousObserver = this.ro
    let nextObserver: ResizeObserver | null = null
    try {
      container.appendChild(this.canvas)
      nextObserver = new ResizeObserver(() => this.resize())
      nextObserver.observe(container)
      this.input.attach()
      this.container = container
      this.ro = nextObserver
      this.resize()
      previousObserver?.disconnect()
    } catch (error) {
      nextObserver?.disconnect()
      this.container = previousContainer
      this.ro = previousObserver
      try { previousParent?.appendChild(this.canvas) } catch { /* retain fail-closed state */ }
      if (previousContainer === null) this.input.destroy()
      throw error
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
    this.ro = null
    this.input.destroy()
    for (const e of this.layers) e.layer.destroy?.()
    this.layers = []
    this.viewListeners.clear()
    this.scaleModeListeners.clear()
    this.userViewListeners.clear()
    this.canvas.remove()
    this.container = null
    this.canvas.width = 0
    this.canvas.height = 0
    this.width = 0
    this.height = 0
    this.dirty = false
    this.paintTimes = []
    this.ts = new TimeScale()
    this.timesArr = []
    this.viewInitialised = false
    this.priceZoom = 1
    this.priceOffset = 0
    this.priceMode = 'regular'
    this.priceLogControlHover = false
    this.priceLo = 0
    this.priceHi = 1
    this.lastFrame = null
  }

  resize(): void {
    if (!this.container || this.destroyed) return
    const r = this.container.getBoundingClientRect()
    this.dpr = window.devicePixelRatio || 1
    this.width = Math.max(0, Math.round(r.width))
    this.height = Math.max(0, Math.round(r.height))
    this.canvas.width = Math.round(this.width * this.dpr)
    this.canvas.height = Math.round(this.height * this.dpr)
    // A narrower chart may draw fewer bars (zoom.ts).
    this.ts.plotWidth = Math.max(0, this.width - this.axisWidth)
    if (this.restingFitPending && this.width > 0 && this.ts.count > 0) {
      this.restingFitPending = false
      const visible = Math.min(this.restingBarCount(), this.ts.count)
      this.ts.view = { start: this.ts.count - visible, end: this.ts.count + this.chartSettings.marginRight }
    }
    this.clampView()
    this.invalidateGeometry()
  }

  // ----- layers ------------------------------------------------------------

  registerLayer(layer: Layer, opts: RegisterOptions): () => void {
    const entry: LayerEntry = { layer, z: opts.z }
    this.layers.push(entry)
    this.layers.sort((a, b) => a.z - b.z)
    this.invalidateGeometry()
    return () => {
      const i = this.layers.indexOf(entry)
      if (i < 0) return
      this.layers.splice(i, 1)
      this.input.releaseLayer(layer)
      this.invalidateGeometry()
    }
  }

  setTheme(theme: Theme): void {
    this.theme = theme
    this.invalidate()
  }

  /** Explicit settings push from the composition root — engine never reads a
   *  global settings singleton itself (see ../chart-settings-store.ts). */
  setChartSettings(settings: ChartSettings): void {
    this.chartSettings = settings
    this.invalidateGeometry()
  }

  /** The zone of the exchange the chart's market trades on. */
  setExchangeZone(zone: string): void {
    if (this.exchangeZone === zone) return
    this.exchangeZone = zone
    this.invalidate()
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
  private exchangeClock() {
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
  setTimes(times: number[]): void {
    const prevCount = this.ts.count
    const prevView = this.ts.view
    const prevTimes = this.timesArr
    // Anchored to realtime iff the view is pinned NEAR the leading edge — not
    // merely past it. After a replay cut the view can sit hundreds of slots
    // beyond the new tail; sliding on every appended bar would make the chart
    // wander until playback caught up.
    const wasFollowing = this.viewInitialised
      && prevView.end >= prevCount
      && prevView.end - prevCount <= 12

    this.timesArr = times
    this.ts.setTimes(times)

    if (!this.viewInitialised && times.length > 0) {
      this.restingFitPending = this.width === 0
      const visible = Math.min(this.restingBarCount(), times.length)
      this.ts.view = { start: times.length - visible, end: times.length + this.chartSettings.marginRight }
      this.viewInitialised = true
    } else {
      // slide the window by the bars added ahead or dropped from the front, and by the new-bar count when following — preserves range (zoom) exactly
      const { shift } = viewShiftFor(prevTimes, times, wasFollowing)
      if (shift !== 0) {
        this.ts.view = { start: prevView.start + shift, end: prevView.end + shift }
      }
      this.clampView()
    }
    this.invalidateGeometry()
  }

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

  /** Transaction snapshot used only by the strict facade during context swaps. */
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
  setVisibleRange(fromTime: number, toTime: number): void {
    const t = this.timesArr
    if (t.length === 0) return
    const idxOf = (time: number): number => {
      if (time <= t[0]) return 0
      if (time >= t[t.length - 1]) return t.length - 1
      let lo = 0
      let hi = t.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (t[mid] < time) lo = mid + 1
        else hi = mid
      }
      return lo
    }
    const a = idxOf(Math.min(fromTime, toTime))
    const b = idxOf(Math.max(fromTime, toTime))
    this.ts.view = { start: a, end: Math.max(a + 4, b) }
    this.clampView()
    this.invalidateGeometry()
  }

  /** Retire layer hit geometry synchronously, then schedule one coalesced paint. */
  invalidateGeometry(): void {
    for (const entry of this.layers) entry.layer.invalidateInteractions?.()
    if (!this.destroyed && this.viewListeners.size > 0) {
      const range = this.visibleRange()
      for (const listener of this.viewListeners) listener(range)
    }
    this.invalidate()
  }

  invalidate(): void {
    if (this.dirty || this.destroyed) return
    this.dirty = true
    this.raf = requestAnimationFrame(() => {
      this.dirty = false
      this.paint()
    })
  }

  // ----- viewport ----------------------------------------------------------

  private clampView(): void {
    const n = this.ts.count
    if (n === 0) return
    // The gestures also bound zoom-out by the bar count (count + 60); that
    // bound isn't applied here, or a shrinking count (replay cut) would force a
    // zoom jump. The width cap is, so no view (fit, sync, timeframe change)
    // shows more bars than the chart can draw; it keeps the right edge.
    const range = Math.max(MIN_VISIBLE_BARS, Math.min(maxVisibleBars(this.ts.plotWidth), this.ts.range))
    let start = range < this.ts.range ? this.ts.view.end - range : this.ts.view.start
    // keep at least a few bars on screen
    start = Math.min(start, n - 4)
    start = Math.max(start, -range + 4)
    this.ts.view = { start, end: start + range }
  }

  private resetScale(target: 'price' | 'time' | 'all'): void {
    if (target === 'price' || target === 'all') {
      this.priceZoom = 1
      this.priceOffset = 0
      this.priceFitFloor = null
      // Back to fitting the bars (Auto), as a reset of the price axis is.
      if (this.priceFrozen || this.lockRatio !== null) {
        this.priceFrozen = null
        this.lockRatio = null
        this.lockMid = null
        this.emitScaleMode()
      }
    }
    if ((target === 'time' || target === 'all') && this.ts.count > 0) {
      const visible = Math.min(this.restingBarCount(), this.ts.count)
      this.ts.view = { start: this.ts.count - visible, end: this.ts.count + this.chartSettings.marginRight }
      this.clampView()
    }
  }

  private buildPriceScale(plotTop: number, plotHeight: number): PriceScale {
    // Union the extents every layer reports for the visible window (candles
    // drive this), with the chart settings' margins above and below.
    const n = this.ts.count
    const from = Math.max(0, Math.floor(this.ts.view.start))
    const to = Math.min(Math.max(0, n - 1), Math.ceil(this.ts.view.end))
    let min = Infinity
    let max = -Infinity
    for (const e of this.layers) {
      // Scale price chart only: indicators on the price chart don't stretch it.
      if (this.mainSeriesOnly && e.layer.overlayExtents) continue
      const ext = e.layer.priceExtents?.(from, to)
      if (!ext) continue
      if (ext.min < min) min = ext.min
      if (ext.max > max) max = ext.max
    }
    if (!isFinite(min) || !isFinite(max) || max <= min) {
      min = 0
      max = 1
    }
    const log = this.priceMode === 'log'
    // Auto unticked: the range held, stretched and moved by hand from there.
    if (this.priceFrozen && (!log || this.priceFrozen.min > 0)) {
      const frozen = this.priceFrozen
      if (log) {
        const lo = Math.log(frozen.min)
        const hi = Math.log(frozen.max)
        const mid = (lo + hi) / 2 + this.priceOffset * (hi - lo)
        const half = ((hi - lo) / 2) * this.priceZoom
        return new PriceScale(plotTop, plotHeight, Math.exp(mid - half), Math.exp(mid + half), true, this.priceInverted)
      }
      const mid = (frozen.min + frozen.max) / 2 + this.priceOffset * (frozen.max - frozen.min)
      const half = ((frozen.max - frozen.min) / 2) * this.priceZoom
      return new PriceScale(plotTop, plotHeight, mid - half, mid + half, false, this.priceInverted)
    }
    // Lock price to bar ratio: the height spans as many price units per bar
    // as when it was locked, around the price held at the middle.
    if (this.lockRatio !== null && !log && plotHeight > 0) {
      const spacing = this.ts.barSpacing()
      if (spacing > 0) {
        const span = (this.lockRatio * plotHeight) / spacing
        if (this.lockMid === null) this.lockMid = (min + max) / 2
        // A drag moves the bars with the pointer: the pan counts in the stretch, which the lock leaves to the time axis.
        const mid = this.lockMid + (this.priceOffset / this.priceZoom) * span
        return new PriceScale(plotTop, plotHeight, mid - span / 2, mid + span / 2, false, this.priceInverted)
      }
    }
    // The margins above and below the bars, in shares of the chart's height.
    const top = this.chartSettings.marginTop / 100
    const bottom = this.chartSettings.marginBottom / 100
    const fill = Math.max(0.1, 1 - top - bottom)
    if (log && min > 0) {
      let logMin = Math.log(min)
      let logMax = Math.log(max)
      const span = (logMax - logMin) / fill
      logMin -= span * bottom
      logMax += span * top
      // Replay fit floor is a final (already padded) band — union it after
      // padding so re-fitting reproduces it exactly. See the linear branch.
      if (this.priceFitFloor !== null && this.priceFitFloor.min > 0) {
        logMin = Math.min(logMin, Math.log(this.priceFitFloor.min))
        logMax = Math.max(logMax, Math.log(this.priceFitFloor.max))
      }
      const mid = (logMin + logMax) / 2 + this.priceOffset * (logMax - logMin)
      const half = ((logMax - logMin) / 2) * this.priceZoom
      return new PriceScale(plotTop, plotHeight, Math.exp(mid - half), Math.exp(mid + half), true, this.priceInverted)
    }
    const span = (max - min) / fill
    min -= span * bottom
    max += span * top
    // Replay cut: never fit tighter than the band visible at the moment of
    // the cut. The floor is a final (already padded) band, so it must be
    // unioned after padding — the confirm click then changes nothing, while
    // new extremes printed during playback still expand the scale naturally.
    if (this.priceFitFloor !== null) {
      min = Math.min(min, this.priceFitFloor.min)
      max = Math.max(max, this.priceFitFloor.max)
    }
    // manual vertical zoom/pan around the mid
    const mid = (min + max) / 2 + this.priceOffset * (max - min)
    const half = ((max - min) / 2) * this.priceZoom
    return new PriceScale(plotTop, plotHeight, mid - half, mid + half, false, this.priceInverted)
  }

  private computeContentHeight(): number {
    return Math.max(0, this.height - this.timeAxisHeight())
  }

  private computeMainRegion(contentHeight: number): MainRegion {
    const region = this.mainRegionProvider?.(contentHeight)
    if (!region) return { top: 0, height: contentHeight }
    const top = Math.max(0, Math.min(contentHeight, region.top))
    return { top, height: Math.max(0, Math.min(contentHeight - top, region.height)) }
  }

  /** What a double-click on the chart itself does; until set, it resets both axes. */
  onPlotDoubleClick(handler: ((x: number, y: number) => void) | null): void {
    this.plotDoubleClickHandler = handler
  }

  private scaleControlRects(): Array<{ id: ScaleControlId; x: number; y: number; width: number; height: number }> {
    // A pane has the whole chart: the price chart's toggle goes with it.
    const main = this.computeMainRegion(this.computeContentHeight())
    if (main.height < 1) return []
    const plotWidth = Math.max(0, this.width - this.axisWidth)
    const y = this.logControlY(main.top, main.height)
    if (y === null) return []
    // In a row from the axis's left edge; ones that don't fit across go up a row.
    const size = 24
    const gap = 2
    const perRow = Math.max(1, Math.floor((this.axisWidth - 8 + gap) / (size + gap)))
    return this.scaleButtons.map((id, index) => ({
      id,
      x: plotWidth + 6 + (index % perRow) * (size + gap),
      y: y - Math.floor(index / perRow) * (size + gap),
      width: size,
      height: size,
    }))
  }

  /** The price axis's buttons, left to right: 'auto' (fit the bars again), 'log', 'percent'. */
  setScaleButtons(buttons: readonly ScaleControlId[]): void {
    this.scaleButtons = buttons.filter((id, index) => (id === 'auto' || id === 'log' || id === 'percent') && buttons.indexOf(id) === index)
    this.invalidate()
  }

  /** The buttons' top: always the foot of the price axis, so they stay put
   *  while the live price tag moves past (they're drawn over it); null when
   *  the price chart is too short to hold them. */
  private logControlY(top: number, height: number): number | null {
    if (height < 30) return null
    return top + height - 30
  }

  private priceLogControlHit(x: number, y: number): boolean {
    // Hidden buttons can't be pressed; shown on hover, the pointer is on the scale.
    if (this.chartSettings.scaleModesButtons === 'never') return false
    const control = this.scaleControlRects().find((rect) => (
      x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height
    ))
    this.hoveredScaleControl = control?.id ?? null
    if (control) this.pendingScaleControl = control.id
    return control !== undefined
  }

  private activatePendingScaleControl(): void {
    const control = this.pendingScaleControl ?? 'log'
    if (control === 'log') this.setPriceMode(this.priceMode === 'log' ? 'regular' : 'log')
    else if (control === 'percent') this.setPriceMode(this.priceMode === 'percent' ? 'regular' : 'percent')
    else this.resetScale('price')
  }

  private scaleModeListeners = new Set<(scale: SavedPriceScale) => void>()

  /** Notified when the price scale's mode, invert, Auto, ratio lock or fit
   *  changes: the chart keeps them with its other settings. */
  onPriceScaleModeChange(cb: (scale: SavedPriceScale) => void): () => void {
    this.scaleModeListeners.add(cb)
    return () => {
      this.scaleModeListeners.delete(cb)
    }
  }

  private emitScaleMode(): void {
    const saved = this.savedPriceScale()
    for (const listener of this.scaleModeListeners) listener(saved)
  }

  /** The price scale as the chart keeps it: only what differs from the defaults. */
  savedPriceScale(): SavedPriceScale {
    return {
      ...(this.priceMode !== 'regular' ? { mode: this.priceMode } : {}),
      ...(this.priceInverted ? { inverted: true } : {}),
      ...(this.priceFrozen ? { frozen: { ...this.priceFrozen } } : {}),
      ...(this.lockRatio !== null ? { lockRatio: this.lockRatio } : {}),
      ...(this.mainSeriesOnly ? { mainOnly: true } : {}),
    }
  }

  /** Puts back a kept price scale. */
  restorePriceScale(saved: SavedPriceScale | undefined): void {
    this.priceMode = saved?.mode ?? 'regular'
    this.priceInverted = saved?.inverted === true
    this.lockRatio = typeof saved?.lockRatio === 'number' && saved.lockRatio > 0 ? saved.lockRatio : null
    this.lockMid = null
    this.priceFrozen = this.lockRatio === null && saved?.frozen && saved.frozen.max > saved.frozen.min ? { ...saved.frozen } : null
    this.mainSeriesOnly = saved?.mainOnly === true
    this.invalidateGeometry()
  }

  setPriceMode(mode: PriceMode): void {
    if (this.priceMode === mode) return
    this.priceMode = mode
    // A held range in prices means nothing on a log scale, and the other way round.
    if (mode === 'log' && this.priceFrozen && this.priceFrozen.min <= 0) this.priceFrozen = null
    // Nor does a price-to-bar ratio: a log scale can't be locked.
    if (mode === 'log') {
      this.lockRatio = null
      this.lockMid = null
    }
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  setPriceLog(on: boolean): void {
    if ((this.priceMode === 'log') === on) return
    this.setPriceMode(on ? 'log' : 'regular')
  }

  setPriceInverted(on: boolean): void {
    if (this.priceInverted === on) return
    this.priceInverted = on
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  /** Auto: the scale fits the bars on screen (and the ratio lock is off); off, it holds the range shown now. */
  setPriceAuto(on: boolean): void {
    if (on) {
      this.priceFrozen = null
      this.lockRatio = null
      this.lockMid = null
      this.priceZoom = 1
      this.priceOffset = 0
    } else {
      if (this.priceFrozen) return
      this.holdPriceRange()
    }
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  /** Auto off: the range shown now is held, with no stretch or ratio lock on top. */
  private holdPriceRange(): void {
    this.priceFrozen = { min: Math.min(this.priceLo, this.priceHi), max: Math.max(this.priceLo, this.priceHi) }
    this.lockRatio = null
    this.lockMid = null
    this.priceZoom = 1
    this.priceOffset = 0
  }

  /** Lock price to bar ratio: on, the price a bar's width spans now is kept
   *  as the time scale zooms (Auto goes off); off, the scale stays as it is. */
  setLockRatio(on: boolean): void {
    if (on === (this.lockRatio !== null)) return
    if (on) {
      const ratio = this.currentPriceToBarRatio()
      const scale = this.lastPriceScale
      if (ratio === null || !scale) return
      this.lockRatio = ratio
      this.lockMid = (scale.min + scale.max) / 2
      this.priceFrozen = null
      this.priceZoom = 1
      this.priceOffset = 0
    } else this.holdPriceRange()
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  /** How much price one bar's width spans on screen now (price per pixel × pixels per bar). */
  currentPriceToBarRatio(): number | null {
    const scale = this.lastPriceScale
    const spacing = this.ts.barSpacing()
    if (!scale || !(scale.height > 0) || !(spacing > 0) || this.priceMode === 'log') return this.lockRatio
    return ((scale.max - scale.min) / scale.height) * spacing
  }

  /** Scale price chart only: indicators on the price chart leave its fit to the bars. */
  setMainSeriesOnly(on: boolean): void {
    if (this.mainSeriesOnly === on) return
    this.mainSeriesOnly = on
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  /** Another market: Auto again, and no ratio lock (both were in the old prices). */
  releasePriceRange(): void {
    if (!this.priceFrozen && this.lockRatio === null) return
    this.priceFrozen = null
    this.lockRatio = null
    this.lockMid = null
    this.priceZoom = 1
    this.priceOffset = 0
    this.invalidateGeometry()
    this.emitScaleMode()
  }

  private isPriceAuto(): boolean {
    return !this.priceFrozen && this.lockRatio === null && Math.abs(this.priceZoom - 1) < 1e-6 && Math.abs(this.priceOffset) < 1e-6
  }

  /** The time window to keep across a reload: its width in bars, and how far
   *  its right edge sits past the newest bar (negative: scrolled back). */
  savedView(): { bars: number; offset: number } | null {
    if (this.ts.count === 0) return null
    const { start, end } = this.ts.view
    return { bars: Math.round((end - start) * 100) / 100, offset: Math.round((end - this.ts.count) * 100) / 100 }
  }

  /** Puts back a window from savedView(), against the bars loaded now. */
  restoreView(view: { bars: number; offset: number }): void {
    if (this.ts.count === 0 || !(view.bars > 0) || !Number.isFinite(view.offset)) return
    this.restingFitPending = false
    const end = this.ts.count + view.offset
    this.ts.view = { start: end - view.bars, end }
    this.clampView()
    this.invalidateGeometry()
  }

  private setPriceLogControlHover(hover: boolean): void {
    const shown = hover ? this.hoveredScaleControl : null
    if (this.priceLogControlHover === hover && this.shownScaleHover === shown) return
    this.priceLogControlHover = hover
    this.shownScaleHover = shown
    this.invalidate()
  }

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

  getPriceScaleState(): PriceScaleState {
    return {
      auto: this.isPriceAuto(),
      mode: this.priceMode,
      percent: this.priceMode === 'percent',
      log: this.priceMode === 'log',
      inverted: this.priceInverted,
      lockRatio: this.lockRatio,
      ratio: this.currentPriceToBarRatio(),
      mainOnly: this.mainSeriesOnly,
    }
  }

  /** Reposition the time view's left edge, preserving the current range. */
  setTimeViewStart(start: number): void {
    const range = this.ts.range
    this.ts.view = { start, end: start + range }
    this.clampView()
    this.invalidateGeometry()
  }

  /** Minimum price range the auto-fit must keep covering (replay cut), or null. */
  setPriceFitFloor(range: { min: number; max: number } | null): void {
    this.priceFitFloor = range && range.max > range.min ? { ...range } : null
    this.invalidateGeometry()
  }

  setPricePercent(on: boolean): void {
    if ((this.priceMode === 'percent') === on) return
    this.setPriceMode(on ? 'percent' : 'regular')
  }

  resetPriceScale(): void {
    this.resetScale('price')
    this.invalidateGeometry()
  }

  /** Visible price band of the last paint (lowest/highest on-screen price). */
  getVisiblePriceRange(): { min: number; max: number } {
    return { min: this.priceLo, max: this.priceHi }
  }

  /** Price at a plot-relative y (main pane only); null outside or unpainted. */
  priceAtY(y: number): number | null {
    const contentHeight = this.computeContentHeight()
    const main = this.computeMainRegion(contentHeight)
    if (main.height <= 0 || y < main.top || y > main.top + main.height || this.priceHi <= this.priceLo || !this.lastPriceScale) return null
    return this.lastPriceScale.yToPrice(y)
  }

  /** The last frame's converters (priceToY / timeToX / …) — for transform tests. */
  getFrame(): SurfaceFrame | null {
    return this.lastFrame
  }

  /** Zooms the time axis by `factor` (> 1 out, < 1 in), keeping the right
   *  edge put like every zoom gesture; the chart's zoom buttons use it. */
  zoomBy(factor: number): void {
    if (this.ts.count === 0 || !(factor > 0)) return
    this.ts.plotWidth = Math.max(1, this.width - this.axisWidth)
    this.ts.view = rightAnchoredView(this.ts.view.end, clampRange(this.ts.range * factor, this.ts.count, this.ts.plotWidth))
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** Scrolls the time axis by `fraction` of the visible width (< 0 back in time). */
  panBy(fraction: number): void {
    if (this.ts.count === 0) return
    const bars = Math.sign(fraction) * Math.max(1, Math.round(Math.abs(fraction) * this.ts.range))
    this.ts.view = { start: this.ts.view.start + bars, end: this.ts.view.end + bars }
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** The bar holding `time` in the middle of the chart, at the zoom it has (Go to). */
  centerOnTime(time: number): void {
    if (this.ts.count === 0) return
    const range = this.ts.range
    const middle = Math.floor(this.ts.timeToIndex(time)) + 0.5
    this.ts.view = { start: middle - range / 2, end: middle + range / 2 }
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** From the bar holding `from` to the one holding `to`, or with `to` null
   *  to the latest bar with the right margin after it (the range buttons and
   *  Go to's custom range). A view change of the user's: it's kept. */
  showWindow(from: number, to: number | null): void {
    if (this.ts.count === 0) return
    this.ts.plotWidth = Math.max(1, this.width - this.axisWidth)
    const start = Math.max(0, Math.floor(this.ts.timeToIndex(from)))
    const end = to === null ? this.ts.count + this.chartSettings.marginRight : Math.floor(this.ts.timeToIndex(to)) + 1
    this.ts.view = { start, end: Math.max(start + MIN_VISIBLE_BARS, end) }
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** Go to's mark on the time axis: the bar holding `time`, red when `short`
   *  (history ran out before it); null clears it, and so does a scroll or zoom. */
  setTimeMark(mark: { time: number; short: boolean } | null): void {
    this.timeMark = mark
    this.invalidate()
  }

  /** Scrolls the time axis by whole bars (< 0 back in time): the arrow keys. */
  panBars(bars: number): void {
    if (this.ts.count === 0 || bars === 0) return
    this.ts.view = { start: this.ts.view.start + bars, end: this.ts.view.end + bars }
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** The first bar loaded at the left edge, or the latest at the right with
   *  the right margin after it (Alt+Shift+← and →), at the zoom the chart has. */
  scrollToEdge(edge: 'first' | 'last'): void {
    if (this.ts.count === 0) return
    this.ts.plotWidth = Math.max(1, this.width - this.axisWidth)
    this.ts.view = edgeView(edge, this.ts.count, this.ts.range, this.chartSettings.marginRight)
    this.clampView()
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** Both axes back to their defaults: the newest bars at the default zoom, price auto-fit. */
  resetView(): void {
    this.resetScale('all')
    this.invalidateGeometry()
    this.emitUserView()
  }

  /** Programmatically pan the viewport by `bars` (for tests / host controls). */
  nudgeView(bars: number): void {
    this.ts.view = { start: this.ts.view.start + bars, end: this.ts.view.end + bars }
    this.clampView()
    this.invalidateGeometry()
  }

  /** Fit the newest part of the series to a chart-type-appropriate bar density. */
  /** How many bars the chart shows at rest (its first view, and a reset):
   *  160, except on a chart narrower than 500px (a small screen), which gets about
   *  6px a bar (~55 bars): 160 there would be 2px each, the candles a grey blur. */
  restingBarCount(): number {
    const plot = this.width - this.axisWidth
    return plot > 0 && plot < 500 ? Math.max(40, Math.round(plot / 6)) : 160
  }

  fitRecentBars(count: number): void {
    if (this.ts.count === 0) return
    const visible = Math.min(this.ts.count, Math.max(8, Math.floor(count)))
    this.ts.view = { start: this.ts.count - visible, end: this.ts.count + this.chartSettings.marginRight }
    this.clampView()
    this.invalidateGeometry()
  }

  /** Live render stats for a perf readout: FPS + how many bars are on screen. */
  getStats(): { fps: number; visibleBars: number; totalBars: number } {
    // prune here too — otherwise the FPS stat freezes at its last-activity
    // value while the chart is idle (paint() is the only other pruner)
    const cutoff = performance.now() - 1000
    while (this.paintTimes.length > 0 && this.paintTimes[0] < cutoff) this.paintTimes.shift()
    const total = this.ts.count
    const from = Math.max(0, Math.floor(this.ts.view.start))
    const to = Math.min(Math.max(0, total - 1), Math.ceil(this.ts.view.end))
    return { fps: this.paintTimes.length, visibleBars: total === 0 ? 0 : Math.max(0, to - from + 1), totalBars: total }
  }

  /** The price axis: 64px, wider when its labels need it (a coin at
   *  0.00001234, a price in the millions), so no digit is cut off. It widens
   *  at once and narrows only once clearly too wide, so it holds still as the
   *  price moves. */
  private axisWidth = PRICE_AXIS_W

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

  private updateAxisWidth(): void {
    const ctx = this.ctx
    // The labels lie between the visible prices; the live tag only shows inside them.
    const samples = [this.priceHi, this.priceLo].filter((value) => Number.isFinite(value))
    if (samples.length === 0) return
    ctx.save()
    ctx.font = scaleFont(this.chartSettings.scaleTextSize)
    let widest = 0
    for (const value of samples) widest = Math.max(widest, ctx.measureText(formatPrice(value, this.precision)).width)
    ctx.restore()
    // Labels start 8px past the plot: wider only once the longest wouldn't fit.
    const needed = Math.max(PRICE_AXIS_W, Math.ceil(widest) + 9)
    if (needed > this.axisWidth || needed < this.axisWidth - 8) {
      this.axisWidth = needed
      this.ts.plotWidth = Math.max(0, this.width - this.axisWidth)
    }
  }

  private paint(): void {
    if (this.destroyed || this.width === 0 || this.height === 0) return
    if (this.ts.count > 0) this.updateAxisWidth()
    const now = performance.now()
    this.paintTimes.push(now)
    const cutoff = now - 1000
    while (this.paintTimes.length > 0 && this.paintTimes[0] < cutoff) this.paintTimes.shift()
    const ctx = this.ctx
    const colors = resolvedColors(this.theme, this.chartSettings)
    const plotWidth = Math.max(0, this.width - this.axisWidth)
    const contentHeight = this.computeContentHeight()
    const main = this.computeMainRegion(contentHeight)
    const plotTop = main.top
    const plotHeight = main.height
    this.ts.plotWidth = plotWidth
    const scale = this.buildPriceScale(plotTop, plotHeight)
    this.lastPriceScale = scale
    // The lowest and highest prices on screen (inverted, the lowest is at the top).
    this.priceLo = Math.min(scale.yToPrice(plotTop + plotHeight), scale.yToPrice(plotTop))
    this.priceHi = Math.max(scale.yToPrice(plotTop + plotHeight), scale.yToPrice(plotTop))

    ctx.save()
    ctx.scale(this.dpr, this.dpr)
    ctx.clearRect(0, 0, this.width, this.height)
    const settings = this.chartSettings
    if (settings.bgStyle === 'gradient') {
      const gradient = ctx.createLinearGradient(0, 0, 0, this.height)
      gradient.addColorStop(0, colors.bg)
      gradient.addColorStop(1, settings.bgColor2 ?? colors.bg)
      ctx.fillStyle = gradient
    } else ctx.fillStyle = colors.bg
    ctx.fillRect(0, 0, this.width, this.height)

    // No bars yet (still loading, or the load failed): leave the axes blank. An
    // empty time scale would label 1 Jan 1970 and an invented 0–1 price range.
    const hasBars = this.ts.count > 0
    const time = this.timeStyle()
    const timeTicks = hasBars ? computeTimeTicks(this.ts, time.clock) : []
    // No price chart while an indicator pane fills the chart: no price grid or labels.
    // Percent mode measures from the first bar on screen (not under the toolbar), at round percent steps.
    const relative = this.priceMode === 'percent' || this.priceMode === 'indexed'
    const firstSeen = relative && hasBars ? this.ts.firstBarRightOf(this.coveredLeft) : 0
    const percentBaseline = relative && hasBars
      ? this.layers.map((entry) => entry.layer.percentBaseline?.(firstSeen) ?? null).find((value) => value !== null && value > 0) ?? null
      : null
    const priceTicks = !hasBars || plotHeight < 1
      ? []
      : percentBaseline !== null
        ? this.priceMode === 'indexed' ? indexedTicks(scale, percentBaseline) : percentTicks(scale, percentBaseline)
        : scale.ticks(Math.pow(10, -this.precision))

    // The grid (under the layers): dots, or lines, each way on its own.
    if (settings.gridVertical) {
      drawGridColumns(ctx, colors.gridVertical ?? colors.grid, timeTicks.map((t) => t.x), 0, contentHeight, settings.gridVerticalStyle)
    }
    if (settings.gridHorizontal) {
      drawGridRows(ctx, colors.grid, priceTicks.map((v) => scale.priceToY(v)), 0, plotWidth, settings.gridHorizontalStyle)
    }

    // Session breaks: where the market's day begins, on its exchange's clock
    // (crypto's at 00:00 UTC), whatever zone the chart reads times in.
    if (settings.showSessionLines && hasBars && this.ts.intervalMs > 0 && this.ts.intervalMs < 86_400_000) {
      this.drawSessionBreaks(ctx, settings.sessionLineColor ?? colors.axisLine, plotWidth, contentHeight)
    }

    // The symbol watermark, behind everything drawn on the price chart.
    const watermark = watermarkLines(this.chartSettings, this.watermarkInfo)
    if (watermark.length > 0 && plotHeight >= 1) {
      drawWatermark(ctx, watermark, this.chartSettings, this.chartSettings.watermarkColor ?? colors.text, { width: plotWidth, top: plotTop, height: plotHeight, left: this.watermarkInset + 8 })
    }

    // axis labels (drawn before layers so overlay pills can cover them)
    this.drawAxisLabels(colors, plotWidth, plotTop, plotHeight, contentHeight, priceTicks, timeTicks, scale, percentBaseline, time)

    // axis rules
    ctx.fillStyle = colors.axisLine
    ctx.fillRect(plotWidth, 0, 1, this.height)
    ctx.fillRect(0, contentHeight, this.width, 1)

    // layers, low -> high z
    const frame = this.makeFrame(plotWidth, plotTop, plotHeight, contentHeight, scale, colors, percentBaseline, time)
    this.lastFrame = frame
    for (const e of this.layers) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, this.width, this.height)
      ctx.clip()
      e.layer.render(ctx, frame)
      ctx.restore()
    }

    // The scale's buttons, over the layers: they stay at the axis's foot and
    // cover a price tag passing under them rather than jumping out of its way.
    this.drawPriceLogControl(ctx, colors)

    ctx.restore()
  }

  /** While a snapshot is taken: the axis's buttons mean nothing in a still. */
  private scaleControlsHidden = false

  setScaleControlsHidden(hidden: boolean): void {
    if (this.scaleControlsHidden === hidden) return
    this.scaleControlsHidden = hidden
    this.invalidate()
  }

  /** A line at each bar on screen that opens a new day on the exchange's clock. */
  private drawSessionBreaks(ctx: CanvasRenderingContext2D, colour: string, plotWidth: number, contentHeight: number): void {
    const clock = this.exchangeClock()
    const first = Math.max(0, Math.floor(this.ts.view.start))
    const last = Math.min(this.ts.count - 1, Math.ceil(this.ts.view.end))
    if (last < first) return
    const dayOf = (index: number): number => {
      const time = this.ts.indexToTime(index)
      return Math.floor((time + clock.offsetMs(time)) / 86_400_000)
    }
    ctx.save()
    ctx.strokeStyle = colour
    ctx.lineWidth = 1
    ctx.setLineDash(dashPattern(this.chartSettings.sessionLineStyle))
    ctx.beginPath()
    let previous = dayOf(Math.max(0, first - 1))
    for (let index = first; index <= last; index += 1) {
      const day = dayOf(index)
      if (day === previous) continue
      previous = day
      const x = Math.round(this.ts.centerX(index)) + 0.5
      if (x < 0 || x > plotWidth) continue
      ctx.moveTo(x, 0)
      ctx.lineTo(x, contentHeight)
    }
    ctx.stroke()
    ctx.restore()
  }

  /** The scale's mode buttons show: always, never, or while the pointer is on the scale. */
  private scaleButtonsShown(): boolean {
    const shown = this.chartSettings.scaleModesButtons
    return shown === 'always' || (shown === 'hover' && this.priceAxisHover)
  }

  private drawPriceLogControl(ctx: CanvasRenderingContext2D, colors: ChartColors): void {
    if (this.scaleControlsHidden || !this.scaleButtonsShown()) return
    ctx.save()
    ctx.font = `400 12px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const rects = this.scaleControlRects()
    // One strip in the chart's colour across the axis behind the buttons, so a
    // price tag passing under them is cut off cleanly rather than showing through.
    if (rects.length > 0) {
      const top = Math.min(...rects.map((rect) => rect.y)) - 3
      const bottom = Math.max(...rects.map((rect) => rect.y + rect.height)) + 3
      const left = this.width - this.axisWidth + 1
      ctx.fillStyle = colors.bg
      ctx.fillRect(left, top, this.width - left, bottom - top)
    }
    for (const rect of rects) {
      const active = rect.id === 'log'
        ? this.priceMode === 'log'
        : rect.id === 'percent'
          ? this.priceMode === 'percent'
          : Math.abs(this.priceZoom - 1) < 1e-6 && Math.abs(this.priceOffset) < 1e-6
      const hovered = this.shownScaleHover === rect.id
      if (active || hovered) {
        ctx.fillStyle = active
          ? isDarkTheme(this.theme) ? '#f7f7f7' : '#171a2c'
          : isDarkTheme(this.theme) ? 'rgba(255, 255, 255, 0.13)' : 'rgba(23, 26, 44, 0.10)'
        ctx.beginPath()
        ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 4)
        ctx.fill()
      }
      ctx.fillStyle = active
        ? isDarkTheme(this.theme) ? colors.bg : '#ffffff'
        : colors.mutedText
      ctx.fillText(rect.id === 'log' ? 'L' : rect.id === 'percent' ? '%' : 'A', rect.x + rect.width / 2, rect.y + rect.height / 2)
    }
    ctx.restore()
  }

  private drawAxisLabels(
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
    const ctx = this.ctx
    const size = this.chartSettings.scaleTextSize
    ctx.fillStyle = colors.mutedText
    ctx.font = scaleFont(size)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    // Labels the live price tag (and its countdown) would half cover give way
    // to it, rather than peeking out from under it.
    const tagBands = [
      ...this.layers.map((entry) => entry.layer.axisTagBand?.() ?? null).filter((band): band is { top: number; bottom: number } => band !== null),
      ...this.layers.flatMap((entry) => entry.layer.axisTagBands?.() ?? []),
    ]
    const labelled = (ticks: readonly number[]): number[] => ticks.filter((v) => {
      const y = scale.priceToY(v)
      if (y < plotTop + 8 || y > plotTop + plotHeight - 34) return false
      return !tagBands.some((band) => y + size * 0.65 > band.top && y - size * 0.65 < band.bottom)
    })
    let shown = labelled(priceTicks)
    // A short price chart (stacked charts with indicator panes) can lose every
    // label to the bottom margin and the price tag: finer steps, so at least
    // two prices are written (a 160 px pane read no prices at all).
    if (shown.length < 2 && percentBaseline === null && this.priceMode !== 'log' && plotHeight >= 60) {
      for (const spacing of [30, 20]) {
        const finer = labelled(scale.ticks(Math.pow(10, -this.precision), spacing))
        if (finer.length > shown.length) shown = finer
        if (shown.length >= 2) break
      }
    }
    for (const v of shown) {
      const label = percentBaseline === null ? formatPrice(v, this.precision)
        : this.priceMode === 'indexed' ? formatIndexed(v, percentBaseline) : formatPercentChange(v, percentBaseline)
      ctx.fillText(label, plotWidth + 8, scale.priceToY(v))
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    // The time scale's labels a size under the price scale's.
    ctx.font = scaleFont(size - 1)
    let prevTime: number | null = null
    for (const t of timeTicks) {
      if (t.x >= 20 && t.x <= plotWidth - 20) {
        ctx.fillText(formatTimeTickLabel(t.time, prevTime, this.ts.intervalMs, time), t.x, contentHeight + 5)
      }
      prevTime = t.time
    }
    // Go to's mark: a notch at the foot of the plot over the bar it went to,
    // red where the market's history ran out before the date.
    const mark = this.timeMark
    if (mark && this.ts.count > 0) {
      const x = Math.round(this.ts.centerX(Math.floor(this.ts.timeToIndex(mark.time))))
      if (x >= 0 && x <= plotWidth) {
        ctx.fillStyle = mark.short ? colors.down : colors.accent
        ctx.beginPath()
        ctx.moveTo(x, contentHeight)
        ctx.lineTo(x + 6, contentHeight - 8)
        ctx.lineTo(x - 6, contentHeight - 8)
        ctx.closePath()
        ctx.fill()
        ctx.fillRect(x - 6, contentHeight, 12, 2)
      }
    }
  }

  /** Go to's mark as drawn now, for tests. */
  getTimeMark(): { time: number; short: boolean } | null {
    return this.timeMark ? { ...this.timeMark } : null
  }

  private makeFrame(
    plotWidth: number,
    plotTop: number,
    plotHeight: number,
    contentHeight: number,
    scale: PriceScale,
    colors: ChartColors,
    percentBaseline: number | null,
    time: TimeStyle,
  ): SurfaceFrame {
    const ts = this.ts
    return {
      settings: this.chartSettings,
      time,
      sessionClock: this.exchangeClock(),
      width: this.width,
      height: this.height,
      plotWidth,
      plotTop,
      plotHeight,
      contentHeight,
      priceToY: (p) => scale.priceToY(p),
      yToPrice: (y) => scale.yToPrice(y),
      timeToX: (t) => ts.timeToX(t),
      xToTime: (x) => ts.xToTime(x),
      ts,
      priceScale: scale,
      colors,
      percentBaseline,
      priceMode: this.priceMode,
    }
  }

}
