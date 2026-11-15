import type { Candle } from '../../core/types'
import { PriceScale, formatPaneValue, formatPrice } from '../../chart/scales'
import { DEFAULT_CHART_SETTINGS, type ChartSettings } from '../../chart/themes'
import type { Layer, PaneScaleHandle, PriceExtents, SurfaceFrame } from '../../surface/types'
import { customScriptId, type CustomIndicatorScript, type CustomIndicatorStatus } from '../custom-ids'
import { definedIndicator, onDefinedIndicatorsChange } from '../extras'
import { presetRuntime, type ScriptRuntime } from '../script-runtime-slot'
import { effectivePlacement, indicatorLabel, isOnInterval, paneSideOf, type ComputedIndicator, type IndicatorInstance } from '../runtime'
import { dividersOf, layoutPanes, sequenceOf, type PaneLayout } from '../../panes/pane-layout'
import type { RunContext, ScriptDataset, ScriptPool } from '../scripting/pool'
import type { ScriptRequestHost } from '../request-host'
import { type IndicatorDef, type IndicatorPlacement, type IndicatorResult, type IndicatorStrategy } from '../types'
import { type StyledParts } from '../style'
import { DRAG_TO_MOVE, NEW_PANE_STRIP, PLOT_HIT_RADIUS, PREVIEW_UID, TOUCH_PLOT_HIT_RADIUS } from './constants'
import { applyInstanceColor } from './instance-style'
import { plotNear } from './hit-test'
import type { ChartAlertCondition, IndicatorLayerEntry, IndicatorLegendRow, IndicatorPaneRegion, IndicatorReadings, PaneControl, ScaleAdjust } from './types'
import * as scheduling from './scheduling'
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
  /** Script runs that went over the time budget, by uid: not restarted for the same code and inputs. */
  private stalledRuns = new Map<string, { key: string; message: string }>()
  /** The last failure each indicator logged, so the console hears it once. */
  private loggedFailures = new Map<string, string>()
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
  private customGeneration = 0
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
  private pool: ScriptPool | null = null
  private poolReleased = false
  private dataset: ScriptDataset | null = null
  private destroyed = false
  /** Where request() gets the other markets and time frames a script asks for. */
  /** @internal */ requestHost: ScriptRequestHost | null = null
  /** What changed in the candles since the dataset was last built: only
   *  their newest bars ('tail', a live tick: the dataset takes in just those
   *  and workers are sent just those), anything more ('full'), or
   *  nothing. Instance or script changes rerun on the same candles, so
   *  workers keep their copy. */
  /** @internal */ candlesDirty: 'none' | 'tail' | 'full' = 'full'
  /** An edit saved or reverted, or a script's declare pass landed: rerun on the same candles. */
  /** An indicator defined or redefined (a script edit, a declare pass, a run-time definition): rerun on the same candles. */
  private readonly definitionsChanged = (): void => {
    if (this.instances.length > 0 || this.customPreview) this.recompute()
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
    this.recompute()
  }

  setCustomPreview(script: CustomIndicatorScript | null): void {
    this.customPreview = script ? { ...script } : null
    if (!script) this.customStatusChanged?.({ scriptId: '', state: 'idle', message: 'Preview stopped' })
    this.recompute()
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
    this.customGeneration += 1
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
    this.repaint?.()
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

  /** The picked indicator's plot carries small square handles, as the usual does. */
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

  /** @internal */ recompute(): void {
    this.lastCompute = performance.now()
    const generation = ++this.customGeneration
    const source = this.candles as Candle[]
    // Queued script runs from the previous pass are now stale.
    this.pool?.cancel(this)
    // Without the runtime there's no dataset: it's built whole when the runtime comes.
    if (this.candlesDirty !== 'none' && this.dataset) {
      if (this.candlesDirty === 'tail') this.dataset.updateTail(source)
      else this.dataset.update(source)
      this.candlesDirty = 'none'
    }
    const live = new Set<string>()
    for (const instance of this.instances) {
      live.add(instance.uid)
      const scriptId = customScriptId(instance.id)
      if (scriptId) {
        const script = this.customScripts.get(scriptId)
        if (script && this.runtime) this.runScript(this.runtime.customIndicatorDefinition(script), script.name, script.source, instance, generation, null)
        else this.results.delete(instance.uid)
        continue
      }
      const definition = this.definitionOf(instance.id)
      if (!definition) {
        this.results.delete(instance.uid)
        continue
      }
      const label = indicatorLabel(definition, instance.params)
      if (definition.needsVolume && !this.hasVolume()) {
        // Feeds without real volume (some forex and index sources) would give
        // a flat or meaningless line; say so instead, as the original does.
        this.results.set(instance.uid, { instance, definition, label, outputs: [], notice: 'No volume data' })
        continue
      }
      if (definition.script && this.pool) {
        this.runScript(definition, label, definition.script.source, instance, generation, null, definition.script.hash)
        continue
      }
      try {
        const result = definition.run ? definition.run(source, instance.params) : { outputs: definition.compute(source, instance.params), levels: [], levelFills: [] }
        this.results.set(instance.uid, { instance, definition, label, ...result, bars: source.length })
      } catch (error) {
        this.results.delete(instance.uid)
        console.warn(`[candl] indicator ${definition.id} failed`, error)
      }
    }
    if (this.customPreview && this.runtime) {
      const script = this.customPreview
      live.add(PREVIEW_UID)
      this.customStatusChanged?.({ scriptId: script.id, state: 'running', message: 'Compiling live preview…' })
      this.runScript(this.runtime.customIndicatorDefinition(script), script.name, script.source, {
        uid: PREVIEW_UID,
        id: `custom:${script.id}`,
        params: {},
      }, generation, script)
    }
    for (const uid of this.results.keys()) if (!live.has(uid)) this.results.delete(uid)
    this.publish()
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

  /**
   * Runs a script in the worker pool and publishes its result as soon as it
   * arrives, so one slow script doesn't hold up the rest. `preview` is the
   * custom script being edited, which reports status to the editor.
   */
  private runScript(
    definition: IndicatorDef,
    label: string,
    source: string,
    instance: IndicatorInstance,
    generation: number,
    preview: CustomIndicatorScript | null,
    hash?: string,
  ): void {
    const runtime = this.runtime
    const dataset = this.dataset
    if (!this.pool || !runtime || !dataset) {
      if (preview) this.customStatusChanged?.({ scriptId: preview.id, state: 'error', message: 'Custom indicators are unavailable in this browser.' })
      this.results.delete(instance.uid)
      return
    }
    // A run that went over the time budget isn't started again for the same
    // code and inputs: every candle tick restarted it (a worker spinning at
    // 100% while the editor said "Compiling…" for ever). New code runs.
    const runKey = `${hash ?? source}|${JSON.stringify(instance.params)}`
    const stalled = this.stalledRuns.get(instance.uid)
    if (stalled && stalled.key === runKey) {
      if (preview) this.customStatusChanged?.({ scriptId: preview.id, state: 'error', message: stalled.message })
      else this.results.set(instance.uid, { instance, definition, label, outputs: [], notice: stalled.message, failed: true })
      return
    }
    const bars = this.candles.length
    const failed = (error: unknown): void => {
      const message = error instanceof Error ? error.message : 'Indicator script failed.'
      // Where in the script it was, for the editor to mark.
      const place = error instanceof runtime.ScriptError && error.line !== undefined ? { line: error.line, column: error.column ?? 1 } : {}
      // Over budget: remembered even when a newer pass has started meanwhile,
      // so that pass (and the next tick's) doesn't start it again.
      const overBudget = message.startsWith('Stopped: took more than')
      if (overBudget) this.stalledRuns.set(instance.uid, { key: runKey, message: `${message} Change the code to run it again.` })
      if (generation !== this.customGeneration && !overBudget) return
      if (preview) {
        if (this.customPreview?.id === preview.id && this.customPreview.source === preview.source) {
          this.customStatusChanged?.({ scriptId: preview.id, state: 'error', message: overBudget ? `${message} Change the code to run it again.` : message, ...place })
        }
      } else {
        // The failure shows in the indicator's legend row; the console hears it once.
        this.results.set(instance.uid, { instance, definition, label, outputs: [], notice: `Error: ${message}`, failed: true })
        if (this.loggedFailures.get(instance.uid) !== message) {
          this.loggedFailures.set(instance.uid, message)
          console.warn(`[candl] indicator ${instance.id} failed: ${message}`)
        }
      }
      this.publish()
    }
    const pool = this.pool
    // A script that calls request() runs twice: once to say what it asks for, once with those series lined up
    // with the chart's bars (the others are fetched in between, on this side of the worker).
    const runWithRequests = async (): Promise<{ result: IndicatorResult; problems: string[] }> => {
      const chart = this.requestHost?.chart()
      const context: RunContext = chart ? { symbol: chart.symbol, interval: chart.interval } : {}
      const version = dataset.version
      const first = await pool.run(this, source, instance.params, dataset, hash, context)
      if (!first.requests || first.requests.length === 0 || !this.requestHost) return { result: first, problems: [] }
      const found = await this.requestHost.resolve(first.requests, dataset.columns.time)
      // The bars changed while the others were fetched: a run for the new ones is already on its way.
      if (dataset.version !== version || generation !== this.customGeneration) throw new runtime.CancelledError()
      const second = await pool.run(this, source, instance.params, dataset, hash, { ...context, resolved: found.series })
      return { result: second, problems: Object.values(found.problems) }
    }
    runWithRequests().then(({ result, problems }) => {
      this.stalledRuns.delete(instance.uid)
      if (generation !== this.customGeneration) return
      const outputs = result.outputs
      this.results.set(instance.uid, {
        instance, definition, label, outputs, levels: result.levels, levelFills: result.levelFills, shapes: result.shapes, bars,
        ...(problems.length > 0 ? { notice: problems[0] } : {}),
        ...(result.alerts ? { alerts: result.alerts } : {}),
        ...(result.strategy ? { strategy: result.strategy } : {}),
      })
      if (preview) {
        const shapeCount = result.shapes ? result.shapes.markers.length + result.shapes.lines.length + result.shapes.labels.length + result.shapes.boxes.length : 0
        const empty = outputs.length === 0 && result.levels.length === 0 && shapeCount === 0
        this.customStatusChanged?.(empty
          ? { scriptId: preview.id, state: 'error', message: 'No output. Call plot(), histogram(), fill(), hline() or a shape function.' }
          : {
              scriptId: preview.id,
              state: 'ready',
              message: `Live preview · ${outputs.length} ${outputs.length === 1 ? 'output' : 'outputs'}${shapeCount > 0 ? ` · ${shapeCount} shapes` : ''}`,
              outputCount: outputs.length,
            })
      }
      this.publish()
    }, (error: unknown) => {
      if (error instanceof runtime.CancelledError) return
      // A script that doesn't parse never ran, so nothing says where its mistake is: it's parsed here to find the place.
      if (error instanceof runtime.ScriptError && error.kind === 'SyntaxError' && error.line === undefined) {
        void import('../scripting/syntax-locate').then(({ locateSyntaxError }) => locateSyntaxError(source)).then(
          (position) => failed(error.at(position)),
          () => failed(error),
        )
        return
      }
      failed(error)
    })
  }

  /** Whether the loaded candles carry real volume (some feeds report none). */
  private hasVolume(): boolean {
    const candles = this.candles
    if (candles.length === 0) return true // nothing loaded yet: don't claim there's no volume
    for (let i = candles.length - 1, seen = 0; i >= 0 && seen < 500; i--, seen++) {
      if (candles[i].volume > 0) return true
    }
    return false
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
