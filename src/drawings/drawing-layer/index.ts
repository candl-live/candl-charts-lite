import { PickBuffer } from '../pick-buffer'
import { DEFAULT_CHART_SETTINGS, type ChartSettings } from '../../chart/themes'
import { UTC_CLOCK, type ZoneClock } from '../../chart/timezones'
import type { Candle } from '../../core/types'
import type { Layer, SurfaceFrame } from '../../surface/types'
import type { Drawing, DrawingGroupRef, DrawingKind, DrawingPoint, DrawingStylePatch, DrawingTool, FibonacciLevel } from '../types'
import { isDrawingKind } from '../types'
import type { DrawingTemplatePayload } from '../../templates/schema'
import { toolForDrawing } from '../tools'
import type { ElliottWaveSnapshot } from '../tools/elliott-shared'
import { measureHasSize, type MeasureState } from '../tools/measure'
import { slotAt } from '../tools/shared'
import type { DraftContext, DraftStage, TextEditAnchor, ToolHandle } from '../tools/types'
import { scopedStorageKey } from '../storage-key'
import type { IntervalVisibility } from '../../chart/interval-visibility'
import { LEGACY_STORAGE_KEY, type HandleHit, type DragState, type DrawingHistoryState, type SettingsSession, type DrawingBook, type DrawingLayerOptions, type DrawingPaneRegion, type SyncedCrosshair, type LegendStyle } from './model'
import type { PlacedDrawing } from './storage'
import { cloneDrawing, isDrawingOnInterval } from './drawing-utils'
import * as storage from './storage'
import * as history from './history'
import * as selection from './selection'
import * as restyle from './restyle'
import * as pointer from './pointer'
import * as placement from './placement'
import * as hitTest from './hit-test'
import * as render from './render'
import * as crosshair from './crosshair'
import * as legend from './legend'

export { slotAt } from '../tools/shared'
export { elliottLabelBelowScreen, type ElliottWaveSnapshot } from '../tools/elliott-shared'
export { STROKE_MIN_STEP, type SettingsSession, type DrawingLayerOptions, type DrawingPaneRegion, type SyncedCrosshair, type LegendStyle } from './model'
export { flushDrawingWrites, loadScopedDrawings, saveScopedDrawings, type PlacedDrawing, type TakenPaneDrawings, removePaneDrawings, takePaneDrawings, restorePaneDrawings, breakHistoryMerges, type MarketDrawings, listWorkspaceDrawings, removeScopeDrawings, countPaneDrawings, createDrawingId } from './storage'
export { cloneDrawing, normalizeDrawing, isDrawingOnInterval, isPersistedDrawing } from './drawing-utils'
export { readDrawings, parseDrawings, MAX_LINE_WIDTH } from './sanitize'
export { MAX_DRAWINGS, MAX_DRAWINGS_JSON, SAVE_DELAY_MS } from './model'

export class DrawingLayer implements Layer {
  /** @internal */
  readonly getCandles: () => readonly Candle[]
  /** @internal */
  currentIntervalMs: number
  /** @internal */
  readonly onSelectionChange: (drawing: Drawing | null) => void
  /** @internal */
  readonly onToolAutoReset: () => void
  readonly onDrawingPlaced: (kind: DrawingKind) => void
  /** @internal */
  readonly onDrawingsChange: (count: number) => void
  /** @internal */
  readonly onStorageFailure: (error: unknown) => void
  /** @internal */
  readonly onAddAlert: ((price: number) => void) | null
  /** @internal */
  readonly paneAt: (y: number) => { top: number; bottom: number; value: string } | null
  /** @internal */
  readonly onHoverIndexChange: (index: number | null) => void
  /** @internal */
  readonly onCrosshairMove: (point: SyncedCrosshair | null) => void
  /** @internal */
  readonly paneRegions: () => readonly DrawingPaneRegion[]
  /** @internal */
  readonly hoverTarget: (x: number, y: number) => string | null
  /** @internal */
  /** Another chart's crosshair, shown while the pointer isn't over this one. */
  syncedCrosshair: SyncedCrosshair | null = null
  /** @internal */
  lastReported: string | null = null
  /** @internal */
  /** The candle under the crosshair, as last reported to onHoverIndexChange. */
  hoverIndex: number | null = null
  /** @internal */
  /** Price under a press on the crosshair's ⊕, until the press ends. */
  addAlertPress: number | null = null
  /** @internal */
  storageKey: string
  /** @internal */
  book: DrawingBook
  /** @internal */
  selectedId: string | null = null
  /** @internal */
  extraSelectedIds = new Set<string>()
  /** @internal */
  clipboard: Drawing[] = []
  /** @internal */
  marquee: { x0: number; y0: number; x1: number; y1: number } | null = null
  /** @internal */
  /** A ⌘-press on a drawing, waiting to be a click (add it to the selection, or
   *  take it out:) or a drag (copy it, or the selection:). */
  modPress: { id: string; x: number; y: number } | null = null
  /** @internal */
  tool: DrawingTool = 'crosshair'
  /** @internal */
  magnetOn = true
  /** @internal */
  magnetStrength = 1
  /** @internal */
  magnetBypass = false
  /** @internal */
  hoverPos: { x: number; y: number } | null = null
  /** The cursor the last hover gave: a change of it may light something up. */
  /** @internal */ lastHoverCursor: string | null = null
  /** @internal */
  /** The drawing under the pointer, found once as the pointer moves (see hoverAt). */
  hoveredId: string | null = null
  /** @internal */
  /** Where the pointer is over the plot, whatever the tool (Alt+A's price). */
  pointerPos: { x: number; y: number } | null = null
  /** @internal */
  /** Lock vertical cursor line by time: the bar time the crosshair's vertical line stays on. */
  cursorLock: number | null = null
  /** @internal */
  /** Set while composing a chart snapshot — hides the crosshair and its
   *  price/time ruler tags so exports don't capture cursor-following chrome. */
  crosshairSuppressed = false
  /** @internal */
  /** Left edge of the OHLCV legend — the pane pushes it clear of the drawing
   *  rail only where the rail covers this pane (see setLegendInset). */
  legendInset = 8
  /** @internal */
  draft: Drawing | null = null
  /** @internal */
  draftMoved = false
  /** @internal */
  measure: MeasureState | null = null
  /** @internal */
  measureMoved = false
  /** @internal */
  /** How far a multi-press placement has got (see DrawingToolModule.draft). */
  draftStage: DraftStage = null
  /** @internal */
  /** Canvas position of the last point a 'stroke' draft (the brush) kept. */
  strokeAt: { x: number; y: number } | null = null
  /** @internal */
  drag: DragState | null = null
  /** @internal */
  dragHistory: DrawingHistoryState | null = null
  /** @internal */
  pricePrecision = 2
  /** @internal */
  chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS
  /** @internal */
  /** The whole chart's frame, from the last render. */
  baseFrame: SurfaceFrame | null = null
  /** @internal */
  /** The frame of the pane being worked in (see enterPane): the price chart's
   *  own, or an indicator pane's, whose row 0 is the pane's top. */
  frame: SurfaceFrame | null = null
  /** @internal */
  /** The pane `frame` is for: an indicator's uid, or undefined for the price chart. */
  activePane: string | undefined = undefined
  /** @internal */
  /** Each pane's drawings painted for picking (see pick-buffer.ts); null: no canvas here. */
  picks: Map<string, PickBuffer> | null = new Map()
  /** @internal */
  /** Each pane's drawings that show now, kept until the drawings or the interval change. */
  readonly paneLists = new Map<string, { version: number; intervalMs: number; drawings: Drawing[] }>()
  /** @internal */
  /** Set when a drawing painted for picking read the candles (see pickDrawing). */
  pickReadCandles = false
  /** @internal */
  /** Drawings whose paint threw, by id: each is reported once and left out. */
  readonly failedRenders = new Set<string>()
  /** @internal */
  /** Canvas y where the active pane's rows start. */
  activeTop = 0
  /** @internal */
  /** The pane the latest press started in: a drawing being placed, dragged
   *  or box-selected stays in it. */
  gesturePane: string | undefined = undefined
  /** @internal */
  readonly changeListeners = new Set<() => void>()
  /** @internal */
  readonly selectionListeners = new Set<() => void>()
  /** Where each drawing is in the list, by id; checked on every read (see findDrawing). */
  private readonly idIndex = new Map<string, number>()
  /** @internal */
  repaint: (() => void) | null = null
  /** @internal */
  /** The inline text editor (see onTextEdit). */
  textEditListener: ((id: string, isNew: boolean) => void) | null = null
  /** @internal */
  /** A drawing just placed for typing, and the undo depth its placement left. */
  newTextEntry: { id: string; undoDepth: number } | null = null

  constructor(options: DrawingLayerOptions) {
    this.getCandles = options.getCandles
    this.currentIntervalMs = options.intervalMs
    this.onSelectionChange = options.onSelectionChange ?? (() => undefined)
    this.onToolAutoReset = options.onToolAutoReset ?? (() => undefined)
    this.onDrawingPlaced = options.onDrawingPlaced ?? (() => undefined)
    this.onDrawingsChange = options.onDrawingsChange ?? (() => undefined)
    this.onStorageFailure = options.onStorageFailure ?? (() => undefined)
    this.onAddAlert = options.onAddAlert ?? null
    this.paneAt = options.paneAt ?? (() => null)
    this.onHoverIndexChange = options.onHoverIndexChange ?? (() => undefined)
    this.onCrosshairMove = options.onCrosshairMove ?? (() => undefined)
    this.paneRegions = options.paneRegions ?? (() => [])
    this.hoverTarget = options.hoverTarget ?? (() => null)
    this.storageKey = options.storageScope !== undefined ? scopedStorageKey(options.storageScope) : LEGACY_STORAGE_KEY
    this.book = this.openBook(options.storageScope !== undefined)
  }

  /** @internal */
  /** This instrument's drawings, shared with every other window showing it. */
  get drawings(): Drawing[] {
    return this.book.drawings
  }

  /** @internal */
  set drawings(drawings: Drawing[]) {
    this.book.drawings = drawings
    this.touch()
  }

  /** @internal */
  /** The drawings changed (one moved, restyled, added or gone): what was painted from them is out of date. */
  touch(): void {
    this.book.version += 1
  }

  /** @internal */
  /** The drawing with `id`, without walking the list. */
  findDrawing(id: string): Drawing | null {
    const drawings = this.book.drawings
    let at = this.idIndex.get(id)
    if (at === undefined || drawings[at]?.id !== id) {
      // The list was reordered, or gained or lost one: index it again.
      this.idIndex.clear()
      drawings.forEach((drawing, index) => this.idIndex.set(drawing.id, index))
      at = this.idIndex.get(id)
    }
    return at === undefined ? null : drawings[at]
  }

  /** Whether a drawing with `id` is on this instrument. */
  hasDrawing(id: string): boolean {
    return this.findDrawing(id) !== null
  }

  /** Every drawing's id, back to front (no copies made: see listDrawings for those). */
  drawingIds(): string[] {
    return this.book.drawings.map((drawing) => drawing.id)
  }

  /** @internal */
  /** The drawings on `pane` that show at this interval, back to front. */
  paneDrawings(pane: string | undefined): readonly Drawing[] {
    const key = pane ?? ''
    const cached = this.paneLists.get(key)
    const version = this.book.version
    if (cached && cached.version === version && cached.intervalMs === this.currentIntervalMs) return cached.drawings
    const drawings = this.book.drawings.filter((drawing) => drawing.pane === pane && this.isVisibleNow(drawing))
    this.paneLists.set(key, { version, intervalMs: this.currentIntervalMs, drawings })
    return drawings
  }

  onNeedsPaint(callback: () => void): void {
    this.repaint = callback
  }

  setPrecision(precision: number): void {
    this.pricePrecision = Math.max(0, Math.min(12, Math.floor(precision)))
    this.repaint?.()
  }

  /** Explicit settings push from the composition root — see setChartSettings
   *  on ChartSurface for the same rule. */
  setChartSettings(settings: ChartSettings): void {
    this.chartSettings = settings
    this.repaint?.()
  }

  /** Push the active chart interval (a timeframe switch) so every Elliott
   *  wave's intervalVisibility rule gets re-evaluated — both on the canvas
   *  (via repaint) and in a host's floating toolbar, which isn't
   *  canvas-rendered and only re-syncs on an onSelectionChange notification. */
  /** Hide (or restore) the crosshair + ruler for a chart snapshot. Triggers a
   *  repaint — the caller must wait a frame before capturing the canvas. */
  setLegendInset(px: number): void {
    if (px === this.legendInset) return
    this.legendInset = px
    this.repaint?.()
  }

  /** @internal */
  /** Room (px, from the plot's right edge) the OHLC legend leaves free: the
   *  chart's market tag sits there in a multi-chart layout. */
  legendReserve = 0

  setLegendReserve(px: number): void {
    if (px === this.legendReserve) return
    this.legendReserve = px
    this.repaint?.()
  }

  /** The chart's clock (its time zone), which the Coordinates tabs write intraday times on. */
  private timeClock: ZoneClock = UTC_CLOCK

  setTimeClock(clock: ZoneClock): void {
    this.timeClock = clock
  }

  getTimeClock(): ZoneClock {
    return this.timeClock
  }

  /** @internal */
  /** The status line's title (logo, name, interval, exchange) before the values: its width. */
  legendTitleWidth = 0

  setLegendTitleWidth(px: number): void {
    if (px === this.legendTitleWidth) return
    this.legendTitleWidth = px
    this.repaint?.()
  }

  /** @internal */
  /** How the OHLCV legend reads: a host can set it under its own title, from its
   *  own left edge, its letters muted and without Vol. */
  legendStyle: LegendStyle = { top: 18, left: null, labelColor: null, volume: true }

  setLegendStyle(style: Partial<LegendStyle>): void {
    const next = { ...this.legendStyle, ...style }
    if (next.top === this.legendStyle.top && next.left === this.legendStyle.left
      && next.labelColor === this.legendStyle.labelColor && next.volume === this.legendStyle.volume) return
    this.legendStyle = next
    this.repaint?.()
  }

  setCrosshairSuppressed(suppressed: boolean): void {
    if (this.crosshairSuppressed === suppressed) return
    this.crosshairSuppressed = suppressed
    this.repaint?.()
  }

  setCurrentIntervalMs(intervalMs: number): void {
    if (intervalMs === this.currentIntervalMs) return
    this.currentIntervalMs = intervalMs
    this.repaint?.()
    // The selection's listeners hear of it too: the bar over it goes when the interval hides it.
    this.notifySelection()
  }

  isSelectedVisibleNow(): boolean { return selection.isSelectedVisibleNow(this) }

  getPricePrecision(): number {
    return this.pricePrecision
  }

  getCurrentIntervalMs(): number {
    return this.currentIntervalMs
  }

  setTool(tool: DrawingTool): void {
    if (this.draft) this.cancelDraft()
    if (this.measure) this.clearMeasure()
    this.tool = tool
    this.hoverPos = null
    this.hoveredId = null
    this.repaint?.()
  }

  getTool(): DrawingTool {
    return this.tool
  }

  setMagnet(on: boolean, strength = this.magnetStrength): void {
    this.magnetOn = on
    this.magnetStrength = Math.max(1, Math.min(3, Math.round(strength)))
  }

  getMagnet(): { on: boolean; strength: number } {
    return { on: this.magnetOn, strength: this.magnetStrength }
  }

  setMagnetBypass(bypass: boolean): void {
    this.magnetBypass = bypass
  }

  getSelected(): Drawing | null {
    return this.selectedId ? this.findDrawing(this.selectedId) : null
  }

  /** @internal */
  /** Every selected drawing id — primary first, then shift-added extras. */
  selectionIds(): string[] {
    const ids = this.selectedId ? [this.selectedId] : []
    for (const id of this.extraSelectedIds) if (id !== this.selectedId) ids.push(id)
    return ids
  }

  /** @internal */
  selectionDrawings(): Drawing[] {
    const ids = new Set(this.selectionIds())
    if (ids.size === 0) return []
    return this.drawings.filter((drawing) => ids.has(drawing.id))
  }

  getSelectionCount(): number {
    return this.selectionIds().length
  }

  // ----- the Layers panel ------------------------------------------------------

  /** Calls `listener` whenever the drawings change (one added, moved,
   *  restyled, renamed or removed). Returns the unsubscribe. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  /** Calls `listener` whenever which drawings are selected changes. Returns the unsubscribe. */
  onSelection(listener: () => void): () => void {
    this.selectionListeners.add(listener)
    return () => this.selectionListeners.delete(listener)
  }

  /** @internal */
  emitChange(): void {
    for (const listener of this.changeListeners) listener()
  }

  /** Copies of every drawing on this instrument, back to front. */
  listDrawings(): Drawing[] {
    return this.drawings.map((drawing) => cloneDrawing(drawing))
  }

  drawingStats(): { total: number; locked: number; hidden: number } { return selection.drawingStats(this) }

  /** The selected drawings' ids, the primary (whose editor shows) first. */
  getSelectedIds(): string[] {
    return this.selectionIds()
  }

  selectIds(ids: readonly string[]): void { return selection.selectIds(this, ids) }

  setDrawingsHidden(ids: readonly string[], hidden: boolean): void { return selection.setDrawingsHidden(this, ids, hidden) }

  setDrawingsLocked(ids: readonly string[], locked: boolean): void { return selection.setDrawingsLocked(this, ids, locked) }

  setDrawingsIntervalVisibility(ids: readonly string[], visibility: IntervalVisibility): void { return selection.setDrawingsIntervalVisibility(this, ids, visibility) }

  renameDrawing(id: string, name: string): void { return selection.renameDrawing(this, id, name) }

  renameGroup(groupId: string, name: string): void { return selection.renameGroup(this, groupId, name) }

  removeDrawings(ids: readonly string[]): void { return selection.removeDrawings(this, ids) }

  cloneDrawings(ids: readonly string[]): void { return selection.cloneDrawings(this, ids) }

  arrangePane(pane: string | undefined, entries: ReadonlyArray<{ id: string; group: DrawingGroupRef | null }>): void { return selection.arrangePane(this, pane, entries) }

  takeDrawingsOnPane(uid: string): PlacedDrawing[] { return storage.takeDrawingsOnPane(this, uid) }

  putBackDrawings(placed: readonly PlacedDrawing[]): void { return storage.putBackDrawings(this, placed) }

  /** @internal */
  patchDrawings(ids: readonly string[], change: (drawing: Drawing) => void): void { return selection.patchDrawings(this, ids, change) }

  /** @internal */
  dropStaleSelection(): void { return selection.dropStaleSelection(this) }

  nudgeSelected(dxBars: number, dyFraction: number): void { return selection.nudgeSelected(this, dxBars, dyFraction) }

  duplicateSelected(): void { return selection.duplicateSelected(this) }

  /** @internal */
  copiesOf(drawings: readonly Drawing[], place?: (copy: Drawing) => void): Drawing[] { return selection.copiesOf(this, drawings, place) }

  hasClipboard(): boolean {
    return this.clipboardDrawings().length > 0
  }

  copySelection(): boolean { return selection.copySelection(this) }

  /** @internal */
  clipboardDrawings(): Drawing[] { return selection.clipboardDrawings(this) }

  pasteClipboard(): void { return selection.pasteClipboard(this) }

  bringSelectionToFront(): void {
    this.reorderSelection('front')
  }

  sendSelectionToBack(): void {
    this.reorderSelection('back')
  }

  private reorderSelection(where: 'front' | 'back'): void { return selection.reorderSelection(this, where) }

  reverseSelectedFibonacci(): void { return selection.reverseSelectedFibonacci(this) }

  getDrawingCount(): number {
    return this.drawings.length
  }

  getClearableDrawingCount(): number { return selection.getClearableDrawingCount(this) }

  setStorageScope(scope: string): void { return storage.setStorageScope(this, scope) }

  /** Where a draft being placed is up to (a pitchfork's handle, then its tines): a touch layout's hint says what the next tap sets. */
  getDraftStage(): DraftStage {
    return this.draftStage
  }

  /** How many points a draft placed a press at a time has (a pattern's, a wave's, a path's): a touch layout ticks as each is set. */
  getDraftPointCount(): number {
    const draft = this.draft
    return draft && 'points' in draft && Array.isArray(draft.points) ? draft.points.length : 0
  }

  isDrafting(): boolean {
    return this.draft !== null || this.measure !== null
  }

  undo(): boolean { return history.undo(this) }

  redo(): boolean { return history.redo(this) }

  undoStep(): number | null { return history.undoStep(this) }

  redoStep(): number | null { return history.redoStep(this) }

  updateSelected(patch: DrawingStylePatch): void { return restyle.updateSelected(this, patch) }

  updateSelectionWith(change: (drawing: Drawing) => void, mergeKey?: string): void { return restyle.updateSelectionWith(this, change, mergeKey) }

  /** @internal */
  /** The drawings a settings dialog is open on: what it applies live isn't their tool's style until Ok keeps it. */
  readonly settingsOpen = new Set<string>()

  holdStyle(): ((keep: boolean) => void) | null { return history.holdStyle(this) }

  /** @internal */
  rememberRestyled(drawings: readonly Drawing[], styles: readonly string[]): void { return restyle.rememberRestyled(this, drawings, styles) }

  /** @internal */
  changeKeepingName(drawing: Drawing, change: (drawing: Drawing) => void): void { return restyle.changeKeepingName(this, drawing, change) }

  updateSelectedWith(change: (drawing: Drawing) => void, mergeKey?: string): void { return restyle.updateSelectedWith(this, change, mergeKey) }

  beginSettingsSession(): SettingsSession | null { return history.beginSettingsSession(this) }

  commitSettingsSession(session: SettingsSession): void { return history.commitSettingsSession(this, session) }

  cancelSettingsSession(session: SettingsSession): void { return history.cancelSettingsSession(this, session) }

  /** @internal */
  restoreSessionRedo(session: SettingsSession): void { return history.restoreSessionRedo(this, session) }

  /** @internal */
  dropSessionHistory(session: SettingsSession): void { return history.dropSessionHistory(this, session) }

  previewSelectedFibonacciLevels(levels: readonly FibonacciLevel[]): void { return restyle.previewSelectedFibonacciLevels(this, levels) }

  updateSelectedFibonacciLevels(levels: readonly FibonacciLevel[], previousLevels?: readonly FibonacciLevel[]): void { return restyle.updateSelectedFibonacciLevels(this, levels, previousLevels) }

  updateSelectedElliottPoint(index: number, patch: Partial<DrawingPoint>): void { return restyle.updateSelectedElliottPoint(this, index, patch) }

  restoreSelectedElliottSnapshot(snapshot: ElliottWaveSnapshot): void { return restyle.restoreSelectedElliottSnapshot(this, snapshot) }

  getSelectedTemplateSettings(): DrawingTemplatePayload | null { return restyle.getSelectedTemplateSettings(this) }

  applySelectedTemplate(payload: DrawingTemplatePayload): boolean { return restyle.applySelectedTemplate(this, payload) }

  /** Deep copies of every committed drawing on this pane's instrument. */
  exportDrawings(): Drawing[] {
    return this.drawings.map((drawing) => cloneDrawing(drawing))
  }

  deleteSelected(): void { return selection.deleteSelected(this) }

  clearAll(): void { return selection.clearAll(this) }

  cancelDraft(): void { return pointer.cancelDraft(this) }

  hover(x: number, y: number): string | null { return pointer.hover(this, x, y) }

  setCursorLock(time: number | null): void { return pointer.setCursorLock(this, time) }

  cursorLockTime(): number | null {
    return this.cursorLock
  }

  /** The time of the bar at canvas `x`. */
  timeAtX(x: number): number | null {
    const frame = this.baseFrame
    return frame && frame.ts.count > 0 ? slotAt(frame, x).time : null
  }

  /** Where the pointer is over the plot (canvas px), if it is. */
  pointerPosition(): { x: number; y: number } | null {
    return this.pointerPos ? { ...this.pointerPos } : null
  }

  /** Another chart's crosshair to show here (layout crosshair sync); null hides it. */
  setSyncedCrosshair(point: SyncedCrosshair | null): void {
    if (point === this.syncedCrosshair || (point && this.syncedCrosshair && point.time === this.syncedCrosshair.time && point.price === this.syncedCrosshair.price)) return
    this.syncedCrosshair = point
    this.repaint?.()
  }

  /** The crosshair another chart is showing here, if any. */
  syncedCrosshairPoint(): SyncedCrosshair | null {
    return this.syncedCrosshair ? { ...this.syncedCrosshair } : null
  }

  /** @internal */
  reportCrosshair(): void { return crosshair.reportCrosshair(this) }

  /** @internal */
  hoverAt(x: number, y: number): string | null { return pointer.hoverAt(this, x, y) }

  placeAtPointer(kind: DrawingKind): boolean { return pointer.placeAtPointer(this, kind) }

  pointerDown(x: number, canvasY: number, pointerType = 'mouse', shiftKey = false, modKey = false): boolean { return pointer.pointerDown(this, x, canvasY, pointerType, shiftKey, modKey) }

  tap(x: number, canvasY: number): boolean { return pointer.tap(this, x, canvasY) }

  pointerMove(x: number, canvasY: number): void { return pointer.pointerMove(this, x, canvasY) }

  pointerUp(x: number, canvasY: number): void { return pointer.pointerUp(this, x, canvasY) }

  /** @internal */
  startCloneDrag(press: { id: string; x: number; y: number }, x: number, y: number): void { return pointer.startCloneDrag(this, press, x, y) }

  /** @internal */
  completeDrag(drag: DragState): void { return pointer.completeDrag(this, drag) }

  pointerInterrupted(): void { return pointer.pointerInterrupted(this) }

  /** Esc: cancels a drag, a box being drawn or a ⌘-press under way (true), or
   *  says there was none (false: the caller lets go of the selection). */
  cancelGesture(): boolean {
    if (!this.drag && !this.marquee && !this.modPress) return false
    this.pointerCancel()
    return true
  }

  pointerCancel(): void { return pointer.pointerCancel(this) }

  /** @internal */
  commitDrawing(drawing: Drawing): void { return placement.commitDrawing(this, drawing) }

  // ----- typed text (see ToolTextHook; the editor is the host's) -------

  /** The inline text editor: told when a drawing's text should be typed
   *  (`isNew`: it was just placed). */
  onTextEdit(listener: ((id: string, isNew: boolean) => void) | null): void {
    this.textEditListener = listener
  }

  requestTextEdit(id: string): boolean { return placement.requestTextEdit(this, id) }

  drawingAt(x: number, canvasY: number): string | null { return hitTest.drawingAt(this, x, canvasY) }

  textDrawingAt(x: number, canvasY: number): string | null { return hitTest.textDrawingAt(this, x, canvasY) }

  textEditTarget(id: string): (TextEditAnchor & { text: string }) | null { return placement.textEditTarget(this, id) }

  commitText(id: string, text: string, isNew: boolean): void { return placement.commitText(this, id, text, isNew) }

  cancelText(id: string, isNew: boolean): void { return placement.cancelText(this, id, isNew) }

  /** @internal */
  discardNewText(id: string): void { return placement.discardNewText(this, id) }

  leave(): void { return pointer.leave(this) }

  destroy(): void { return storage.destroy(this) }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void { return render.render(this, ctx, frame) }

  /** @internal */
  renderPane(ctx: CanvasRenderingContext2D, pane: string | undefined): void { return render.renderPane(this, ctx, pane) }

  /** @internal */
  mainPointAt(x: number, y: number): DrawingPoint | null { return placement.mainPointAt(this, x, y) }

  /** @internal */
  regionFrame(pane: string | undefined): { frame: SurfaceFrame; top: number } | null { return hitTest.regionFrame(this, pane) }

  /** @internal */
  paneAtY(y: number): string | undefined | null { return hitTest.paneAtY(this, y) }

  /** @internal */
  enterPane(pane: string | undefined): boolean { return hitTest.enterPane(this, pane) }

  /** @internal */
  enterMain(): void { return hitTest.enterMain(this) }

  /** @internal */
  enterGesturePane(): boolean { return hitTest.enterGesturePane(this) }

  /** @internal */
  inActivePane(drawing: Drawing): boolean {
    return drawing.pane === this.activePane
  }

  /** @internal */
  /** Decimals for the prices drawings print: the instrument's on the price
   *  chart, two for an indicator's values. */
  labelPrecision(): number {
    return this.activePane === undefined ? this.pricePrecision : 2
  }

  /** @internal */
  /** Whether the tool shows a crosshair (the arrow doesn't). */
  showsCrosshair(): boolean {
    return this.tool === 'crosshair' || this.tool === 'measure' || isDrawingKind(this.tool)
  }

  /** @internal */
  createDrawing(kind: DrawingKind, point: DrawingPoint, x: number): Drawing { return placement.createDrawing(this, kind, point, x) }

  /** @internal */
  updateDraft(point: DrawingPoint): void { return placement.updateDraft(this, point) }

  /** @internal */
  dragPoint(x: number, y: number, drag: DragState): DrawingPoint | null { return placement.dragPoint(this, x, y, drag) }

  /** @internal */
  strokePoint(x: number, y: number): DrawingPoint { return placement.strokePoint(this, x, y) }

  /** @internal */
  extendStroke(x: number, y: number, last: boolean): void { return placement.extendStroke(this, x, y, last) }

  finishDraft(): boolean { return placement.finishDraft(this) }

  /** @internal */
  /** What a multi-press placement reads to decide its next step. */
  draftContext(): DraftContext {
    return { frame: this.frame, hasSize: (drawing) => this.drawingHasSize(drawing) }
  }

  /** @internal */
  /** Elliott waves can hide themselves outside their configured interval
   *  range (see IntervalVisibility); every other drawing kind is always visible. */
  isVisibleNow(drawing: Drawing): boolean {
    if (drawing.hidden === true) return false
    return isDrawingOnInterval(drawing, this.currentIntervalMs)
  }

  /** @internal */
  drawingHasSize(drawing: Drawing): boolean {
    const frame = this.frame
    if (!frame) return false
    return toolForDrawing(drawing).hasSize(drawing, frame)
  }

  /** @internal */
  measureHasSize(measure: MeasureState): boolean {
    return measureHasSize(measure, this.frame)
  }

  /** @internal */
  completeMeasure(): void { return placement.completeMeasure(this) }

  /** @internal */
  clearMeasure(repaint = true): void { return placement.clearMeasure(this, repaint) }

  /** @internal */
  updateDrag(point: DrawingPoint): void { return placement.updateDrag(this, point) }

  /** @internal */
  pointFromXY(x: number, y: number, snap: boolean): DrawingPoint | null { return placement.pointFromXY(this, x, y, snap) }

  /** @internal */
  snapPoint(raw: DrawingPoint, x: number, y: number, frame: SurfaceFrame): DrawingPoint { return placement.snapPoint(this, raw, x, y, frame) }

  /** @internal */
  drawDrawing(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing, forPicking = false): void { return render.drawDrawing(this, ctx, frame, drawing, forPicking) }

  /** @internal */
  drawSelectionTimeAxis(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void { return render.drawSelectionTimeAxis(this, ctx, frame) }

  /** @internal */
  drawHandles(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing): void { return render.drawHandles(this, ctx, frame, drawing) }

  /** @internal */
  addAlertButtonShown(): boolean { return render.addAlertButtonShown(this) }

  /** @internal */
  onAddAlertButton(x: number): boolean { return render.onAddAlertButton(this, x) }

  /** @internal */
  drawCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number }, lockX: number | null = null): void { return crosshair.drawCrosshair(this, ctx, frame, point, lockX) }

  /** @internal */
  drawLockedCursor(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void { return crosshair.drawLockedCursor(this, ctx, frame, lockX) }

  /** @internal */
  drawCursorLocks(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void { return crosshair.drawCursorLocks(this, ctx, frame, lockX) }

  /** @internal */
  drawSyncedCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: SyncedCrosshair): void { return crosshair.drawSyncedCrosshair(this, ctx, frame, point) }

  /** @internal */
  drawCandleLegend(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, index: number): void { return legend.drawCandleLegend(this, ctx, frame, index) }

  /** @internal */
  /** The last bar's change since the previous day's close: the bar before
   *  this day (on the exchange's clock), or a daily chart's previous bar. */
  dayChangeCache: { count: number; last: number; base: number | null } | null = null
  /** @internal */
  dayChange(frame: SurfaceFrame): { change: number; base: number } | null { return legend.dayChange(this, frame) }

  /** @internal */
  handlesFor(drawing: Drawing, frame: SurfaceFrame): ToolHandle[] { return hitTest.handlesFor(this, drawing, frame) }

  /** @internal */
  hitHandle(x: number, y: number, radius: number): HandleHit | null { return hitTest.hitHandle(this, x, y, radius) }

  /** @internal */
  hitDrawing(x: number, y: number): Drawing | null { return hitTest.hitDrawing(this, x, y) }

  /** @internal */
  pickDrawing(frame: SurfaceFrame, x: number, y: number, linesOnly = false): Drawing | null | undefined { return hitTest.pickDrawing(this, frame, x, y, linesOnly) }

  /** @internal */
  onFillOnly(drawing: Drawing, x: number, y: number): boolean { return hitTest.onFillOnly(this, drawing, x, y) }

  /** @internal */
  pickKey(frame: SurfaceFrame, drawings: readonly Drawing[], readsCandles = true): string { return hitTest.pickKey(this, frame, drawings, readsCandles) }

  /** @internal */
  select(id: string | null, additive = false): void { return selection.select(this, id, additive) }

  /** @internal */
  notifySelection(): void { return selection.notifySelection(this) }

  /** @internal */
  historySnapshot(): DrawingHistoryState { return history.historySnapshot(this) }

  /** @internal */
  recordHistory(state: DrawingHistoryState | null, mergeKey?: string): void { return history.recordHistory(this, state, mergeKey) }

  /** @internal */
  /** The snapshot an edit records, taken before it; null when it joins the undo step before (see recordHistory). */
  snapshotForEdit(mergeKey?: string): DrawingHistoryState | null { return history.snapshotForEdit(this, mergeKey) }

  /** @internal */
  restoreHistory(state: DrawingHistoryState): void { return history.restoreHistory(this, state) }

  /** @internal */
  persist(): void { return storage.persist(this) }

  reloadFromStorage(): boolean { return storage.reloadFromStorage(this) }

  /** @internal */
  syncWithBook(): void { return storage.syncWithBook(this) }

  /** @internal */
  openBook(allowLegacyMigration: boolean): DrawingBook { return storage.openBook(this, allowLegacyMigration) }

  /** @internal */
  closeBook(): void { return storage.closeBook(this) }

  /** @internal */
  load(allowLegacyMigration = false): Drawing[] { return storage.load(this, allowLegacyMigration) }
}
