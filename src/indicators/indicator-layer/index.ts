import type { Candle } from '../../core/types'
import { drawGridRows } from '../../chart/grid'
import { PriceScale, formatPaneValue, formatPrice, paneAxisFormatter } from '../../chart/scales'
import { contrastRatio, ensureContrast } from '../../chart/contrast'
import { DEFAULT_CHART_SETTINGS, scaleFont, type ChartSettings } from '../../chart/themes'
import type { Layer, PaneScaleHandle, PriceExtents, SurfaceFrame } from '../../surface/types'
import type { IntervalVisibility } from '../../chart/interval-visibility'
import {
  customIndicatorDefinition,
  customScriptId,
  type CustomIndicatorScript,
  type CustomIndicatorStatus,
} from '../custom'
import { getIndicator, onIndicatorDefinitionsChange } from '../index'
import { effectivePlacement, indicatorLabel, isOnInterval, paneSideOf, type ComputedIndicator, type IndicatorInstance } from '../runtime'
import { COLLAPSED_PANE_HEIGHT, MIN_PANE_HEIGHT, dividersOf, layoutPanes, resizeAt, sequenceOf, type PaneLayout } from '../../panes/pane-layout'
import { CancelledError, ScriptDataset, releaseScriptPool, retainScriptPool, type RunContext } from '../scripting/pool'
import type { ScriptRequestHost } from '../request-host'
import { ScriptError } from '../scripting/script-error'
import { orderFillsCondition } from '../scripting/order-fills'
import { isColorsOnly, type IndicatorAlertCondition, type IndicatorDef, type IndicatorOutput, type IndicatorPlacement, type IndicatorResult, type IndicatorStrategy } from '../types'
import { drawShapes } from '../shapes-render'
import { applyStyles, opaque, type StyledParts, plotTitle } from '../style'
import { drawNameTag, drawOutlinedTag, rightmostBarOnScreen } from '../../surface/layers/axis-tags'

const PREVIEW_UID = '__custom-preview__'
/** How far past the last candle a forward-shifted plot can reach (validate.ts caps offsets at this). */
const MAX_FORWARD_BARS = 500

const RECOMPUTE_THROTTLE_MS = 1_000
/** How near (px) a press must land to a plot to pick its indicator. */
const PLOT_HIT_RADIUS = 6
const TOUCH_PLOT_HIT_RADIUS = 14
/** With no panes yet, the price chart's bottom strip is where a drag makes one. */
const NEW_PANE_STRIP = 48
/** Dragging a plot between the price chart and the panes. Held back for now
 *  (the Layers panel's "Move to" does the job); true brings it back. */
const DRAG_TO_MOVE = false

/** A condition a script on the chart raises, as New alert offers it. */
export interface ChartAlertCondition extends IndicatorAlertCondition {
  uid: string
  /** The indicator's name on the chart. */
  indicator: string
  /** What a script alert runs: the script as it is now and the inputs it ran with. */
  script: { name: string; source: string; params: Record<string, number> }
}

export class IndicatorLayer implements Layer {
  private candles: readonly Candle[] = []
  private instances: IndicatorInstance[] = []
  private computed: ComputedIndicator[] = []
  private priceTagBand: (() => { top: number; bottom: number } | null) | null = null
  private mainTagBands: Array<{ top: number; bottom: number }> = []
  private barColorSeries: (string | null)[][] | null = null
  /** Right edge (bar index) of the last frame drawn; bounds forward-shifted extents. */
  private lastViewEnd = 0
  /** Latest result per instance uid. Script results land here as each one
   *  finishes; an instance keeps its previous result until the new one arrives. */
  private results = new Map<string, ComputedIndicator>()
  private repaint: (() => void) | null = null
  private paneCountChanged: ((count: number) => void) | null = null
  /** Top of each pane indicator's own pane in the last frame, by uid. */
  private paneTops = new Map<string, number>()
  /** Each pane drawn in the last frame, with the scale it was drawn on. */
  private drawnPanes: IndicatorPaneRegion[] = []
  /** The market's price decimals: readings of indicators drawn in prices use them. */
  private pricePrecision = 2
  /** Script runs that went over the time budget, by uid: not restarted for the same code and inputs. */
  private stalledRuns = new Map<string, { key: string; message: string }>()
  /** The last failure each indicator logged, so the console hears it once. */
  private loggedFailures = new Map<string, string>()
  /** Each pane's height (px) by uid, as the user left it; absent: the default. */
  private paneHeightMap = new Map<string, number>()
  /** Panes folded to a strip for their legend, by uid. */
  private collapsedPanes = new Set<string>()
  /** Where the price chart started in the last layout (the legends follow it). */
  private mainTop = 0
  private mainBottom = 0
  /** Panes whose scale was adjusted by hand (dragging its axis, then the
   *  pane), by uid: stretch about the middle, and shift in pane heights. */
  private paneAdjust = new Map<string, ScaleAdjust>()
  /** The candle under the crosshair, which the legend reads; null: the latest. */
  private hoverIndex: number | null = null
  /** Double-click: 'main' gives the price chart every pane's height; a pane
   *  indicator's uid gives that pane the whole chart. */
  private maximized: 'main' | string | null = null
  private lastFrame: SurfaceFrame | null = null
  private legendLayoutListener: (() => void) | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastCompute = 0
  private enabled = true
  private customScripts = new Map<string, CustomIndicatorScript>()
  private customPreview: CustomIndicatorScript | null = null
  private customGeneration = 0
  private customStatusChanged: ((status: CustomIndicatorStatus) => void) | null = null
  /** The chart's interval: indicators set to show on some intervals only follow it. */
  private currentIntervalMs = 0
  /** The indicator picked on the chart (its plot pressed), by uid. */
  private selectedUid: string | null = null
  private selectListener: ((uid: string | null) => void) | null = null
  private moveListener: ((uid: string, placement: IndicatorPlacement) => void) | null = null
  /** Where each indicator was drawn in the last frame and on what scale, for
   *  picking it by its plot. Later entries were drawn on top. */
  private plotted: Array<{ indicator: ComputedIndicator; top: number; bottom: number; scale: PriceScale }> = []
  /** A press on a plot: becomes a drag once it moves, which can carry the
   *  indicator between the price chart and a pane of its own. */
  private drag: { uid: string; startX: number; startY: number; y: number; active: boolean } | null = null
  private readonly pool = retainScriptPool()
  private poolReleased = false
  private readonly dataset = new ScriptDataset()
  /** Where request() gets the other markets and time frames a script asks for. */
  private requestHost: ScriptRequestHost | null = null
  /** What changed in the candles since the dataset was last built: only
   *  their newest bars ('tail', a live tick: the dataset takes in just those
   *  and workers are sent just those), anything more ('full'), or
   *  nothing. Instance or script changes rerun on the same candles, so
   *  workers keep their copy. */
  private candlesDirty: 'none' | 'tail' | 'full' = 'full'
  /** An edit saved or reverted, or a script's declare pass landed: rerun on the same candles. */
  private readonly offDefinitions = onIndicatorDefinitionsChange(() => {
    if (this.instances.length > 0 || this.customPreview) this.recompute()
  })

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
    const previous = this.candles
    this.candles = candles
    if (this.instances.length === 0 && !this.customPreview) {
      this.candlesDirty = 'full'
      return
    }
    // Only a live tick (the newest bar changes, or one is added) waits for
    // the throttle. A replay cut, a new market or history paged in makes the
    // results on screen wrong now: recompute at once. Results for another
    // market go first, so they're never drawn over these candles.
    const sameStart = previous.length > 0 && candles.length > 0 && previous[0].time === candles[0].time
    const tick = sameStart && (candles.length === previous.length || candles.length === previous.length + 1)
    // The candle layer changes its own array in place only for a live bar; anything else (a snapshot again, history
    // paged in, far history let go, a replay step) hands over a new one, and the dataset is built again from it.
    if (!tick || candles !== previous) this.candlesDirty = 'full'
    else if (this.candlesDirty === 'none') this.candlesDirty = 'tail'
    if (!tick) {
      const sameEnd = previous.length > 0 && candles.length > 0 && previous[previous.length - 1].time === candles[candles.length - 1].time
      if (!sameStart && !sameEnd) {
        this.results.clear()
        this.publish()
      }
      if (this.timer !== null) {
        clearTimeout(this.timer)
        this.timer = null
      }
      this.recompute()
      return
    }
    const elapsed = performance.now() - this.lastCompute
    if (elapsed >= RECOMPUTE_THROTTLE_MS) {
      this.recompute()
      return
    }
    if (this.timer !== null) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.recompute()
    }, RECOMPUTE_THROTTLE_MS - elapsed)
  }

  setInstances(instances: readonly IndicatorInstance[]): void {
    const before = computeKey(this.instances)
    this.instances = instances.map((instance) => ({
      ...instance,
      uid: instance.uid || instance.id,
      params: { ...instance.params },
      hidden: instance.hidden === true,
    }))
    if (this.selectedUid !== null && !this.instances.some((instance) => instance.uid === this.selectedUid)) this.select(null)
    // Only the look changed (a colour, a style, what shows where): drawn
    // again from the last run, at once, without running the scripts again.
    if (this.results.size > 0 && computeKey(this.instances) === before) {
      this.publish()
      return
    }
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.recompute()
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
    this.offDefinitions()
    this.pool?.cancel(this)
    this.pool?.drop(this.dataset)
    if (!this.poolReleased) {
      this.poolReleased = true
      releaseScriptPool()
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
    if (!this.enabled) return null
    let min = Infinity
    let max = -Infinity
    for (const indicator of this.computed) {
      // Only overlays on the price scale: a pane indicator moved here keeps its own.
      if (indicator.definition.placement !== 'overlay' || this.placementOf(indicator) !== 'overlay' || !this.isShown(indicator.instance)) continue
      for (const output of indicator.outputs) {
        if (isColorsOnly(output.style)) continue
        // The surface clamps `to` to the last candle; when that's in view, a
        // forward-shifted plot counts up to the right edge of the last frame
        // drawn (not all 500 projected bars, which would squash the price axis).
        const end = this.drawEnd(indicator, to >= this.candles.length - 1
          ? Math.min(output.values.length - 1, Math.max(to, this.lastViewEnd))
          : Math.min(to, output.values.length - 1))
        for (let index = Math.max(0, from); index <= end; index += 1) {
          const value = output.values[index]
          if (value === null || !Number.isFinite(value)) continue
          min = Math.min(min, value)
          max = Math.max(max, value)
          const fillValue = output.fillTo?.[index]
          if (fillValue !== null && fillValue !== undefined && Number.isFinite(fillValue)) {
            min = Math.min(min, fillValue)
            max = Math.max(max, fillValue)
          }
        }
      }
    }
    return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
  }

  /**
   * The tints the overlay indicators put behind the bars (the classic bgcolor), under the candles: the pane
   * registers this as a layer of its own below the candle layer. A pane indicator's are drawn in its pane.
   */
  renderBackground(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    if (!this.enabled || this.computed.length === 0 || this.candles.length === 0 || frame.plotHeight < 1) return
    const tinted = this.computed.filter((indicator) => this.isShown(indicator.instance) && this.placementOf(indicator) === 'overlay'
      && indicator.outputs.some((output) => output.style === 'bgcolor'))
    if (tinted.length === 0) return
    const from = Math.max(0, Math.floor(frame.ts.view.start))
    const to = Math.ceil(frame.ts.view.end)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, frame.plotTop, frame.plotWidth, frame.plotHeight)
    ctx.clip()
    for (const indicator of tinted) drawBackgroundTints(ctx, indicator, from, to, frame, frame.plotTop, frame.plotHeight)
    ctx.restore()
  }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    this.lastFrame = frame
    this.drawnPanes = []
    this.plotted = []
    this.layOutPaneLegends(frame)
    if (!this.enabled || this.computed.length === 0 || this.candles.length === 0) return
    const from = Math.max(0, Math.floor(frame.ts.view.start))
    // Unclamped on the right: plots shifted forward (Ichimoku) extend past the
    // last candle; each output stops at its own length.
    const to = Math.ceil(frame.ts.view.end)
    this.lastViewEnd = to
    if (to < from || from > this.candles.length + MAX_FORWARD_BARS) return

    const visible = this.computed.filter((indicator) => this.isShown(indicator.instance))
    const overlays = visible.filter((indicator) => this.placementOf(indicator) === 'overlay')
    if (overlays.length > 0 && frame.plotHeight >= 1) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, frame.plotTop, frame.plotWidth, frame.plotHeight)
      ctx.clip()
      for (const shown of overlays) {
        const indicator = onBackground(inCandleColours(shown, frame.colors), frame.colors.bg)
        // A pane indicator moved over the price chart draws on its own scale,
        // fitted to the chart's height, with no axis of its own.
        const scale = indicator.definition.placement === 'overlay' ? frame.priceScale : paneScale(indicator, from, to, frame.plotTop, frame.plotHeight)
        drawLevels(ctx, indicator, frame, scale, 0, frame.plotWidth)
        const end = this.drawEnd(indicator, to)
        for (const output of indicator.outputs) drawIndicatorOutput(ctx, output, from, end, frame, scale)
        for (const output of indicator.outputs) if (output.priceLine) drawPlotPriceLine(ctx, output, frame, scale, this.candles.length - 1)
        if (indicator.shapes) drawShapes(ctx, indicator.shapes, frame, scale, from, end, indicator.definition.placement === 'overlay' ? this.candles : null, frame.plotWidth)
        this.plotted.push({ indicator, top: frame.plotTop, bottom: frame.plotTop + frame.plotHeight, scale })
      }
      ctx.restore()
    }

    const maximized = this.maximizedTarget(this.visiblePanes())
    for (const { indicator: shown, top, height, side } of this.slots(frame.contentHeight)) {
      // A collapsed pane is a strip for its legend: nothing drawn in it.
      if (this.collapsedPanes.has(shown.instance.uid) && maximized !== shown.instance.uid) continue
      const indicator = onBackground(inCandleColours(shown, frame.colors), frame.colors.bg)
      const scale = drawPane(ctx, indicator, from, this.drawEnd(indicator, to), frame, top, height, side === 'above', this.paneAdjust.get(indicator.instance.uid), indicator.definition.placement === 'overlay' ? (value) => this.reading(indicator, value) : undefined, this.candles.length - 1)
      if (scale) {
        this.drawnPanes.push({ id: indicator.instance.uid, top, bottom: top + height, scale })
        this.plotted.push({ indicator, top, bottom: top + height, scale })
      }
    }
    this.drawValueTags(ctx, frame)
    this.drawSelection(ctx, frame, from, to)
    this.drawDragTarget(ctx, frame)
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
  private drawValueTags(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    this.mainTagBands = []
    // Chart settings > Scales and lines > Indicators: their values on the scale, or not.
    if (!frame.settings.indicatorValueLabels) return
    const lastBar = this.candles.length - 1
    // Scrolled back past the last bar: each plot's value on the right-most bar
    // on screen instead, its tag outlined (it isn't the latest).
    const shownBar = rightmostBarOnScreen(frame, this.candles.length) ?? lastBar
    const back = shownBar < lastBar
    const readBar = back ? shownBar : lastBar
    const height = valueTagHeight(frame.settings.scaleTextSize)
    const groups = new Map<string, { top: number; bottom: number; tags: ValueTag[] }>()
    for (const entry of this.plotted) {
      const { indicator, scale } = entry
      if (indicator.instance.scaleLabels === false || indicator.notice) continue
      const onPrice = this.placementOf(indicator) === 'overlay'
      // A pane indicator moved over the price chart has no axis of its own.
      if (onPrice && indicator.definition.placement !== 'overlay') continue
      const key = onPrice ? 'main' : indicator.instance.uid
      const group = groups.get(key) ?? { top: entry.top, bottom: entry.bottom, tags: [] }
      groups.set(key, group)
      for (const output of indicator.outputs) {
        if (output.style === 'fill' || isColorsOnly(output.style)) continue
        const value = lastPlotValue(output, readBar)
        if (value === null) continue
        const y = scale.priceToY(value)
        if (y < entry.top || y > entry.bottom) continue
        group.tags.push({ y, color: tagColour(output, value, readBar), text: this.reading(indicator, value), name: plotTitle(output.name, indicator.definition), ...(back ? { outlined: true } : {}) })
      }
    }
    for (const [key, group] of groups) {
      // "No overlapping labels" moves them apart; off, each sits at its value.
      const placed = frame.settings.noOverlappingLabels
        ? spreadTags(group.tags, group.top, group.bottom, key === 'main' ? this.priceTagBand?.() ?? null : null, height)
        : group.tags
      for (const tag of placed) {
        drawValueTag(ctx, frame, tag, height)
        // Indicators name labels: the name in a tag of its own, just inside the chart.
        if (frame.settings.indicatorNameLabels && tag.name) drawNameTag(ctx, frame, tag.name, tag.y, tag.color, height)
      }
      if (key === 'main') this.mainTagBands = placed.map((tag) => ({ top: tag.y - height / 2, bottom: tag.y + height / 2 }))
    }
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
  private dropTarget(y: number): IndicatorPlacement {
    const frame = this.lastFrame
    if (!frame) return 'overlay'
    const bottom = frame.plotTop + frame.plotHeight
    const hasPanes = frame.contentHeight - frame.plotHeight >= 1
    const line = hasPanes ? bottom : bottom - NEW_PANE_STRIP
    return y > line || y < frame.plotTop ? 'pane' : 'overlay'
  }

  /** The picked indicator's plot carries small square handles, as the usual does. */
  private drawSelection(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, from: number, to: number): void {
    const entry = this.plotted.find((candidate) => candidate.indicator.instance.uid === this.selectedUid)
    if (!entry) return
    const output = entry.indicator.outputs.find((candidate) => candidate.style !== 'fill' && !isColorsOnly(candidate.style))
    if (!output) return
    const step = Math.max(1, Math.round(36 / Math.max(1, frame.ts.barSpacing())))
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, entry.top, frame.plotWidth, entry.bottom - entry.top)
    ctx.clip()
    ctx.fillStyle = frame.colors.bg
    ctx.strokeStyle = output.color
    ctx.lineWidth = 1
    const end = Math.min(to, output.values.length - 1)
    for (let index = Math.max(0, from - (from % step)); index <= end; index += step) {
      const value = output.values[index]
      if (!valid(value)) continue
      const x = Math.round(frame.ts.centerX(index))
      const y = Math.round(entry.scale.priceToY(value))
      ctx.fillRect(x - 2.5, y - 2.5, 5, 5)
      ctx.strokeRect(x - 2.5, y - 2.5, 5, 5)
    }
    ctx.restore()
  }

  /** While a plot is dragged: where it would go, shaded and named. */
  private drawDragTarget(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    const drag = this.drag
    if (!drag?.active) return
    const indicator = this.computed.find((entry) => entry.instance.uid === drag.uid)
    if (!indicator) return
    const target = this.dropTarget(drag.y)
    if (target === this.placementOf(indicator)) return
    const mainBottom = frame.plotTop + frame.plotHeight
    const hasPanes = frame.contentHeight - frame.plotHeight >= 1
    const top = target === 'overlay' ? frame.plotTop : hasPanes ? mainBottom : mainBottom - NEW_PANE_STRIP
    const bottom = target === 'overlay' ? mainBottom : hasPanes ? frame.contentHeight : mainBottom
    ctx.save()
    ctx.fillStyle = 'rgba(41, 98, 255, 0.10)'
    ctx.fillRect(0, top, frame.plotWidth, bottom - top)
    ctx.strokeStyle = 'rgba(41, 98, 255, 0.85)'
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1
    ctx.strokeRect(0.5, top + 0.5, frame.plotWidth - 1, bottom - top - 1)
    ctx.setLineDash([])
    const label = target === 'overlay' ? `Move ${indicator.label} to the main chart` : `Move ${indicator.label} to a new pane`
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(label).width + 20
    const centerY = top + (bottom - top) / 2
    ctx.fillStyle = 'rgba(41, 98, 255, 0.92)'
    ctx.beginPath()
    ctx.roundRect(frame.plotWidth / 2 - width / 2, centerY - 13, width, 26, 4)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, frame.plotWidth / 2, centerY)
    ctx.restore()
  }

  private placementOf(indicator: ComputedIndicator): IndicatorPlacement {
    return effectivePlacement(indicator.instance, indicator.definition)
  }

  /** On the chart now: not hidden, and set to show on this interval. */
  private isShown(instance: IndicatorInstance): boolean {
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
  private slots(contentHeight: number): Array<{ indicator: ComputedIndicator; top: number; height: number; side: 'above' | 'below' }> {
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
    const frame = this.lastFrame
    if (!frame) return
    const heights = resizeAt(this.layout(frame.contentHeight), frame.contentHeight, index, y)
    if (!heights) return
    for (const [uid, height] of Object.entries(heights)) {
      if (this.collapsedPanes.has(uid)) {
        // A collapsed pane keeps its height until its line is dragged: then it opens at the new one.
        const was = this.layout(frame.contentHeight).slots.find((slot) => slot.id === uid)?.height ?? COLLAPSED_PANE_HEIGHT
        if (Math.abs(height - was) < 1) continue
        this.collapsedPanes.delete(uid)
        this.paneHeightMap.set(uid, Math.round(Math.max(MIN_PANE_HEIGHT, height)))
        continue
      }
      this.paneHeightMap.set(uid, Math.round(height))
    }
    this.paneCountChanged?.(this.paneCount())
    this.repaint?.()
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
    const region = this.drawnPanes.find((entry) => y >= entry.top && y <= entry.bottom)
    if (!region) return null
    const uid = region.id
    const current = (): ScaleAdjust => this.paneAdjust.get(uid) ?? { zoom: 1, offset: 0 }
    const set = (next: ScaleAdjust): void => {
      this.paneAdjust.set(uid, next)
      this.repaint?.()
    }
    return {
      zoom: () => current().zoom,
      offset: () => current().offset,
      isAuto: () => !this.paneAdjust.has(uid),
      height: () => region.bottom - region.top,
      setZoom: (zoom) => set({ ...current(), zoom: Math.max(0.08, Math.min(20, zoom)) }),
      setOffset: (offset) => set({ ...current(), offset }),
      reset: () => {
        this.paneAdjust.delete(uid)
        this.repaint?.()
      },
    }
  }

  /** The last bar index `indicator` may draw to: a result computed from more
   *  bars than are loaded (a replay cut, before its recompute lands) stops at
   *  the last candle instead of showing what came after it. */
  private drawEnd(indicator: ComputedIndicator, to: number): number {
    return indicator.bars !== undefined && indicator.bars > this.candles.length ? Math.min(to, this.candles.length - 1) : to
  }

  /** The market's price decimals (set with the chart's, on each new market). */
  setPrecision(precision: number): void {
    this.pricePrecision = precision
  }

  /** A reading as the legend and Data window show it: an indicator that
   *  plots prices (moving averages, bands, VWAP…) at the market's precision,
   *  others (RSI, MACD, volume…) on their own terms. */
  private reading(indicator: ComputedIndicator, value: number): string {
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

  private recompute(): void {
    this.lastCompute = performance.now()
    const generation = ++this.customGeneration
    const source = this.candles as Candle[]
    // Queued script runs from the previous pass are now stale.
    this.pool?.cancel(this)
    if (this.candlesDirty !== 'none') {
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
        if (script) this.runScript(customIndicatorDefinition(script), script.name, script.source, instance, generation, null)
        else this.results.delete(instance.uid)
        continue
      }
      const definition = getIndicator(instance.id)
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
    if (this.customPreview) {
      const script = this.customPreview
      live.add(PREVIEW_UID)
      this.customStatusChanged?.({ scriptId: script.id, state: 'running', message: 'Compiling live preview…' })
      this.runScript(customIndicatorDefinition(script), script.name, script.source, {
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
    const conditions: ChartAlertCondition[] = []
    for (const instance of this.instances) {
      const result = this.results.get(instance.uid)
      if (!result || result.instance.id !== instance.id) continue
      // Only a script the user wrote raises conditions, and the alert keeps the script as it is now.
      const scriptId = customScriptId(instance.id)
      const source = scriptId ? this.customScripts.get(scriptId)?.source : undefined
      if (!source) continue
      const script = { name: result.label, source, params: { ...instance.params } }
      for (const condition of result.alerts ?? []) conditions.push({ ...condition, uid: instance.uid, indicator: result.label, script })
      // A strategy's order fills are one more, as the original offers on a strategy.
      if (result.strategy) {
        const symbol = this.requestHost?.chart()?.symbol ?? ''
        conditions.push({ ...orderFillsCondition(result.strategy.fills, this.candles.length, result.label, symbol), uid: instance.uid, indicator: result.label, script })
      }
    }
    return conditions
  }

  /** The reports of the strategies on this chart, in the order they were added. */
  strategyReports(): Array<{ uid: string; label: string; strategy: IndicatorStrategy }> {
    const reports: Array<{ uid: string; label: string; strategy: IndicatorStrategy }> = []
    for (const instance of this.instances) {
      const result = this.results.get(instance.uid)
      if (result?.strategy && result.instance.id === instance.id) reports.push({ uid: instance.uid, label: result.label, strategy: result.strategy })
    }
    return reports
  }

  /** Rebuild `computed` in instance order from the latest results, then repaint. */
  private publish(): void {
    const ordered: ComputedIndicator[] = []
    for (const instance of this.instances) {
      const result = this.results.get(instance.uid)
      // A result computed for an older version of this uid (e.g. re-added with
      // another id) must not be drawn under the new definition.
      if (result && result.instance.id === instance.id) ordered.push(styled(result, instance))
    }
    const preview = this.results.get(PREVIEW_UID)
    if (preview) ordered.push(preview)
    this.computed = ordered
    // Candle colors from barcolor outputs; a later indicator wins on the same bar.
    const barColors = ordered
      .filter((indicator) => this.isShown(indicator.instance))
      .flatMap((indicator) => indicator.outputs.filter((output) => output.style === 'barcolor' && output.colors))
    this.barColorSeries = barColors.length === 0 ? null : barColors.map((output) => output.colors as (string | null)[])
    this.paneCountChanged?.(this.enabled ? this.paneCount() : 0)
    this.repaint?.()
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
    if (!this.pool) {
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
      const place = error instanceof ScriptError && error.line !== undefined ? { line: error.line, column: error.column ?? 1 } : {}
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
      const version = this.dataset.version
      const first = await pool.run(this, source, instance.params, this.dataset, hash, context)
      if (!first.requests || first.requests.length === 0 || !this.requestHost) return { result: first, problems: [] }
      const found = await this.requestHost.resolve(first.requests, this.dataset.columns.time)
      // The bars changed while the others were fetched: a run for the new ones is already on its way.
      if (this.dataset.version !== version || generation !== this.customGeneration) throw new CancelledError()
      const second = await pool.run(this, source, instance.params, this.dataset, hash, { ...context, resolved: found.series })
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
      if (error instanceof CancelledError) return
      // A script that doesn't parse never ran, so nothing says where its mistake is: it's parsed here to find the place.
      if (error instanceof ScriptError && error.kind === 'SyntaxError' && error.line === undefined) {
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
    const volume = this.dataset.columns.volume
    if (volume.length === 0) return true // nothing loaded yet: don't claim there's no volume
    for (let i = volume.length - 1, seen = 0; i >= 0 && seen < 500; i--, seen++) {
      if (volume[i] > 0) return true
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
  private maximizedTarget(panes: readonly ComputedIndicator[]): 'main' | string | null {
    if (this.maximized === null || panes.length === 0) return null
    if (this.maximized === 'main') return 'main'
    return panes.some((indicator) => indicator.instance.uid === this.maximized) ? this.maximized : null
  }

  private visiblePanes(): ComputedIndicator[] {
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
    const frame = this.lastFrame
    if (!frame || !this.enabled) return []
    const panes = this.visiblePanes()
    const target = this.maximizedTarget(panes)
    const sequence = sequenceOf(panes.map((indicator) => ({ id: indicator.instance.uid, side: paneSideOf(indicator.instance) })))
    const labels = new Map(panes.map((indicator) => [indicator.instance.uid, indicator.label]))
    return this.layout(frame.contentHeight).slots.map(({ id, top, height }) => {
      const at = sequence.indexOf(id)
      return {
        uid: id,
        label: labels.get(id) ?? 'Pane',
        top,
        height,
        // Up or down past the next pane, or past the price chart to its other side.
        canMoveUp: target === null && at > 0,
        canMoveDown: target === null && at >= 0 && at < sequence.length - 1,
        collapsed: this.collapsedPanes.has(id) && target !== id,
        maximized: target === id,
      }
    })
  }

  /** The bar at canvas `x` in the last frame, and whether (`x`, `y`) is on
   *  that bar's volume: in a Volume pane, or under the top of an overlaid
   *  Volume's bar. Null: no bar there. */
  barAt(x: number, y: number): { index: number; volume: boolean } | null {
    const frame = this.lastFrame
    if (!frame || this.candles.length === 0 || x < 0 || x > frame.plotWidth) return null
    const index = Math.round(frame.ts.xToIndex(x) - 0.5)
    if (index < 0 || index >= this.candles.length) return null
    const volume = this.plotted.some(({ indicator, top, bottom, scale }) => {
      if (indicator.definition.id !== 'volume' || y < top || y > bottom) return false
      if (this.placementOf(indicator) === 'pane') return true
      const value = indicator.outputs[0]?.values[index]
      return valid(value) && y >= scale.priceToY(value)
    })
    return { index, volume }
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
    const frame = this.lastFrame
    const panes = this.visiblePanes()
    if (!frame || !this.enabled) return false
    if (this.maximizedTarget(panes) !== null) this.maximized = null
    else if (panes.length === 0) return false
    else if (y >= frame.plotTop && y < frame.plotTop + frame.plotHeight) this.maximized = 'main'
    else {
      const slots = this.layout(frame.contentHeight).slots
      const slot = slots.find(({ top, height }) => y >= top && y < top + height) ?? slots[slots.length - 1]
      this.maximized = slot.id
    }
    this.paneCountChanged?.(this.paneCount())
    this.repaint?.()
    return true
  }

  private paneCount(): number {
    return this.panesInView(this.computed.filter((indicator) => this.isShown(indicator.instance))).length
  }

  /** Called when a pane indicator's pane moves (added, removed, resized), so
   *  its legend row can follow it. */
  onLegendLayoutChange(listener: () => void): void {
    this.legendLayoutListener = listener
  }

  /** Where each visible pane indicator's own pane starts: the same split as
   *  render's panes below the main chart. */
  private layOutPaneLegends(frame: SurfaceFrame): void {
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
    return this.instances.map((instance) => {
      const result = this.results.get(instance.uid)
      const scriptId = customScriptId(instance.id)
      const script = scriptId ? this.customScripts.get(scriptId) : undefined
      const definition = result?.definition ?? (script ? customIndicatorDefinition(script) : getIndicator(instance.id))
      const label = result?.label ?? (definition ? (script ? script.name : indicatorLabel(definition, instance.params)) : instance.id)
      const firstPlot = result?.outputs.find((output) => output.style !== 'fill' && !isColorsOnly(output.style))
      return {
        uid: instance.uid,
        label,
        placement: effectivePlacement(instance, definition),
        side: paneSideOf(instance),
        movable: true,
        color: (instance.styles ? firstPlot?.color : undefined) ?? instance.color ?? firstPlot?.color ?? '#9aa0aa',
        hidden: instance.hidden === true,
        offInterval: !isOnInterval(instance, this.currentIntervalMs),
        intervalVisibility: instance.intervalVisibility ?? 'all',
        selected: instance.uid === this.selectedUid,
      }
    })
  }

  /** The candle the crosshair is on (null: none, so readings are the latest's). */
  getHoverIndex(): number | null {
    return this.hoverIndex
  }

  /** Each indicator's reading at candle `index`, plot by plot, for the Data Window. */
  readingsAt(index: number): IndicatorReadings[] {
    if (!this.enabled) return []
    return this.computed.filter((indicator) => indicator.instance.uid !== PREVIEW_UID).map((indicator) => ({
      uid: indicator.instance.uid,
      label: indicator.label,
      hidden: !this.isShown(indicator.instance),
      notice: indicator.notice,
      values: indicator.outputs
        .filter((output) => output.style !== 'fill' && !isColorsOnly(output.style))
        .map((output) => {
          const value = index < 0 ? null : output.values[Math.min(index, output.values.length - 1)]
          // A plot named after its indicator ("rsi") reads as the indicator's short name ("RSI").
          const own = [indicator.definition.id, indicator.definition.shortLabel].some((name) => name?.toLowerCase() === output.name.toLowerCase())
          return { name: own && indicator.definition.shortLabel ? indicator.definition.shortLabel : output.name, color: output.color, value: valid(value) ? this.reading(indicator, value) : '—' }
        }),
    }))
  }

  /** The chart settings: the status line's indicator switches (titles, inputs, values). */
  private chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS

  setChartSettings(settings: ChartSettings): void {
    this.chartSettings = settings
  }

  /** Data for the DOM legend rows: one entry per applied indicator. */
  legendRows(): IndicatorLegendRow[] {
    if (!this.enabled) return []
    const status = this.chartSettings
    const last = this.candles.length - 1
    const index = this.hoverIndex === null ? last : Math.min(last, this.hoverIndex)
    // A pane filling the chart is all there is to show; the rest stay listed, out of view.
    const target = this.maximizedTarget(this.visiblePanes())
    // With the panes folded away, a pane indicator's row leaves the legend
    // too (it used to join the overlays' list, its line nowhere to be seen).
    const shown = (indicator: ComputedIndicator): boolean => target === null
      || (target === 'main' ? this.placementOf(indicator) === 'overlay' : indicator.instance.uid === target)
    return this.computed.filter((indicator) => indicator.instance.uid !== PREVIEW_UID).map((indicator) => {
      // Fills shade between plots; their numbers aren't readings, so the legend skips them.
      const plots = indicator.outputs.filter((output) => output.style !== 'fill' && !isColorsOnly(output.style))
      const plotColour = candleColour(plots[0]?.color, indicator, this.lastFrame?.colors)
      return {
        id: indicator.instance.uid,
        // A copy whose plots were restyled shows its first plot's colour.
        color: (indicator.instance.styles ? plotColour : undefined) ?? indicator.instance.color ?? plotColour ?? indicator.outputs[0]?.color ?? '#9aa0aa',
        // Chart settings > Status line: titles (and their inputs) and values, or not.
        label: !status.legendIndicatorTitles ? '' : status.legendIndicatorInputs ? indicator.label : indicator.definition.shortLabel || indicator.label,
        values: indicator.notice ?? (index < 0 || indicator.instance.legendValues === false || !status.legendIndicatorValues ? '' : plots.map((output) => {
          const value = output.values[Math.min(index, output.values.length - 1)]
          return valid(value) ? this.reading(indicator, value) : '—'
        }).join('  ')),
        hidden: indicator.instance.hidden === true,
        // A script that failed: the row carries an error mark and says why.
        failed: indicator.failed === true,
        paneTop: this.paneTops.get(indicator.instance.uid),
        // Off this interval: out of the legend too (the Layers panel still lists it).
        offscreen: !shown(indicator) || !isOnInterval(indicator.instance, this.currentIntervalMs),
        ...(indicator.strategy ? { strategy: true } : {}),
      }
    })
  }
}

/** The built-in Volume's default teal and red: drawn in the chart's own
 *  candle colours instead, so volume bars match the candles above them. A
 *  colour changed in the script's source is kept. */
const VOLUME_DEFAULTS: Record<string, 'up' | 'down'> = { '#26a69a': 'up', '#ef5350': 'down' }

function candleColour(color: string | undefined, indicator: ComputedIndicator, colors: { up: string; down: string } | undefined): string | undefined {
  if (!color || !colors || indicator.definition.id !== 'volume') return color
  const side = VOLUME_DEFAULTS[color.toLowerCase()]
  return side ? colors[side] : color
}

/**
 * On a light chart, pale default lines (RSI's yellow MA, white levels) are
 * deepened until they stand out (3:1, the contrast lines need); on a dark
 * chart they're drawn as they are.
 */
function onBackground(indicator: ComputedIndicator, background: string): ComputedIndicator {
  if (contrastRatio(background, '#000000') < contrastRatio(background, '#ffffff')) return indicator
  let changed = false
  const outputs = indicator.outputs.map((output) => {
    if (!output.color || output.style === 'fill' || isColorsOnly(output.style)) return output
    const color = ensureContrast(output.color, background, 3)
    if (color === output.color) return output
    changed = true
    return { ...output, color }
  })
  return changed ? { ...indicator, outputs } : indicator
}

function inCandleColours(indicator: ComputedIndicator, colors: { up: string; down: string }): ComputedIndicator {
  if (indicator.definition.id !== 'volume') return indicator
  return { ...indicator, outputs: indicator.outputs.map((output) => ({ ...output, color: candleColour(output.color, indicator, colors) ?? output.color })) }
}

/** Palette override for repeat instances: only when the indicator is a single
 *  line; multi-output indicators keep their structural colors. */
/** What makes the scripts run again: an indicator added, removed or swapped, or its inputs changed. */
function computeKey(instances: readonly IndicatorInstance[]): string {
  return instances.map((instance) => `${instance.uid}|${instance.id}|${JSON.stringify(instance.params)}`).join('\n')
}

/** A run as `instance` has it drawn: its copy's colour, then its Style tab, and
 *  its legend label with or without its inputs. */
function styled(result: ComputedIndicator, instance: IndicatorInstance): ComputedIndicator {
  const parts = applyStyles({ outputs: applyInstanceColor(result.outputs, instance), levels: result.levels ?? [], levelFills: result.levelFills ?? [] }, instance.styles)
  const label = instance.legendInputs === false ? (result.definition.shortLabel || result.label) : result.label
  return { ...result, instance, label, ...parts }
}

/** A copy's palette colour on its one line (a second SMA in the next colour).
 *  New outputs: the run as the script drew it is kept for the Style tab. */
function applyInstanceColor(outputs: IndicatorOutput[], instance: IndicatorInstance): IndicatorOutput[] {
  const color = instance.color
  if (!color) return outputs
  const lines = outputs.filter((output) => (output.style ?? 'line') === 'line')
  if (lines.length !== 1) return outputs
  return outputs.map((output) => (output === lines[0] ? { ...output, color } : output))
}

export interface IndicatorLayerEntry {
  uid: string
  label: string
  /** Where it draws now (its own placement or where it was moved). */
  placement: 'overlay' | 'pane'
  /** For a pane: above or below the price chart. */
  side: 'above' | 'below'
  movable: boolean
  color: string
  hidden: boolean
  /** Not shown on this interval (its interval visibility). */
  offInterval: boolean
  intervalVisibility: IntervalVisibility
  /** Picked on the chart. */
  selected: boolean
}

export interface IndicatorReadings {
  uid: string
  label: string
  hidden: boolean
  /** Shown in place of values (e.g. "No volume data"). */
  notice?: string
  values: Array<{ name: string; color: string; value: string }>
}

/** An indicator's pane as drawn: canvas rows `top`..`bottom`, and its value
 *  scale (which maps straight to canvas y). `id` is the indicator's uid. */
/** One pane's place and state, for its hover buttons. */
export interface PaneControl {
  uid: string
  label: string
  /** Canvas y of its top, and its height. */
  top: number
  height: number
  canMoveUp: boolean
  canMoveDown: boolean
  collapsed: boolean
  maximized: boolean
}

export interface IndicatorPaneRegion {
  id: string
  top: number
  bottom: number
  scale: PriceScale
}

export interface IndicatorLegendRow {
  id: string
  color: string
  label: string
  values: string
  hidden: boolean
  /** The values are a script's error: the row carries an error mark. */
  failed?: boolean
  /** Top of the indicator's own pane (px from the chart's top) when it draws
   *  in one: its legend row goes there instead of the list over the chart. */
  paneTop?: number
  /** Out of view while another pane fills the chart (double-click). */
  offscreen?: boolean
  /** The script places orders: its row has a Report button. */
  strategy?: boolean
}

/**
 * The tints an indicator puts behind its bars (bgcolor): each tinted bar a band of its width, the full height of where
 * the indicator draws. The bands' edges are rounded alike, so neighbours meet without a seam or an overlap.
 */
function drawBackgroundTints(ctx: CanvasRenderingContext2D, indicator: ComputedIndicator, from: number, to: number, frame: SurfaceFrame, top: number, height: number): void {
  if (height <= 0) return
  const half = frame.ts.barSpacing() / 2
  for (const output of indicator.outputs) {
    if (output.style !== 'bgcolor' || !output.colors) continue
    const end = Math.min(to, output.colors.length - 1)
    for (let i = Math.max(0, from); i <= end; i++) {
      const color = output.colors[i]
      if (!color) continue
      const left = Math.round(frame.ts.centerX(i) - half)
      const right = Math.round(frame.ts.centerX(i) + half)
      if (right <= left) continue
      ctx.fillStyle = color
      ctx.fillRect(left, top, right - left, height)
    }
  }
}

function drawPane(
  ctx: CanvasRenderingContext2D,
  indicator: ComputedIndicator,
  from: number,
  to: number,
  frame: SurfaceFrame,
  top: number,
  height: number,
  /** Above the price chart: the line under it parts it from the price chart. */
  abovePrice = false,
  adjust?: ScaleAdjust,
  /** How its axis labels read; by default, one set of decimals for the axis. */
  format?: (value: number) => string,
  /** The last candle: where a plot's price line takes its value. */
  lastBar = to,
): PriceScale | null {
  if (height <= 0) return null
  const scale = paneScale(indicator, from, to, top, height, adjust)
  ctx.save()
  // Chart settings > Canvas: the pane separators' colour, and the horizontal grid.
  ctx.fillStyle = frame.colors.separator
  if (top >= 1) ctx.fillRect(0, Math.round(top), frame.width, 1)
  if (abovePrice) ctx.fillRect(0, Math.round(top + height) - 1, frame.width, 1)
  if (frame.settings.gridHorizontal) {
    drawGridRows(ctx, frame.colors.grid, scale.ticks().map((tick) => scale.priceToY(tick)), 0, frame.plotWidth, frame.settings.gridHorizontalStyle)
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top + 1, frame.plotWidth, Math.max(0, height - 1))
  ctx.clip()
  drawBackgroundTints(ctx, indicator, from, to, frame, top + 1, Math.max(0, height - 1))
  drawLevels(ctx, indicator, frame, scale, 0, frame.plotWidth)
  for (const output of indicator.outputs) drawIndicatorOutput(ctx, output, from, to, frame, scale)
  for (const output of indicator.outputs) if (output.priceLine) drawPlotPriceLine(ctx, output, frame, scale, lastBar)
  if (indicator.shapes) drawShapes(ctx, indicator.shapes, frame, scale, from, to, null, frame.plotWidth)
  ctx.restore()

  ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
  ctx.textAlign = 'left'
  ctx.fillStyle = frame.colors.mutedText
  // Level lines (RSI's 30 and 70) are labelled on the axis, and scale ticks
  // too close to one give way. Panes are short, so ticks come every ~30px
  // (the price chart's 45px left a 120px pane with a single label).
  const ticks = scale.ticks(0, PANE_TICK_SPACING)
  const label = format ?? paneAxisFormatter(ticks)
  const labelled: number[] = []
  for (const level of indicator.levels ?? []) {
    const y = scale.priceToY(level.value)
    if (y < top + 9 || y > top + height - 9) continue
    labelled.push(y)
    ctx.fillText(label(level.value), frame.plotWidth + 7, y)
  }
  for (const tick of ticks) {
    const y = scale.priceToY(tick)
    if (y < top + 9 || y > top + height - 9) continue
    if (labelled.some((other) => Math.abs(other - y) < 13)) continue
    labelled.push(y)
    ctx.fillText(label(tick), frame.plotWidth + 7, y)
  }
  ctx.restore()
  return scale
}

/** Roughly how far apart (px) an indicator pane's axis labels are. */
const PANE_TICK_SPACING = 30

/** A pane scale stretched about its middle (zoom) and shifted (offset, in its own heights). */
interface ScaleAdjust {
  zoom: number
  offset: number
}

function adjusted(top: number, height: number, lo: number, hi: number, adjust?: ScaleAdjust): PriceScale {
  if (!adjust) return new PriceScale(top, height, lo, hi)
  const mid = (lo + hi) / 2 + adjust.offset * (hi - lo)
  const half = ((hi - lo) / 2) * adjust.zoom
  return new PriceScale(top, height, mid - half, mid + half)
}

function paneScale(indicator: ComputedIndicator, from: number, to: number, top: number, height: number, adjust?: ScaleAdjust): PriceScale {
  const fixed = indicator.definition.range
  if (fixed) return adjusted(top, height, fixed[0], fixed[1], adjust)
  let min = Infinity
  let max = -Infinity
  let histogram = false
  for (const output of indicator.outputs) {
    if (isColorsOnly(output.style)) continue
    if ((output.style ?? 'line') === 'histogram') histogram = true
    const end = Math.min(to, output.values.length - 1)
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (value === null || !Number.isFinite(value)) continue
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  for (const level of indicator.levels ?? []) {
    min = Math.min(min, level.value)
    max = Math.max(max, level.value)
  }
  if (histogram) {
    if (min > 0) min = 0
    if (max < 0) max = 0
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0
    max = 1
  }
  if (min === max) {
    const padding = Math.abs(min) * 0.01 || 1
    min -= padding
    max += padding
  }
  const padding = (max - min) * 0.08
  return adjusted(top, height, min - padding, max + padding, adjust)
}

const DASHES: Record<'solid' | 'dashed' | 'dotted', number[]> = { solid: [], dashed: [4, 4], dotted: [1, 3] }

/** Level fills, then level lines: drawn under the plots. */
function drawLevels(ctx: CanvasRenderingContext2D, indicator: ComputedIndicator, frame: SurfaceFrame, scale: PriceScale, x0: number, x1: number): void {
  const fills = indicator.levelFills ?? []
  const levels = indicator.levels ?? []
  if (fills.length === 0 && levels.length === 0) return
  ctx.save()
  for (const fill of fills) {
    const y0 = scale.priceToY(fill.from)
    const y1 = scale.priceToY(fill.to)
    ctx.globalAlpha = fill.opacity
    ctx.fillStyle = fill.color
    ctx.fillRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0))
  }
  ctx.globalAlpha = 1
  ctx.lineWidth = 1
  for (const level of levels) {
    const y = Math.round(scale.priceToY(level.value)) + 0.5
    ctx.strokeStyle = level.color ?? frame.colors.mutedText
    ctx.globalAlpha = level.color ? 1 : 0.55
    ctx.setLineDash(DASHES[level.dash])
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawIndicatorOutput(
  ctx: CanvasRenderingContext2D,
  output: IndicatorOutput,
  from: number,
  to: number,
  frame: SurfaceFrame,
  scale: PriceScale,
): void {
  const style = output.style ?? 'line'
  // Colors for the candles or the background, drawn by them (see drawBackgroundTints).
  if (isColorsOnly(style)) return
  const end = Math.min(to, output.values.length - 1)
  if (style === 'circles' || style === 'cross') {
    const r = Math.max(1.5, Math.min(3, frame.ts.barSpacing() * 0.25))
    ctx.save()
    ctx.lineWidth = output.lineWidth ?? 1.5
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      const x = frame.ts.centerX(index)
      const y = scale.priceToY(value)
      const color = output.colors?.[index] ?? output.color
      if (style === 'circles') {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.moveTo(x - r, y)
        ctx.lineTo(x + r, y)
        ctx.moveTo(x, y - r)
        ctx.lineTo(x, y + r)
        ctx.stroke()
      }
    }
    ctx.restore()
    return
  }
  if (style === 'columns') {
    const width = Math.max(1, Math.floor(frame.ts.barSpacing() * 0.8))
    const bottom = scale.bottom
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      ctx.fillStyle = output.colors?.[index] ?? output.color
      fillBar(ctx, frame.ts.centerX(index) - width / 2, width, Math.min(bottom, scale.priceToY(value)), bottom, true)
    }
    return
  }
  if (style === 'fill') {
    const other = output.fillTo
    if (!other) return
    ctx.save()
    ctx.globalAlpha = output.fillOpacity ?? 0.15
    ctx.fillStyle = output.color
    let index = Math.max(0, from)
    while (index <= end) {
      if (!valid(output.values[index]) || !valid(other[index])) {
        index += 1
        continue
      }
      let last = index
      while (last + 1 <= end && valid(output.values[last + 1]) && valid(other[last + 1])) last += 1
      ctx.beginPath()
      ctx.moveTo(frame.ts.centerX(index), scale.priceToY(output.values[index] as number))
      for (let cursor = index + 1; cursor <= last; cursor += 1) ctx.lineTo(frame.ts.centerX(cursor), scale.priceToY(output.values[cursor] as number))
      for (let cursor = last; cursor >= index; cursor -= 1) ctx.lineTo(frame.ts.centerX(cursor), scale.priceToY(other[cursor] as number))
      ctx.closePath()
      ctx.fill()
      index = last + 1
    }
    ctx.restore()
    return
  }
  if (style === 'histogram') {
    const width = Math.max(1, Math.floor(frame.ts.barSpacing() * 0.6))
    const zero = Math.min(Math.max(scale.priceToY(0), scale.top), scale.bottom)
    const upColor = output.upColor ?? output.color
    const downColor = output.downColor ?? output.color
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      ctx.fillStyle = output.colors?.[index] ?? (value >= 0 ? upColor : downColor)
      fillBar(ctx, frame.ts.centerX(index) - width / 2, width, scale.priceToY(value), zero, value >= 0)
    }
    return
  }
  const start = Math.max(0, from - 1)
  const last = Math.min(output.values.length - 1, to + 1)
  // "Line" joins the values either side of a gap; "Line with breaks" breaks there.
  const bridge = output.bridgeGaps === true
  if (style === 'area') drawAreaShade(ctx, output, start, last, frame, scale, bridge)
  ctx.lineWidth = output.lineWidth ?? 1.5
  ctx.lineJoin = 'round'
  ctx.lineCap = output.lineStyle && output.lineStyle !== 'solid' ? 'butt' : 'round'
  ctx.setLineDash(output.lineStyle ? DASHES[output.lineStyle] : [])
  const step = style === 'stepline'
  // A segment takes the color of the bar it ends on; runs of one color share a path.
  let pathColor: string | null = null
  let prev: { x: number; y: number } | null = null
  ctx.beginPath()
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) {
      if (!bridge) prev = null
      continue
    }
    const point = { x: frame.ts.centerX(index), y: scale.priceToY(value) }
    const color = output.colors?.[index] ?? output.color
    if (color !== pathColor) {
      if (pathColor !== null) {
        ctx.strokeStyle = pathColor
        ctx.stroke()
      }
      ctx.beginPath()
      pathColor = color
      if (prev) ctx.moveTo(prev.x, prev.y)
    }
    if (prev) {
      // stepline: hold the previous value until this bar, then jump.
      if (step) ctx.lineTo(point.x, prev.y)
      ctx.lineTo(point.x, point.y)
    } else ctx.moveTo(point.x, point.y)
    prev = point
  }
  if (pathColor !== null) {
    ctx.strokeStyle = pathColor
    ctx.stroke()
  }
  ctx.setLineDash([])
  if (output.diamonds) drawStepDiamonds(ctx, output, start, last, frame, scale)
}

/** How strongly an Area plot shades the space under its line. */
const AREA_SHADE = 0.2

/** An Area plot's shading, from its line down to the bottom of its pane, run by
 *  run (or across gaps when it bridges them). */
function drawAreaShade(ctx: CanvasRenderingContext2D, output: IndicatorOutput, start: number, last: number, frame: SurfaceFrame, scale: PriceScale, bridge: boolean): void {
  ctx.save()
  ctx.globalAlpha = AREA_SHADE
  ctx.fillStyle = output.color
  const bottom = scale.bottom
  let run: Array<{ x: number; y: number }> = []
  const flush = (): void => {
    if (run.length > 1) {
      ctx.beginPath()
      ctx.moveTo(run[0].x, bottom)
      for (const point of run) ctx.lineTo(point.x, point.y)
      ctx.lineTo(run[run.length - 1].x, bottom)
      ctx.closePath()
      ctx.fill()
    }
    run = []
  }
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) {
      if (!bridge) flush()
      continue
    }
    run.push({ x: frame.ts.centerX(index), y: scale.priceToY(value) })
  }
  flush()
  ctx.restore()
}

/** "Step line with diamonds": a diamond on each bar where the value steps. */
function drawStepDiamonds(ctx: CanvasRenderingContext2D, output: IndicatorOutput, start: number, last: number, frame: SurfaceFrame, scale: PriceScale): void {
  const r = Math.max(2.5, Math.min(4, frame.ts.barSpacing() * 0.3))
  let before: number | null = null
  ctx.save()
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) continue
    if (before !== null && value !== before) {
      const x = frame.ts.centerX(index)
      const y = scale.priceToY(value)
      ctx.fillStyle = output.colors?.[index] ?? output.color
      ctx.beginPath()
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r, y)
      ctx.lineTo(x, y + r)
      ctx.lineTo(x - r, y)
      ctx.closePath()
      ctx.fill()
    }
    before = value
  }
  ctx.restore()
}

/** A plot's value on its last bar (or before, where it has none there). */
function lastPlotValue(output: IndicatorOutput, lastBar: number): number | null {
  for (let index = Math.min(lastBar, output.values.length - 1); index >= 0; index -= 1) {
    const value = output.values[index]
    if (valid(value)) return value
  }
  return null
}

interface ValueTag {
  y: number
  color: string
  text: string
  /** The plot's name, for its name label beside the tag. */
  name?: string
  /** Read off the right-most bar on screen, not the latest: an outline, not a solid tag. */
  outlined?: boolean
}

const VALUE_TAG_HEIGHT = 16

/** A value tag's colour: the plot's (a histogram's by the sign of its last bar),
 *  deep enough for white text, and solid. */
function tagColour(output: IndicatorOutput, value: number, lastBar: number): string {
  const own = output.colors?.[Math.min(lastBar, output.values.length - 1)]
    ?? (output.style === 'histogram' ? (value >= 0 ? output.upColor : output.downColor) : undefined)
    ?? output.color
  return ensureContrast(opaque(own), '#ffffff')
}

/** Tags moved apart so none covers another (or `avoid`, the live price tag),
 *  kept inside their axis between `top` and `bottom`. */
export function spreadTags(tags: readonly ValueTag[], top: number, bottom: number, avoid: { top: number; bottom: number } | null, height = VALUE_TAG_HEIGHT): ValueTag[] {
  const half = height / 2
  const sorted = tags.map((tag) => ({ ...tag })).sort((a, b) => a.y - b.y)
  for (let index = 0; index < sorted.length; index += 1) {
    let y = Math.max(sorted[index].y, top + half)
    if (index > 0) y = Math.max(y, sorted[index - 1].y + height)
    if (avoid && y + half > avoid.top && y - half < avoid.bottom) {
      // Above the price tag when it's closer to its top, else below it.
      y = y < (avoid.top + avoid.bottom) / 2 && (index === 0 || avoid.top - half >= sorted[index - 1].y + height)
        ? avoid.top - half
        : avoid.bottom + half
    }
    sorted[index].y = y
  }
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    let y = Math.min(sorted[index].y, bottom - half)
    if (index < sorted.length - 1) y = Math.min(y, sorted[index + 1].y - height)
    sorted[index].y = y
  }
  return sorted
}

/** A value tag's height for the scales' text size: 16 px at CandL's 11. */
function valueTagHeight(size: number): number {
  return Math.max(VALUE_TAG_HEIGHT, size + 5)
}

function drawValueTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, tag: ValueTag, height = VALUE_TAG_HEIGHT): void {
  const y = Math.round(tag.y)
  if (tag.outlined) {
    drawOutlinedTag(ctx, frame, y, height, tag.color, tag.text, scaleFont(frame.settings.scaleTextSize - 1))
    return
  }
  ctx.save()
  ctx.fillStyle = tag.color
  ctx.fillRect(frame.plotWidth + 1, y - height / 2, frame.width - frame.plotWidth - 1, height)
  ctx.fillStyle = '#fff'
  ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(tag.text, frame.plotWidth + 6, y)
  ctx.restore()
}

/** "Price line": a dotted line across the chart at the plot's last value. */
function drawPlotPriceLine(ctx: CanvasRenderingContext2D, output: IndicatorOutput, frame: SurfaceFrame, scale: PriceScale, lastBar: number): void {
  const value = lastPlotValue(output, lastBar)
  if (value === null) return
  const y = Math.round(scale.priceToY(value)) + 0.5
  ctx.save()
  ctx.strokeStyle = output.color
  ctx.lineWidth = 1
  ctx.setLineDash([2, 3])
  ctx.beginPath()
  ctx.moveTo(0, y)
  ctx.lineTo(frame.plotWidth, y)
  ctx.stroke()
  ctx.restore()
}

/** Whether `output`'s plot passes within `radius` px of (x, y) around bar `index`. */
function plotNear(output: IndicatorOutput, index: number, x: number, y: number, frame: SurfaceFrame, scale: PriceScale, radius: number): boolean {
  const style = output.style ?? 'line'
  if (style === 'fill' || isColorsOnly(style)) return false
  const at = (i: number): { x: number; y: number } | null => {
    const value = output.values[i]
    return valid(value) ? { x: frame.ts.centerX(i), y: scale.priceToY(value) } : null
  }
  const here = at(index)
  if (style === 'histogram' || style === 'columns') {
    if (!here) return false
    const zero = scale.priceToY(0)
    const halfWidth = Math.max(2, frame.ts.barSpacing() * 0.4)
    return Math.abs(x - here.x) <= halfWidth && y >= Math.min(zero, here.y) - radius && y <= Math.max(zero, here.y) + radius
  }
  if (!here) return false
  if (Math.hypot(x - here.x, y - here.y) <= radius) return true
  // Along the segments either side, so a steep line is easy to hit too.
  return [at(index - 1), at(index + 1)].some((other) => other !== null && segmentDistance(x, y, here, other) <= radius)
}

function segmentDistance(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length))
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy))
}

/** A bar from `baseY` to `tipY` with both ends snapped to whole pixels, so
 *  every bar stands on the same baseline (snapping its top and its height
 *  apart left some a pixel above or below the rest). One too short to see
 *  still shows a pixel, on its own side of the baseline (`up`: above it). */
function fillBar(ctx: CanvasRenderingContext2D, left: number, width: number, tipY: number, baseY: number, up: boolean): void {
  const tip = Math.round(tipY)
  const base = Math.round(baseY)
  const height = Math.max(1, Math.abs(base - tip))
  ctx.fillRect(Math.round(left), tip < base || (tip === base && up) ? base - height : base, width, height)
}

function valid(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value)
}
