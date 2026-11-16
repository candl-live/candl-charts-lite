import type { Candle } from '../../core/types'
import { PriceScale, formatPaneValue, formatPrice } from '../../chart/scales'
import { DEFAULT_CHART_SETTINGS, type ChartSettings } from '../../chart/themes'
import type { Layer, PaneScaleHandle, PriceExtents, SurfaceFrame } from '../../surface/types'
import type { CustomIndicatorScript, CustomIndicatorStatus } from '../custom-ids'
import { definedIndicator, onDefinedIndicatorsChange } from '../extras'
import { presetRuntime, type ScriptRuntime } from '../script-runtime-slot'
import { effectivePlacement, isOnInterval, paneSideOf, type ComputedIndicator, type IndicatorInstance } from '../runtime'
import { dividersOf, layoutPanes, sequenceOf, type PaneLayout } from '../../panes/pane-layout'
import type { ScriptDataset, ScriptPool } from '../scripting/pool'
import type { ScriptRequestHost } from '../request-host'
import { type IndicatorDef, type IndicatorPlacement, type IndicatorStrategy } from '../types'
import { type StyledParts } from '../style'
import { DRAG_TO_MOVE, NEW_PANE_STRIP, PLOT_HIT_RADIUS, TOUCH_PLOT_HIT_RADIUS } from './constants'
import { applyInstanceColor } from './instance-style'
import { plotNear } from './hit-test'
import type { ChartAlertCondition, IndicatorLayerEntry, IndicatorLegendRow, IndicatorPaneRegion, IndicatorReadings, PaneControl, ScaleAdjust } from './types'
import * as scheduling from './scheduling'
import * as runs from './runs'
import { RunBook } from './runs'
import * as frameDraw from './frame-draw'
import * as panes from './panes'
import * as legend from './legend'

export type { ChartAlertCondition, IndicatorLayerEntry, IndicatorLegendRow, IndicatorPaneRegion, IndicatorReadings, PaneControl } from './types'
export { spreadTags } from './value-tags'

export class IndicatorLayer implements Layer {
  /** @internal */ candles: readonly Candle[] = []
  /** @internal */ instances: IndicatorInstance[] = []
  /** @internal */ computed: ComputedIndicator[] = []
  /** @internal */ priceTagBand: (() => { top: number; bottom: number } | null) | null = null
  /** @internal */ mainTagBands: Array<{ top: number; bottom: number }> = []
  /** @internal */ barColorSeries: (string | null)[][] | null = null
  /** Right edge (bar index) of the last frame drawn; bounds forward-shifted extents. */
  /** @internal */ lastViewEnd = 0
  /** Latest result per instance uid. Script results land here as each one
   *  finishes; an instance keeps its previous result until the new one arrives. */
  /** @internal */ results = new Map<string, ComputedIndicator>()
  /** @internal */ repaint: (() => void) | null = null
  /** @internal */ paneCountChanged: ((count: number) => void) | null = null
  /** Top of each pane indicator's own pane in the last frame, by uid. */
  /** @internal */ paneTops = new Map<string, number>()
  /** Each pane drawn in the last frame, with the scale it was drawn on. */
  /** @internal */ drawnPanes: IndicatorPaneRegion[] = []
  /** The market's price decimals: readings of indicators drawn in prices use them. */
  private pricePrecision = 2
  /** Which runs are on their way, and what each result was computed for (runs.ts). */
  /** @internal */ readonly runs = new RunBook()
  /** Each pane's height (px) by uid, as the user left it; absent: the default. */
  /** @internal */ paneHeightMap = new Map<string, number>()
  /** Panes folded to a strip for their legend, by uid. */
  /** @internal */ collapsedPanes = new Set<string>()
  /** Where the price chart started in the last layout (the legends follow it). */
  private mainTop = 0
  private mainBottom = 0
  /** Panes whose scale was adjusted by hand (dragging its axis, then the
   *  pane), by uid: stretch about the middle, and shift in pane heights. */
  /** @internal */ paneAdjust = new Map<string, ScaleAdjust>()
  /** The candle under the crosshair, which the legend reads; null: the latest. */
  /** @internal */ hoverIndex: number | null = null
  /** Double-click: 'main' gives the price chart every pane's height; a pane
   *  indicator's uid gives that pane the whole chart. */
  /** @internal */ maximized: 'main' | string | null = null
  /** @internal */ lastFrame: SurfaceFrame | null = null
  private legendLayoutListener: (() => void) | null = null
  /** @internal */ timer: ReturnType<typeof setTimeout> | null = null
  /** @internal */ lastCompute = 0
  /** @internal */ enabled = true
  /** @internal */ customScripts = new Map<string, CustomIndicatorScript>()
  /** @internal */ customPreview: CustomIndicatorScript | null = null
  private customStatusChanged: ((status: CustomIndicatorStatus) => void) | null = null
  /** The chart's interval: indicators set to show on some intervals only follow it. */
  /** @internal */ currentIntervalMs = 0
  /** The indicator picked on the chart (its plot pressed), by uid. */
  /** @internal */ selectedUid: string | null = null
  private selectListener: ((uid: string | null) => void) | null = null
  private moveListener: ((uid: string, placement: IndicatorPlacement) => void) | null = null
  /** Where each indicator was drawn in the last frame and on what scale, for
   *  picking it by its plot. Later entries were drawn on top. */
  /** @internal */ plotted: Array<{ indicator: ComputedIndicator; top: number; bottom: number; scale: PriceScale }> = []
  /** A press on a plot: becomes a drag once it moves, which can carry the
   *  indicator between the price chart and a pane of its own. */
  /** @internal */ drag: { uid: string; startX: number; startY: number; y: number; active: boolean } | null = null
  /** What runs built-in indicators and scripts: the chart hands it over once loaded (attachRuntime); until then only indicators defined at run time compute. */
  /** @internal */ runtime: ScriptRuntime | null = null
  /** @internal */ pool: ScriptPool | null = null
  private poolReleased = false
  /** @internal */ dataset: ScriptDataset | null = null
  /** @internal */ destroyed = false
  /** Where request() gets the other markets and time frames a script asks for. */
  /** @internal */ requestHost: ScriptRequestHost | null = null
  /** What changed in the candles since the dataset was last built: only
   *  their newest bars ('tail', a live tick: the dataset takes in just those
   *  and workers are sent just those), anything more ('full'), or
   *  nothing. Instance or script changes rerun on the same candles, so
   *  workers keep their copy. */
  /** @internal */ candlesDirty: 'none' | 'tail' | 'full' = 'full'
  /** An indicator defined or redefined (a script edit, a declare pass, a run-time definition): the ones it changes run again, on the same candles. */
  private readonly definitionsChanged = (): void => {
    if (this.instances.length > 0 || this.customPreview) this.recompute(false)
  }
  private offDefinitions: () => void = onDefinedIndicatorsChange(this.definitionsChanged)
  /** Give the layer what runs built-in indicators and scripts; what's on it computes again. */
  attachRuntime(runtime: ScriptRuntime): void {
    if (this.runtime || this.destroyed) return
    this.runtime = runtime
    this.pool = runtime.retainScriptPool()
    this.dataset = new runtime.ScriptDataset()
    this.candlesDirty = 'full'
    // The runtime's list of definitions includes the run-time ones.
    this.offDefinitions()
    this.offDefinitions = runtime.onIndicatorDefinitionsChange(this.definitionsChanged)
    this.definitionsChanged()
  }

  /** An indicator's definition: one defined at run time, else a built-in's once the runtime is here. */
  /** @internal */ definitionOf(id: string): IndicatorDef | undefined {
    return definedIndicator(id) ?? this.runtime?.getIndicator(id)
  }

  constructor() {
    // Tests give every layer the runtime from the start; a chart hands it over when it has loaded it.
    const preset = presetRuntime()
    if (preset) this.attachRuntime(preset)
  }

  onNeedsPaint(callback: () => void): void {
    this.repaint = callback
  }

  /** What lets a script read other markets and time frames (request()); without one they come back empty. */
  setRequestHost(host: ScriptRequestHost | null): void {
    this.requestHost = host
  }

  onPaneCountChange(callback: (count: number) => void): void {
    this.paneCountChanged = callback
  }

  onCustomIndicatorStatus(callback: (status: CustomIndicatorStatus) => void): void {
    this.customStatusChanged = callback
  }

  /** @internal */ emitCustomStatus(status: CustomIndicatorStatus): void {
    this.customStatusChanged?.(status)
  }

  setCandles(candles: readonly Candle[]): void {
    scheduling.setCandles(this, candles)
  }

  setInstances(instances: readonly IndicatorInstance[]): void {
    scheduling.setInstances(this, instances)
  }

  /** What an applied indicator draws before its Style tab changes it (the
   *  Style tab's rows); null until its first run is in. */
  styleParts(uid: string): StyledParts | null {
    const instance = this.instances.find((entry) => entry.uid === uid)
    const result = this.results.get(uid)
    if (!instance || !result || result.instance.id !== instance.id) return null
    return { outputs: applyInstanceColor(result.outputs, instance), levels: result.levels ?? [], levelFills: result.levelFills ?? [] }
  }

  setCustomScripts(scripts: readonly CustomIndicatorScript[]): void {
    this.customScripts = new Map(scripts.map((script) => [script.id, { ...script }]))
    this.recompute(false)
  }

  setCustomPreview(script: CustomIndicatorScript | null): void {
    this.customPreview = script ? { ...script } : null
    if (!script) this.customStatusChanged?.({ scriptId: '', state: 'idle', message: 'Preview stopped' })
    this.recompute(false)
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return
    this.enabled = enabled
    this.paneCountChanged?.(enabled ? this.paneCount() : 0)
    this.repaint?.()
  }

  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.candles = []
    this.instances = []
    this.computed = []
    this.results.clear()
    this.runs.clear()
    this.destroyed = true
    this.offDefinitions()
    this.pool?.cancel(this)
    if (this.dataset) this.pool?.drop(this.dataset)
    if (this.runtime && !this.poolReleased) {
      this.poolReleased = true
      this.runtime.releaseScriptPool()
    }
    this.customScripts.clear()
    this.customPreview = null
    this.repaint = null
    this.paneCountChanged = null
    this.customStatusChanged = null
  }

  /** Indicators on the price chart, not the series (Scale price chart only). */
  readonly overlayExtents = true

  priceExtents(from: number, to: number): PriceExtents | null {
    return frameDraw.priceExtents(this, from, to)
  }

  /**
   * The tints the overlay indicators put behind the bars (the classic bgcolor), under the candles: the pane
   * registers this as a layer of its own below the candle layer. A pane indicator's are drawn in its pane.
   */
  renderBackground(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    frameDraw.renderBackground(this, ctx, frame)
  }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    frameDraw.render(this, ctx, frame)
  }

  /** The live price tag's place on the axis this frame (the candle layer draws
   *  first): the indicators' value tags keep clear of it. */
  setPriceTagBand(band: () => { top: number; bottom: number } | null): void {
    this.priceTagBand = band
  }

  /** Where the value tags sat on the price chart's axis in the last frame: the axis's own labels give way to them. */
  axisTagBands(): ReadonlyArray<{ top: number; bottom: number }> {
    return this.mainTagBands
  }

  /** "Labels on price scale": each plot's last value in a tag of its colour on
   *  its axis (the price chart's, or its own pane's), moved apart so none covers
   *  another or the live price tag. */
  /** @internal */ drawValueTags(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    frameDraw.drawValueTags(this, ctx, frame)
  }

  // ----- picking an indicator by its plot, and moving it -------------------

  /** The chart's interval now (a timeframe switch): some indicators show on some intervals only. */
  setCurrentIntervalMs(intervalMs: number): void {
    if (intervalMs === this.currentIntervalMs) return
    this.currentIntervalMs = intervalMs
    if (this.selectedUid !== null && !this.instances.some((instance) => instance.uid === this.selectedUid && this.isShown(instance))) this.select(null)
    this.paneCountChanged?.(this.enabled ? this.paneCount() : 0)
    this.legendLayoutListener?.()
    // One that shows on this interval and rested while it didn't runs now; the pass repaints.
    if (this.instances.length > 0) this.recompute(false)
    else this.repaint?.()
  }

  onSelect(listener: (uid: string | null) => void): void {
    this.selectListener = listener
  }

  /** A plot was dragged from the price chart into the panes, or back. */
  onMoveRequest(listener: (uid: string, placement: IndicatorPlacement) => void): void {
    this.moveListener = listener
  }

  getSelected(): string | null {
    return this.selectedUid
  }

  select(uid: string | null): void {
    if (uid === this.selectedUid) return
    this.selectedUid = uid
    this.selectListener?.(uid)
    this.repaint?.()
  }

  /** The indicator whose plot is at canvas (x, y), topmost first. */
  indicatorAt(x: number, y: number, radius = PLOT_HIT_RADIUS): string | null {
    const frame = this.lastFrame
    if (!frame || x < 0 || x > frame.plotWidth || this.candles.length === 0) return null
    const index = Math.round(frame.ts.xToIndex(x) - 0.5)
    for (let entry = this.plotted.length - 1; entry >= 0; entry -= 1) {
      const { indicator, top, bottom, scale } = this.plotted[entry]
      if (y < top || y > bottom) continue
      if (indicator.outputs.some((output) => plotNear(output, index, x, y, frame, scale, radius))) return indicator.instance.uid
    }
    return null
  }

  hover(x: number, y: number): string | null {
    if (this.drag?.active) return 'grabbing'
    return this.indicatorAt(x, y) ? 'pointer' : null
  }

  pointerDown(x: number, y: number, pointerType = 'mouse'): boolean {
    const uid = this.indicatorAt(x, y, pointerType === 'touch' ? TOUCH_PLOT_HIT_RADIUS : PLOT_HIT_RADIUS)
    if (!uid) {
      this.select(null)
      return false
    }
    this.select(uid)
    // Without the drag, a press only picks it: the chart still pans from here.
    if (!DRAG_TO_MOVE) return false
    this.drag = { uid, startX: x, startY: y, y, active: false }
    return true
  }

  pointerMove(x: number, y: number): void {
    const drag = this.drag
    if (!drag) return
    if (!drag.active && Math.hypot(x - drag.startX, y - drag.startY) < 5) return
    drag.active = true
    drag.y = y
    this.repaint?.()
  }

  pointerUp(_x: number, y: number): void {
    const drag = this.drag
    this.drag = null
    if (!drag?.active) return
    const target = this.dropTarget(y)
    const indicator = this.computed.find((entry) => entry.instance.uid === drag.uid)
    if (indicator && target !== this.placementOf(indicator)) this.moveListener?.(drag.uid, target)
    this.repaint?.()
  }

  pointerCancel(): void {
    if (!this.drag) return
    this.drag = null
    this.repaint?.()
  }

  /** Where a plot dropped at canvas `y` goes: over the price chart, or a pane
   *  of its own (below the price chart; with no panes yet, its bottom strip). */
  /** @internal */ dropTarget(y: number): IndicatorPlacement {
    const frame = this.lastFrame
    if (!frame) return 'overlay'
    const bottom = frame.plotTop + frame.plotHeight
    const hasPanes = frame.contentHeight - frame.plotHeight >= 1
    const line = hasPanes ? bottom : bottom - NEW_PANE_STRIP
    return y > line || y < frame.plotTop ? 'pane' : 'overlay'
  }

  /** The picked indicator's plot carries small square handles. */
  /** @internal */ drawSelection(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, from: number, to: number): void {
    frameDraw.drawSelection(this, ctx, frame, from, to)
  }

  /** While a plot is dragged: where it would go, shaded and named. */
  /** @internal */ drawDragTarget(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    frameDraw.drawDragTarget(this, ctx, frame)
  }

  /** @internal */ placementOf(indicator: ComputedIndicator): IndicatorPlacement {
    return effectivePlacement(indicator.instance, indicator.definition)
  }

  /** On the chart now: not hidden, and set to show on this interval. */
  /** @internal */ isShown(instance: IndicatorInstance): boolean {
    return instance.hidden !== true && isOnInterval(instance, this.currentIntervalMs)
  }

  /** Where the price chart and each pane go in `contentHeight`: panes above
   *  the price chart, then it, then panes below, each pane at its own height. */
  layout(contentHeight: number): PaneLayout {
    if (!this.enabled) return { mainTop: 0, mainHeight: contentHeight, slots: [] }
    const panes = this.computed.filter((indicator) => this.isShown(indicator.instance) && this.placementOf(indicator) === 'pane')
    return layoutPanes(
      contentHeight,
      panes.map((indicator) => ({ id: indicator.instance.uid, side: paneSideOf(indicator.instance) })),
      this.paneHeightMap,
      this.maximizedTarget(panes),
      this.collapsedPanes,
    )
  }

  /** The panes as laid out in `contentHeight`, with their indicators. */
  /** @internal */ slots(contentHeight: number): Array<{ indicator: ComputedIndicator; top: number; height: number; side: 'above' | 'below' }> {
    const byUid = new Map(this.computed.map((indicator) => [indicator.instance.uid, indicator]))
    return this.layout(contentHeight).slots.flatMap((slot) => {
      const indicator = byUid.get(slot.id)
      return indicator ? [{ indicator, top: slot.top, height: slot.height, side: slot.side }] : []
    })
  }

  /** The lines between the price chart and the panes, and between panes, top to bottom. */
  paneDividers(): number[] {
    if (!this.lastFrame) return []
    return dividersOf(this.layout(this.lastFrame.contentHeight)).map((line) => line.y)
  }

  /** Drags line `index` (see paneDividers) to `y`: only the two regions
   *  either side of it change size; every other pane keeps its height. */
  movePaneDivider(index: number, y: number): void {
    panes.movePaneDivider(this, index, y)
  }

  /** Each pane's height (px), to keep (e.g. across a reload). */
  paneHeights(): Record<string, number> {
    const live = new Set(this.instances.map((instance) => instance.uid))
    return Object.fromEntries([...this.paneHeightMap].filter(([uid]) => live.has(uid)))
  }

  setPaneHeights(heights: Readonly<Record<string, number>>): void {
    this.paneHeightMap = new Map(Object.entries(heights).filter(([, height]) => Number.isFinite(height) && height > 0))
    this.paneCountChanged?.(this.enabled ? this.paneCount() : 0)
    this.repaint?.()
  }

  /** The pane at canvas `y`'s own scale, to adjust by hand as the price chart's is. */
  paneScaleAt(y: number): PaneScaleHandle | null {
    return panes.paneScaleAt(this, y)
  }

  /** The last bar index `indicator` may draw to: a result computed from more
   *  bars than are loaded (a replay cut, before its recompute lands) stops at
   *  the last candle instead of showing what came after it. */
  /** @internal */ drawEnd(indicator: ComputedIndicator, to: number): number {
    return indicator.bars !== undefined && indicator.bars > this.candles.length ? Math.min(to, this.candles.length - 1) : to
  }

  /** The market's price decimals (set with the chart's, on each new market). */
  setPrecision(precision: number): void {
    this.pricePrecision = precision
  }

  /** A reading as the legend and Data window show it: an indicator that
   *  plots prices (moving averages, bands, VWAP…) at the market's precision,
   *  others (RSI, MACD, volume…) on their own terms. */
  /** @internal */ reading(indicator: ComputedIndicator, value: number): string {
    // The copy's own Precision wins; else an overlay reads in the market's decimals.
    if (indicator.instance.precision !== undefined) return formatPrice(value, indicator.instance.precision)
    return indicator.definition.placement === 'overlay' ? formatPrice(value, this.pricePrecision) : formatPaneValue(value)
  }

  /** Where the price chart started in the last frame (indicator panes can sit above it). */
  getMainTop(): number {
    return this.mainTop
  }

  /** Where the price chart ends (canvas px): the indicator panes start below. */
  getMainBottom(): number {
    return this.mainBottom
  }

  /** The pane under canvas `y` in the last frame, and the value at `y` on its
   *  scale: where the crosshair runs through a pane, and what it reads there. */
  paneAt(y: number): { top: number; bottom: number; value: string } | null {
    const pane = this.drawnPanes.find((entry) => y >= entry.top && y <= entry.bottom)
    if (!pane) return null
    const indicator = this.computed.find((candidate) => candidate.instance.uid === pane.id)
    const value = pane.scale.yToPrice(y)
    return { top: pane.top, bottom: pane.bottom, value: indicator ? this.reading(indicator, value) : formatPaneValue(value) }
  }

  /** The panes drawn in the last frame, top to bottom: where drawings on an
   *  indicator's pane go, and the scale they're drawn against. */
  paneRegions(): readonly IndicatorPaneRegion[] {
    return this.drawnPanes
  }

  /** The legend reads the candle under the crosshair (null: the latest), as
   *  the OHLC line does. Returns whether that changed. */
  setHoverIndex(index: number | null): boolean {
    if (this.hoverIndex === index) return false
    this.hoverIndex = index
    return true
  }

  /** One pass over the indicators on the chart (runs.ts); `takeCandles` false: on the candles the last pass saw. */
  /** @internal */ recompute(takeCandles = true): void {
    runs.recompute(this, takeCandles)
  }

  /**
   * The conditions the scripts on this chart raise (alertcondition), each with the indicator that raises
   * it and what a script alert needs to run it again: the script as it is now and the inputs it ran with.
   */
  alertConditions(): ChartAlertCondition[] {
    return scheduling.alertConditions(this)
  }

  /** The reports of the strategies on this chart, in the order they were added. */
  strategyReports(): Array<{ uid: string; label: string; strategy: IndicatorStrategy }> {
    return scheduling.strategyReports(this)
  }

  /** Rebuild `computed` in instance order from the latest results, then repaint. */
  /** @internal */ publish(): void {
    scheduling.publish(this)
  }

  /** The color an indicator gives candle `index` (barcolor), or null for the default. */
  barColor(index: number): string | null {
    if (!this.enabled || !this.barColorSeries) return null
    for (let k = this.barColorSeries.length - 1; k >= 0; k--) {
      const color = this.barColorSeries[k][index]
      if (color) return color
    }
    return null
  }

  /** The visible pane indicators that get a pane: none while the price chart
   *  is maximized, only the maximized one while a pane is. */
  private panesInView(visible: readonly ComputedIndicator[]): ComputedIndicator[] {
    const panes = visible.filter((indicator) => this.placementOf(indicator) === 'pane')
    const target = this.maximizedTarget(panes)
    if (target === 'main') return []
    return target === null ? panes : panes.filter((indicator) => indicator.instance.uid === target)
  }

  /** The maximized region, if it still exists: a pane removed or hidden lets go. */
  /** @internal */ maximizedTarget(panes: readonly ComputedIndicator[]): 'main' | string | null {
    if (this.maximized === null || panes.length === 0) return null
    if (this.maximized === 'main') return 'main'
    return panes.some((indicator) => indicator.instance.uid === this.maximized) ? this.maximized : null
  }

  /** @internal */ visiblePanes(): ComputedIndicator[] {
    return this.computed.filter((indicator) => this.isShown(indicator.instance) && this.placementOf(indicator) === 'pane')
  }

  /** What a double-click folded: 'main' (the price chart hides the panes),
   *  the label of the pane that fills the chart, or null (nothing folded). */
  maximizedState(): 'main' | string | null {
    const target = this.maximizedTarget(this.visiblePanes())
    if (target === null || target === 'main') return target
    return this.computed.find((indicator) => indicator.instance.uid === target)?.label ?? 'A pane'
  }

  /** Brings every pane back after a double-click folded them. */
  restoreMaximized(): void {
    if (this.maximized === null) return
    this.maximized = null
    this.paneCountChanged?.(this.paneCount())
    this.repaint?.()
  }

  /** The panes collapsed to a strip (still applied), to keep across a reload. */
  collapsedPaneIds(): string[] {
    const live = new Set(this.instances.map((instance) => instance.uid))
    return [...this.collapsedPanes].filter((uid) => live.has(uid))
  }

  setCollapsedPanes(uids: readonly string[]): void {
    this.collapsedPanes = new Set(uids)
    this.paneCountChanged?.(this.enabled ? this.paneCount() : 0)
    this.repaint?.()
  }

  /** The pane's collapse button: folds it to a strip for its legend, or opens it again. */
  togglePaneCollapsed(uid: string): void {
    if (this.collapsedPanes.has(uid)) this.collapsedPanes.delete(uid)
    else this.collapsedPanes.add(uid)
    // Collapsing the pane that fills the chart brings the others back too.
    if (this.maximized === uid) this.maximized = null
    this.paneCountChanged?.(this.paneCount())
    this.repaint?.()
  }

  /** The pane's maximize button: the pane takes the whole chart, or gives it back. */
  togglePaneMaximized(uid: string): void {
    if (!this.visiblePanes().some((indicator) => indicator.instance.uid === uid)) return
    this.maximized = this.maximizedTarget(this.visiblePanes()) === uid ? null : uid
    this.collapsedPanes.delete(uid)
    this.paneCountChanged?.(this.paneCount())
    this.repaint?.()
  }

  /** Each pane on screen in the last frame, for its buttons (move, remove,
   *  collapse, maximize): where it is and what it can do, top to bottom. */
  paneControls(): PaneControl[] {
    return panes.paneControls(this)
  }

  /** The bar at canvas `x` in the last frame, and whether (`x`, `y`) is on
   *  that bar's volume: in a Volume pane, or under the top of an overlaid
   *  Volume's bar. Null: no bar there. */
  barAt(x: number, y: number): { index: number; volume: boolean } | null {
    return panes.barAt(this, x, y)
  }

  /** The visible panes and the price chart, top to bottom: where a pane's arrow moves it past. */
  paneSequence(): string[] {
    return sequenceOf(this.visiblePanes().map((indicator) => ({ id: indicator.instance.uid, side: paneSideOf(indicator.instance) })))
  }

  /** A pane fills the chart: the price chart has no height. */
  isPaneMaximized(): boolean {
    const target = this.maximizedTarget(this.visiblePanes())
    return target !== null && target !== 'main'
  }

  /**
   * A double-click at `y`: in the price chart it takes the panes' height too,
   * in a pane that pane takes the whole chart; anywhere while one is
   * maximized brings every pane back. Returns whether anything changed.
   */
  toggleMaximize(y: number): boolean {
    return panes.toggleMaximize(this, y)
  }

  /** @internal */ paneCount(): number {
    return this.panesInView(this.computed.filter((indicator) => this.isShown(indicator.instance))).length
  }

  /** Called when a pane indicator's pane moves (added, removed, resized), so
   *  its legend row can follow it. */
  onLegendLayoutChange(listener: () => void): void {
    this.legendLayoutListener = listener
  }

  /** Where each visible pane indicator's own pane starts: the same split as
   *  render's panes below the main chart. */
  /** @internal */ layOutPaneLegends(frame: SurfaceFrame): void {
    const tops = new Map(this.slots(frame.contentHeight).map(({ indicator, top }) => [indicator.instance.uid, Math.round(top)]))
    const mainTop = Math.round(frame.plotTop)
    const mainBottom = Math.round(frame.plotTop + frame.plotHeight)
    if (mainTop === this.mainTop && mainBottom === this.mainBottom && tops.size === this.paneTops.size && [...tops].every(([uid, top]) => this.paneTops.get(uid) === top)) return
    this.paneTops = tops
    this.mainTop = mainTop
    this.mainBottom = mainBottom
    this.legendLayoutListener?.()
  }

  /** Every applied indicator in order, for the Layers panel: its label, and
   *  whether it draws over the price chart or in a pane of its own. */
  layerEntries(): IndicatorLayerEntry[] {
    return legend.layerEntries(this)
  }

  /** The candle the crosshair is on (null: none, so readings are the latest's). */
  getHoverIndex(): number | null {
    return this.hoverIndex
  }

  /** Each indicator's reading at candle `index`, plot by plot, for the Data Window. */
  readingsAt(index: number): IndicatorReadings[] {
    return legend.readingsAt(this, index)
  }

  /** The chart settings: the status line's indicator switches (titles, inputs, values). */
  /** @internal */ chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS

  setChartSettings(settings: ChartSettings): void {
    this.chartSettings = settings
  }

  /** Data for the DOM legend rows: one entry per applied indicator. */
  legendRows(): IndicatorLegendRow[] {
    return legend.legendRows(this)
  }
}
