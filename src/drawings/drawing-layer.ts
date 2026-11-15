import { ensureContrast, fillTextWithHalo } from '../chart/contrast'
import { PickBuffer } from './pick-buffer'
import { cutUnits } from '../core/text'
import { formatCompact, formatFullTime, formatIndexed, formatPercentChange, formatPrice } from '../chart/scales'
import { DEFAULT_CHART_SETTINGS, LEGEND_FONT, dashPattern, scaleFont, tagHeight, type ChartSettings } from '../chart/themes'
import { UTC_CLOCK, type ZoneClock } from '../chart/timezones'
import type { Candle } from '../core/types'
import type { Layer, SurfaceFrame } from '../surface/types'
import type {
  Drawing,
  DrawingGroupRef,
  DrawingKind,
  DrawingPoint,
  DrawingStylePatch,
  DrawingTool,
  FibonacciLevel,
} from './types'
import {
  MAX_ANNOTATION_TEXT,
  isDrawingKind,
  isElliottWaveDrawing,
  isFibonacciDrawing,
  isResolutionVisibility,
  isResolutionVisible,
} from './types'
import { DEFAULT_DRAWING_STYLE } from './defaults'
import { copyName, isAutoName, nextDrawingName, numberDrawings } from './drawing-names'
import { rememberToolStyle, styleOf, styledWithToolDefault } from './tool-defaults'
import { applyDrawingTemplate, extractDrawingSettings } from '../templates/drawing-template'
import type { DrawingTemplatePayload } from '../templates/schema'
import { cloneFibonacciLevels, normalizeFibonacciLevels } from './fibonacci'
import { toolFor, toolForDrawing, toolForStoredKind } from './tools'
import { restoreElliottSnapshot, type ElliottWaveSnapshot } from './tools/elliott-shared'
import { defaultLevelsFor, hasFibonacciLevels } from './tools/fibonacci-shared'
import { drawMeasure, measureHasSize, type MeasureState } from './tools/measure'
import { roundedRect, setLineStyle, slotAt } from './tools/shared'
import type { DraftContext, DraftStage, HandleRole, RenderContext, TextEditAnchor, ToolHandle } from './tools/types'
import { workspaceStorage, sharedStorage } from '../core/storage'
import { noteDrawingPlaced } from '../core/usage-hook'
import { movedStep, newStep, stillRedoable } from '../core/history-order'
import { DRAWINGS_STORAGE_PREFIX, scopeOfStorageKey, scopedStorageKey } from './storage-key'
import { isIntervalVisibility, isIntervalVisible, type IntervalVisibility } from '../chart/interval-visibility'
import { isColor } from '../core/color'

export { slotAt } from './tools/shared'
export { elliottLabelBelowScreen, type ElliottWaveSnapshot } from './tools/elliott-shared'

const LEGACY_STORAGE_KEY = 'candl-charts-drawings-legacy'
const STORAGE_PREFIX = DRAWINGS_STORAGE_PREFIX
const HANDLE_RADIUS = 6
const HANDLE_HIT_RADIUS = 12
const TOUCH_HANDLE_HIT_RADIUS = 22
const HISTORY_LIMIT = 100
/** Screen travel (px) between the points a 'stroke' placement (the brush) keeps. */
export const STROKE_MIN_STEP = 3

interface HandleHit {
  drawing: Drawing
  role: HandleRole
}

interface DragState {
  drawingId: string
  role: HandleRole | 'body'
  start: DrawingPoint
  original: Drawing
  /** Present when a multi-selection is body-dragged: id → pre-drag clone. */
  group?: Map<string, Drawing>
  /** A ⌘-drag's copies: the drawings as they were before the copies
   *  were made. Esc puts this back; letting go keeps the copies as one step. */
  clone?: DrawingHistoryState
}

/** A ⌘-press on a drawing that moves further than this is a drag that copies it; less is a click that selects it. */
const CLONE_DRAG_PX = 4

// Magnet snapping applies only to roles that place an anchor at the pointer.
// Delta-based roles (whole-shape or channel translation/width) must track the
// raw pointer, or a strong magnet pins the delta near zero and the drawing
// springs back on fast drags.
function dragSnapsToCandles(role: HandleRole | 'body'): boolean {
  return role !== 'body' && role !== 'top-mid' && role !== 'bottom-mid'
}

interface DrawingHistoryState {
  drawings: Drawing[]
  selectedId: string | null
  extraSelectedIds?: string[]
  /** Its place among all undo steps (src/ui/history-order.ts): when it was
   *  made, or for one waiting to be redone, when it was taken back. */
  step?: number
}

/** A settings dialog's hold on the history (see DrawingLayer.beginSettingsSession). */
export interface SettingsSession {
  drawingId: string
  /** Everything as the session began. */
  before: DrawingHistoryState
  /** The newest undo step then (null: none): steps after it are the session's. */
  undoTop: DrawingHistoryState | null
  redo: DrawingHistoryState[]
}

/** What every live layer on one storage key shares: the drawings and their
 *  undo history. Windows showing the same instrument used to load private
 *  copies, so an edit in one only reached the others after a reload — and the
 *  next save from a stale window wrote deleted drawings back. */
interface DrawingBook {
  drawings: Drawing[]
  undoStack: DrawingHistoryState[]
  redoStack: DrawingHistoryState[]
  lastHistoryMergeKey: string | null
  lastHistoryMergeAt: number
  readonly layers: Set<DrawingLayer>
}

/** Books by storage key, kept only while some layer has them open. */
const openBooks = new Map<string, DrawingBook>()

function createBook(drawings: Drawing[]): DrawingBook {
  return { drawings, undoStack: [], redoStack: [], lastHistoryMergeKey: null, lastHistoryMergeAt: 0, layers: new Set() }
}

export interface DrawingLayerOptions {
  getCandles: () => readonly Candle[]
  /** Current chart interval, ms — stamped onto new Elliott waves and compared
   *  against on every visibility check. Push updates via setCurrentIntervalMs
   *  (mirrors setTheme/setPrecision) so a timeframe switch can force any open
   *  a host's controls to re-evaluate visibility, not just the canvas. */
  intervalMs: number
  storageScope?: string
  onSelectionChange?: (drawing: Drawing | null) => void
  onToolAutoReset?: () => void
  onDrawingsChange?: (count: number) => void
  /** Shows a ⊕ beside the crosshair's price tag; a click on it adds an alert at that price. */
  onAddAlert?: (price: number) => void
  /** The indicator pane under canvas y, if any: its bounds and the value at y
   *  on its scale. The crosshair runs on through it, tagged with that value. */
  paneAt?: (y: number) => { top: number; bottom: number; value: string } | null
  /** The candle under the crosshair changed (null: none), so the indicator
   *  legends can read it as the OHLC line does. */
  onHoverIndexChange?: (index: number | null) => void
  /** The pointer's crosshair moved (null: it left), as a time and, over the price chart, a price. Layout crosshair sync follows it. */
  onCrosshairMove?: (point: SyncedCrosshair | null) => void
  /** The indicator panes on screen, top to bottom: drawings can go on them too. */
  paneRegions?: () => readonly DrawingPaneRegion[]
  /** A cursor for what's under the pointer below the drawings (an indicator's
   *  plot), asked where no drawing claims the pointer. */
  hoverTarget?: (x: number, y: number) => string | null
}

/** An indicator's pane as last drawn: canvas rows `top`..`bottom` and its value
 *  scale, which maps straight to canvas y. `id` is the indicator's uid. */
export interface DrawingPaneRegion {
  id: string
  top: number
  bottom: number
  scale: { priceToY(value: number): number; yToPrice(y: number): number }
}

/** A crosshair position shared between charts: a time, plus a price when the symbols match. */
export interface SyncedCrosshair {
  time: number
  price: number | null
}

/** A selected drawing's marks on the time axis (the usual blue). */
const SELECTION_AXIS_TAG = '#2962FF'
const SELECTION_AXIS_BAND = 'rgba(41, 98, 255, 0.25)'

/** The crosshair's ⊕: an 18px square ending 2px short of the price axis. */
const ADD_ALERT_SIZE = 18
const ADD_ALERT_INSET = 20

/** Where and how the OHLCV legend is drawn (setLegendStyle). */
export interface LegendStyle {
  /** Its middle, below the price chart's top. */
  top: number
  /** Its left edge; null: just past the drawing rail (setLegendInset). */
  left: number | null
  /** The letters' colour; null: the candle's, as the prices. */
  labelColor: string | null
  volume: boolean
}

/** One value in the status line: its letters (none for a change) and its text. */
interface LegendPart {
  key: string
  label: string
  text: string
  color: string
}

const DAY_MS = 86_400_000

/** "+0.40 (+0.09%)", "−12.50 (−1.20%)". */
function changeText(change: number, base: number, precision: number): string {
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  const percent = base !== 0 ? Math.abs(change / base) * 100 : 0
  return `${sign}${formatPrice(Math.abs(change), precision)} (${sign}${percent.toFixed(2)}%)`
}

export class DrawingLayer implements Layer {
  private readonly getCandles: () => readonly Candle[]
  private currentIntervalMs: number
  private readonly onSelectionChange: (drawing: Drawing | null) => void
  private readonly onToolAutoReset: () => void
  private readonly onDrawingsChange: (count: number) => void
  private readonly onAddAlert: ((price: number) => void) | null
  private readonly paneAt: (y: number) => { top: number; bottom: number; value: string } | null
  private readonly onHoverIndexChange: (index: number | null) => void
  private readonly onCrosshairMove: (point: SyncedCrosshair | null) => void
  private readonly paneRegions: () => readonly DrawingPaneRegion[]
  private readonly hoverTarget: (x: number, y: number) => string | null
  /** Another chart's crosshair, shown while the pointer isn't over this one. */
  private syncedCrosshair: SyncedCrosshair | null = null
  private lastReported: string | null = null
  /** The candle under the crosshair, as last reported to onHoverIndexChange. */
  private hoverIndex: number | null = null
  /** Price under a press on the crosshair's ⊕, until the press ends. */
  private addAlertPress: number | null = null
  private storageKey: string
  private book: DrawingBook
  private selectedId: string | null = null
  private extraSelectedIds = new Set<string>()
  private clipboard: Drawing[] = []
  private marquee: { x0: number; y0: number; x1: number; y1: number } | null = null
  /** A ⌘-press on a drawing, waiting to be a click (add it to the selection, or
   *  take it out:) or a drag (copy it, or the selection:). */
  private modPress: { id: string; x: number; y: number } | null = null
  private tool: DrawingTool = 'crosshair'
  private magnetOn = true
  private magnetStrength = 1
  private magnetBypass = false
  private hoverPos: { x: number; y: number } | null = null
  /** Where the pointer is over the plot, whatever the tool (Alt+A's price). */
  private pointerPos: { x: number; y: number } | null = null
  /** Lock vertical cursor line by time: the bar time the crosshair's vertical line stays on. */
  private cursorLock: number | null = null
  /** Set while composing a chart snapshot — hides the crosshair and its
   *  price/time ruler tags so exports don't capture cursor-following chrome. */
  private crosshairSuppressed = false
  /** Left edge of the OHLCV legend — the pane pushes it clear of the drawing
   *  rail only where the rail covers this pane (see setLegendInset). */
  private legendInset = 8
  private draft: Drawing | null = null
  private draftMoved = false
  private measure: MeasureState | null = null
  private measureMoved = false
  /** How far a multi-press placement has got (see DrawingToolModule.draft). */
  private draftStage: DraftStage = null
  /** Canvas position of the last point a 'stroke' draft (the brush) kept. */
  private strokeAt: { x: number; y: number } | null = null
  private drag: DragState | null = null
  private dragHistory: DrawingHistoryState | null = null
  private pricePrecision = 2
  private chartSettings: ChartSettings = DEFAULT_CHART_SETTINGS
  /** The whole chart's frame, from the last render. */
  private baseFrame: SurfaceFrame | null = null
  /** The frame of the pane being worked in (see enterPane): the price chart's
   *  own, or an indicator pane's, whose row 0 is the pane's top. */
  private frame: SurfaceFrame | null = null
  /** The pane `frame` is for: an indicator's uid, or undefined for the price chart. */
  private activePane: string | undefined = undefined
  /** Each pane's drawings painted for picking (see pick-buffer.ts); null: no canvas here. */
  private picks: Map<string, PickBuffer> | null = new Map()
  /** Canvas y where the active pane's rows start. */
  private activeTop = 0
  /** The pane the latest press started in: a drawing being placed, dragged
   *  or box-selected stays in it. */
  private gesturePane: string | undefined = undefined
  private readonly changeListeners = new Set<() => void>()
  private repaint: (() => void) | null = null
  /** The inline text editor (see onTextEdit). */
  private textEditListener: ((id: string, isNew: boolean) => void) | null = null
  /** A drawing just placed for typing, and the undo depth its placement left. */
  private newTextEntry: { id: string; undoDepth: number } | null = null

  constructor(options: DrawingLayerOptions) {
    this.getCandles = options.getCandles
    this.currentIntervalMs = options.intervalMs
    this.onSelectionChange = options.onSelectionChange ?? (() => undefined)
    this.onToolAutoReset = options.onToolAutoReset ?? (() => undefined)
    this.onDrawingsChange = options.onDrawingsChange ?? (() => undefined)
    this.onAddAlert = options.onAddAlert ?? null
    this.paneAt = options.paneAt ?? (() => null)
    this.onHoverIndexChange = options.onHoverIndexChange ?? (() => undefined)
    this.onCrosshairMove = options.onCrosshairMove ?? (() => undefined)
    this.paneRegions = options.paneRegions ?? (() => [])
    this.hoverTarget = options.hoverTarget ?? (() => null)
    this.storageKey = options.storageScope !== undefined ? scopedStorageKey(options.storageScope) : LEGACY_STORAGE_KEY
    this.book = this.openBook(options.storageScope !== undefined)
  }

  /** This instrument's drawings, shared with every other window showing it. */
  private get drawings(): Drawing[] {
    return this.book.drawings
  }

  private set drawings(drawings: Drawing[]) {
    this.book.drawings = drawings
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

  /** Room (px, from the plot's right edge) the OHLC legend leaves free: the
   *  chart's market tag sits there in a multi-chart layout. */
  private legendReserve = 0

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

  /** The status line's title (logo, name, interval, exchange) before the values: its width. */
  private legendTitleWidth = 0

  setLegendTitleWidth(px: number): void {
    if (px === this.legendTitleWidth) return
    this.legendTitleWidth = px
    this.repaint?.()
  }

  /** How the OHLCV legend reads: a host can set it under its own title, from its
   *  own left edge, its letters muted and without Vol. */
  private legendStyle: LegendStyle = { top: 18, left: null, labelColor: null, volume: true }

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
    this.onSelectionChange(this.getSelected())
  }

  /** Whether the currently-selected drawing is visible under its own
   *  intervalVisibility rule at the current interval — a host gates the
   *  floating editor toolbar on this, since that DOM chrome isn't part of
   *  the canvas render this.isVisibleNow already governs. */
  isSelectedVisibleNow(): boolean {
    const selected = this.getSelected()
    // A drawing on a pane that isn't on screen (its indicator hidden, or a pane maximized over it) isn't either.
    return selected === null || (this.isVisibleNow(selected) && (selected.pane === undefined || this.regionFrame(selected.pane) !== null))
  }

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
    return this.selectedId ? this.drawings.find((drawing) => drawing.id === this.selectedId) ?? null : null
  }

  /** Every selected drawing id — primary first, then shift-added extras. */
  private selectionIds(): string[] {
    const ids = this.selectedId ? [this.selectedId] : []
    for (const id of this.extraSelectedIds) if (id !== this.selectedId) ids.push(id)
    return ids
  }

  private selectionDrawings(): Drawing[] {
    const ids = new Set(this.selectionIds())
    return this.drawings.filter((drawing) => ids.has(drawing.id))
  }

  getSelectionCount(): number {
    return this.selectionIds().length
  }

  // ----- the Layers panel ------------------------------------------------------

  /** Calls `listener` whenever the drawings or the selection change. Returns
   *  the unsubscribe. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  private emitChange(): void {
    for (const listener of this.changeListeners) listener()
  }

  /** Copies of every drawing on this instrument, back to front. */
  listDrawings(): Drawing[] {
    return this.drawings.map((drawing) => cloneDrawing(drawing))
  }

  /** How many drawings there are, how many are locked and how many hidden: the toolbar's all-drawing buttons light by these. */
  drawingStats(): { total: number; locked: number; hidden: number } {
    let locked = 0
    let hidden = 0
    for (const drawing of this.drawings) {
      if (drawing.locked) locked += 1
      if (drawing.hidden === true) hidden += 1
    }
    return { total: this.drawings.length, locked, hidden }
  }

  /** The selected drawings' ids, the primary (whose editor shows) first. */
  getSelectedIds(): string[] {
    return this.selectionIds()
  }

  /** Selects exactly `ids`; the first becomes the primary. */
  selectIds(ids: readonly string[]): void {
    const live = new Set(this.drawings.map((drawing) => drawing.id))
    const wanted = [...new Set(ids)].filter((id) => live.has(id))
    const primary = wanted[0] ?? null
    const extras = wanted.slice(1)
    if (primary === this.selectedId && extras.length === this.extraSelectedIds.size && extras.every((id) => this.extraSelectedIds.has(id))) return
    this.selectedId = primary
    this.extraSelectedIds = new Set(extras)
    this.notifySelection()
    this.repaint?.()
  }

  /** Shows or hides `ids` on the chart, as one undo step. */
  setDrawingsHidden(ids: readonly string[], hidden: boolean): void {
    this.patchDrawings(ids, (drawing) => {
      if (hidden) drawing.hidden = true
      else delete drawing.hidden
    })
    if (hidden) {
      this.dropStaleSelection()
      this.notifySelection()
    }
  }

  /** Locks or unlocks `ids`, as one undo step. */
  setDrawingsLocked(ids: readonly string[], locked: boolean): void {
    this.patchDrawings(ids, (drawing) => {
      drawing.locked = locked
    })
  }

  /** Which intervals `ids` show on, "current" being the chart's interval now, as one undo step. */
  setDrawingsIntervalVisibility(ids: readonly string[], visibility: IntervalVisibility): void {
    const anchor = this.currentIntervalMs
    this.patchDrawings(ids, (drawing) => {
      // The menu's choice replaces the settings dialog's per-resolution one.
      delete drawing.resolutionVisibility
      if (isElliottWaveDrawing(drawing)) {
        drawing.intervalVisibility = visibility
        drawing.createdIntervalMs = anchor
      } else if (visibility === 'all') {
        delete drawing.intervalVisibility
        delete drawing.createdIntervalMs
      } else {
        drawing.intervalVisibility = visibility
        drawing.createdIntervalMs = anchor
      }
    })
  }

  /** Renames one drawing (blank: back to its tool's name). */
  renameDrawing(id: string, name: string): void {
    const trimmed = name.trim()
    this.patchDrawings([id], (drawing) => {
      if (trimmed === '') delete drawing.name
      else drawing.name = trimmed
    })
  }

  /** Renames the group with id `groupId` (a blank name is ignored). */
  renameGroup(groupId: string, name: string): void {
    const trimmed = name.trim()
    if (trimmed === '') return
    const ids = this.drawings.filter((drawing) => drawing.group?.id === groupId).map((drawing) => drawing.id)
    this.patchDrawings(ids, (drawing) => {
      drawing.group = { id: groupId, name: trimmed }
    })
  }

  /** Removes `ids` (locked ones too: removing by name is deliberate), as one undo step. */
  removeDrawings(ids: readonly string[]): void {
    const doomed = new Set(ids)
    const next = this.drawings.filter((drawing) => !doomed.has(drawing.id))
    if (next.length === this.drawings.length) return
    this.recordHistory(this.historySnapshot())
    this.drawings = next
    this.dropStaleSelection()
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Copies of `ids`, a few bars to the right and selected, as duplicate does. */
  cloneDrawings(ids: readonly string[]): void {
    this.selectIds(ids)
    this.duplicateSelected()
  }

  /**
   * Puts one pane's drawings in a new order and sets their groups, as one undo
   * step. `entries` must be exactly the drawings on `pane`, back to front; the
   * drawings on other panes keep their places.
   */
  arrangePane(pane: string | undefined, entries: ReadonlyArray<{ id: string; group: DrawingGroupRef | null }>): void {
    const slots: number[] = []
    this.drawings.forEach((drawing, index) => {
      if (drawing.pane === pane) slots.push(index)
    })
    const byId = new Map(slots.map((index) => [this.drawings[index].id, this.drawings[index]]))
    if (entries.length !== slots.length || new Set(entries.map((entry) => entry.id)).size !== entries.length) return
    if (!entries.every((entry) => byId.has(entry.id))) return
    const before = this.historySnapshot()
    const serializedBefore = JSON.stringify(this.drawings)
    const next = [...this.drawings]
    entries.forEach((entry, order) => {
      const drawing = byId.get(entry.id) as Drawing
      if (entry.group) drawing.group = { id: entry.group.id, name: entry.group.name }
      else delete drawing.group
      next[slots[order]] = drawing
    })
    this.drawings = next
    if (JSON.stringify(this.drawings) === serializedBefore) return
    this.recordHistory(before)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Removes every drawing on indicator pane `uid` here (the indicator went),
   *  with no undo step of its own. Returns whether any went. */
  /** Takes the drawings on indicator pane `uid` off the chart, returning them and where they were. */
  takeDrawingsOnPane(uid: string): PlacedDrawing[] {
    const taken: PlacedDrawing[] = []
    this.drawings.forEach((drawing, index) => {
      if (drawing.pane === uid) taken.push({ index, drawing: cloneDrawing(drawing) })
    })
    if (taken.length === 0) return taken
    this.drawings = this.drawings.filter((drawing) => drawing.pane !== uid)
    this.dropStaleSelection()
    this.persist()
    this.notifySelection()
    this.repaint?.()
    return taken
  }

  /** Puts drawings taken with takeDrawingsOnPane back where they were (any already here stay as they are). */
  putBackDrawings(placed: readonly PlacedDrawing[]): void {
    const next = putBack(this.drawings, placed)
    if (next.length === this.drawings.length) return
    this.drawings = next
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Applies `change` to each of `ids` and records it as one undo step, if it changed anything. */
  private patchDrawings(ids: readonly string[], change: (drawing: Drawing) => void): void {
    const wanted = new Set(ids)
    const targets = this.drawings.filter((drawing) => wanted.has(drawing.id))
    if (targets.length === 0) return
    const before = this.historySnapshot()
    const serializedBefore = JSON.stringify(targets)
    targets.forEach(change)
    if (JSON.stringify(targets) === serializedBefore) return
    this.recordHistory(before)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  private dropStaleSelection(): void {
    // A drawing that's gone, or hidden (the eye), can't stay selected. One
    // only off this interval stays selected for the way back, and Delete
    // passes it by (deleteSelected), so nothing unseen is removed.
    const live = new Set(this.drawings.filter((drawing) => drawing.hidden !== true).map((drawing) => drawing.id))
    if (this.selectedId !== null && !live.has(this.selectedId)) this.selectedId = null
    this.extraSelectedIds = new Set([...this.extraSelectedIds].filter((id) => live.has(id) && id !== this.selectedId))
    if (this.selectedId === null && this.extraSelectedIds.size > 0) {
      const [first] = this.extraSelectedIds
      this.extraSelectedIds.delete(first)
      this.selectedId = first
    }
  }

  /** Arrow-key nudge: dxBars in bar widths, dyFraction of the visible price range. */
  nudgeSelected(dxBars: number, dyFraction: number): void {
    const frame = this.baseFrame
    if (!frame) return
    const targets = this.selectionDrawings().filter((drawing) => !drawing.locked && !drawing.hidden)
    if (targets.length === 0) return
    const dt = dxBars * frame.ts.intervalMs
    this.recordHistory(this.historySnapshot(), 'nudge-selection')
    for (const drawing of targets) {
      // A step is a share of the pane's height, measured from its middle.
      const region = this.regionFrame(drawing.pane)
      if (!region) continue
      const { frame: paneFrame } = region
      const from = paneFrame.yToPrice(paneFrame.plotHeight / 2)
      const to = paneFrame.yToPrice(paneFrame.plotHeight / 2 - dyFraction * paneFrame.plotHeight)
      moveDrawing(drawing, cloneDrawing(drawing), dt, to - from, paneFrame, from)
    }
    this.persist()
    this.repaint?.()
  }

  duplicateSelected(): void {
    const frame = this.baseFrame
    const targets = this.selectionDrawings()
    if (targets.length === 0) return
    const dt = (frame?.ts.intervalMs ?? 0) * 3
    this.recordHistory(this.historySnapshot())
    const copies = this.copiesOf(targets, (copy) => moveDrawing(copy, cloneDrawing(copy), dt, 0))
    this.drawings.push(...copies)
    this.selectedId = copies[0].id
    this.extraSelectedIds = new Set(copies.slice(1).map((copy) => copy.id))
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /**
   * Copies of `drawings` for this chart: new ids, outside any group (a group's
   * members stay together), named for the chart they land on (the next
   * number of their tool, or the name they were given by hand), then `place`d.
   */
  private copiesOf(drawings: readonly Drawing[], place?: (copy: Drawing) => void): Drawing[] {
    const copies: Drawing[] = []
    for (const drawing of drawings) {
      const copy = cloneDrawing(drawing)
      copy.id = createId()
      delete copy.group
      copy.name = copyName(drawing, [...this.drawings, ...copies])
      place?.(copy)
      copies.push(copy)
    }
    return copies
  }

  hasClipboard(): boolean {
    return this.clipboardDrawings().length > 0
  }

  copySelection(): boolean {
    const targets = this.selectionDrawings()
    if (targets.length === 0) return false
    this.clipboard = targets.map((drawing) => cloneDrawing(drawing))
    // Kept in storage too, so another tab can paste it.
    try {
      sharedStorage.setItem(CLIPBOARD_KEY, JSON.stringify(this.clipboard))
    } catch { /* storage unavailable: this tab still has it */ }
    return true
  }

  /** What Paste puts down: the last copy made in any tab, else this tab's. */
  private clipboardDrawings(): Drawing[] {
    try {
      const stored: unknown = JSON.parse(sharedStorage.getItem(CLIPBOARD_KEY) ?? 'null')
      if (Array.isArray(stored)) {
        const drawings = stored.filter(isPersistedDrawing).map((drawing) => normalizeDrawing(drawing))
        if (drawings.length > 0) return drawings
      }
    } catch { /* unreadable: fall back to this tab's copy */ }
    return this.clipboard
  }

  pasteClipboard(): void {
    const clipboard = this.clipboardDrawings()
    if (clipboard.length === 0) return
    const frame = this.baseFrame
    const dt = (frame?.ts.intervalMs ?? 0) * 3
    this.recordHistory(this.historySnapshot())
    const copies = this.copiesOf(clipboard, (copy) => moveDrawing(copy, cloneDrawing(copy), dt, 0))
    if (frame) bringIntoView(copies, frame)
    this.drawings.push(...copies)
    this.selectedId = copies[0].id
    this.extraSelectedIds = new Set(copies.slice(1).map((copy) => copy.id))
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  bringSelectionToFront(): void {
    this.reorderSelection('front')
  }

  sendSelectionToBack(): void {
    this.reorderSelection('back')
  }

  private reorderSelection(where: 'front' | 'back'): void {
    const ids = new Set(this.selectionIds())
    if (ids.size === 0) return
    const inSelection = this.drawings.filter((drawing) => ids.has(drawing.id))
    const rest = this.drawings.filter((drawing) => !ids.has(drawing.id))
    const next = where === 'front' ? [...rest, ...inSelection] : [...inSelection, ...rest]
    if (next.every((drawing, index) => drawing === this.drawings[index])) return
    this.recordHistory(this.historySnapshot())
    this.drawings = next
    this.persist()
    this.repaint?.()
  }

  /** Swap the anchor direction of the selected Fibonacci drawing (0% ↔ 100%). */
  reverseSelectedFibonacci(): void {
    const drawing = this.getSelected()
    // Time zones reverse too — swapping a/b projects the sequence backwards.
    if (!drawing || (!isFibonacciDrawing(drawing) && drawing.kind !== 'fibonacci-time-zones')) return
    this.recordHistory(this.historySnapshot())
    const a = drawing.a
    drawing.a = drawing.b
    drawing.b = a
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  getDrawingCount(): number {
    return this.drawings.length
  }

  /** How many drawings "Clear all" will actually remove — locked drawings
   *  are excluded, matching the delete/nudge actions which already skip
   *  locked drawings rather than silently discarding them. */
  getClearableDrawingCount(): number {
    return this.drawings.filter((drawing) => !drawing.locked).length
  }

  setStorageScope(scope: string): void {
    const nextKey = scopedStorageKey(scope)
    if (nextKey === this.storageKey) return
    this.draft = null
    this.draftMoved = false
    this.draftStage = null
    this.strokeAt = null
    this.measure = null
    this.measureMoved = false
    this.drag = null
    this.dragHistory = null
    this.selectedId = null
    this.extraSelectedIds.clear()
    this.marquee = null
    this.modPress = null
    this.closeBook()
    this.storageKey = nextKey
    this.book = this.openBook(false)
    this.notifySelection()
    this.onDrawingsChange(this.drawings.length)
    this.repaint?.()
  }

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

  undo(): boolean {
    const previous = this.book.undoStack.pop()
    if (!previous) return false
    this.book.redoStack.push({ ...this.historySnapshot(), step: movedStep() })
    if (this.book.redoStack.length > HISTORY_LIMIT) this.book.redoStack.shift()
    this.restoreHistory(previous)
    return true
  }

  redo(): boolean {
    if (this.redoStep() === null) return false
    const next = this.book.redoStack.pop()
    if (!next) return false
    this.book.undoStack.push({ ...this.historySnapshot(), step: movedStep() })
    if (this.book.undoStack.length > HISTORY_LIMIT) this.book.undoStack.shift()
    this.restoreHistory(next)
    return true
  }

  /** The place of the step undo would take back (null: none), to weigh against other histories'. */
  undoStep(): number | null {
    const top = this.book.undoStack.at(-1)
    return top ? top.step ?? 0 : null
  }

  /** The place of the step redo would put back (null: none, or a step made since rules it out). */
  redoStep(): number | null {
    const top = this.book.redoStack.at(-1)
    if (!top) return null
    return top.step === undefined || stillRedoable(top.step) ? top.step ?? 0 : null
  }

  /** Restyles every selected drawing (the toolbar changes them all), as
   *  one undo step; a name goes to the primary alone. */
  updateSelected(patch: DrawingStylePatch): void {
    const drawing = this.getSelected()
    if (!drawing) return
    const before = this.historySnapshot()
    const targets = this.selectionDrawings()
    const serializedBefore = JSON.stringify(targets)
    const styles = targets.map(styleOf)
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim()
      drawing.name = trimmed === '' ? undefined : trimmed
    }
    for (const target of targets) {
      if (patch.lineColor !== undefined) target.lineColor = patch.lineColor
      if (patch.lineOpacity !== undefined) target.lineOpacity = clamp01(patch.lineOpacity)
      if (patch.lineWidth !== undefined) target.lineWidth = Math.max(1, Math.min(4, Math.round(patch.lineWidth)))
      if (patch.lineStyle !== undefined) target.lineStyle = patch.lineStyle
      if (patch.locked !== undefined) target.locked = patch.locked
      // Fill, level-table, midline, extend and wave fields are the tool's own.
      toolForDrawing(target).applyStylePatch?.(target, patch)
    }
    if (JSON.stringify(targets) === serializedBefore) return
    this.rememberRestyled(targets, styles)
    const mergeKey = patch.lineOpacity !== undefined
      ? `opacity:${drawing.id}:line`
      : patch.fillOpacity !== undefined
        ? `opacity:${drawing.id}:fill`
        : undefined
    this.recordHistory(before, mergeKey)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /**
   * Changes every selected drawing through `change` (the toolbar's controls:
   *), as one undo step if it changed anything; `mergeKey` folds rapid
   * edits of one control (a held slider) into one step.
   */
  updateSelectionWith(change: (drawing: Drawing) => void, mergeKey?: string): void {
    const targets = this.selectionDrawings()
    if (targets.length === 0) return
    const before = this.historySnapshot()
    const serializedBefore = JSON.stringify(targets)
    const styles = targets.map(styleOf)
    for (const target of targets) this.changeKeepingName(target, change)
    if (JSON.stringify(targets) === serializedBefore) return
    this.rememberRestyled(targets, styles)
    this.recordHistory(before, mergeKey === undefined ? undefined : `${mergeKey}:${this.selectedId}`)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** The drawings a settings dialog is open on: what it applies live isn't their tool's style until Ok keeps it. */
  private readonly settingsOpen = new Set<string>()

  /**
   * For a dialog that edits the picked drawing live without a settings session
   * (the Fibonacci and Elliott ones): its edits aren't the tool's style until
   * `release(true)` (Done) keeps what they did; `release(false)` (Cancel puts the
   * drawing back) leaves the tool's style as it was. Null when nothing is picked.
   */
  holdStyle(): ((keep: boolean) => void) | null {
    const drawing = this.getSelected()
    if (!drawing) return null
    const { id } = drawing
    const start = styleOf(drawing)
    this.settingsOpen.add(id)
    return (keep) => {
      this.settingsOpen.delete(id)
      const now = this.drawings.find((entry) => entry.id === id)
      if (keep && now && styleOf(now) !== start) rememberToolStyle(now)
    }
  }

  /**
   * The drawings an edit restyled (their style values differ from `styles`,
   * from before it) give their tool's style to the drawings made next.
   * A lock, a rename or a move leaves the style as it was, so it's not touched.
   */
  private rememberRestyled(drawings: readonly Drawing[], styles: readonly string[]): void {
    drawings.forEach((drawing, index) => {
      if (this.settingsOpen.has(drawing.id) || styleOf(drawing) === styles[index]) return
      rememberToolStyle(drawing)
    })
  }

  /**
   * Runs `change` on `drawing`. When it turns the drawing into another kind (a
   * pitchfork's Style), a numbered name goes with the kind: it takes the next
   * number of the new one on this chart (a name given by hand stays).
   */
  private changeKeepingName(drawing: Drawing, change: (drawing: Drawing) => void): void {
    const kind = drawing.kind
    const numbered = isAutoName(drawing)
    change(drawing)
    if (drawing.kind !== kind && numbered) drawing.name = nextDrawingName(this.drawings.filter((entry) => entry !== drawing), drawing.kind)
  }

  /**
   * Changes the selected drawing through `change` (a settings row's write, a
   * menu item's edit), as one undo step if it changed anything. Unlike
   * updateSelected nothing is clamped here: the caller writes valid values.
   * `mergeKey` folds rapid edits of one control (a held slider) into one step.
   */
  updateSelectedWith(change: (drawing: Drawing) => void, mergeKey?: string): void {
    const drawing = this.getSelected()
    if (!drawing) return
    const before = this.historySnapshot()
    const serializedBefore = JSON.stringify(drawing)
    const style = styleOf(drawing)
    this.changeKeepingName(drawing, change)
    if (JSON.stringify(drawing) === serializedBefore) return
    this.rememberRestyled([drawing], [style])
    this.recordHistory(before, mergeKey === undefined ? undefined : `${mergeKey}:${drawing.id}`)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /**
   * Opens a settings session on the selected drawing (a settings dialog).
   * Edits made meanwhile apply live and record history as usual; ending the
   * session folds them: commit leaves one undo step (none if nothing changed),
   * cancel puts the drawing back as it was and leaves none.
   */
  beginSettingsSession(): SettingsSession | null {
    const drawing = this.getSelected()
    if (!drawing) return null
    this.settingsOpen.add(drawing.id)
    return {
      drawingId: drawing.id,
      before: this.historySnapshot(),
      undoTop: this.book.undoStack.at(-1) ?? null,
      redo: this.book.redoStack.map(cloneHistoryState),
    }
  }

  /** Ends a session keeping its edits, as one undo step. */
  commitSettingsSession(session: SettingsSession): void {
    this.settingsOpen.delete(session.drawingId)
    // Gone (deleted, another instrument's book): its steps aren't ours to fold.
    if (!this.drawings.some((drawing) => drawing.id === session.drawingId)) return
    this.dropSessionHistory(session)
    const now = this.drawings.find((drawing) => drawing.id === session.drawingId)
    const then = session.before.drawings.find((drawing) => drawing.id === session.drawingId)
    // What Ok keeps is the tool's style from now on (what Cancel puts back is not).
    if (now && then && styleOf(now) !== styleOf(then)) rememberToolStyle(now)
    if (now && then && JSON.stringify(now) !== JSON.stringify(then)) {
      this.book.undoStack.push({ ...cloneHistoryState(session.before), step: newStep() })
      if (this.book.undoStack.length > HISTORY_LIMIT) this.book.undoStack.shift()
      this.book.redoStack = []
    } else {
      this.restoreSessionRedo(session)
    }
  }

  /** Ends a session undoing its edits, leaving no undo step. */
  cancelSettingsSession(session: SettingsSession): void {
    this.settingsOpen.delete(session.drawingId)
    if (!this.drawings.some((drawing) => drawing.id === session.drawingId)) return
    this.dropSessionHistory(session)
    this.restoreSessionRedo(session)
    const then = session.before.drawings.find((drawing) => drawing.id === session.drawingId)
    const index = this.drawings.findIndex((drawing) => drawing.id === session.drawingId)
    if (!then || index < 0 || JSON.stringify(this.drawings[index]) === JSON.stringify(then)) return
    this.drawings[index] = cloneDrawing(then)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** The redo steps from before `session`, back: its own steps came to nothing, so they can still be redone (renumbered after them). */
  private restoreSessionRedo(session: SettingsSession): void {
    this.book.redoStack = session.redo.map((entry) => ({ ...entry, step: movedStep() }))
  }

  /** Drops the undo steps recorded since `session` began. */
  private dropSessionHistory(session: SettingsSession): void {
    const stack = this.book.undoStack
    const keep = session.undoTop === null ? 0 : stack.indexOf(session.undoTop) + 1
    stack.length = Math.max(0, Math.min(stack.length, keep))
    this.book.lastHistoryMergeKey = null
    this.book.lastHistoryMergeAt = 0
  }

  previewSelectedFibonacciLevels(levels: readonly FibonacciLevel[]): void {
    const drawing = this.getSelected()
    if (!drawing || !hasFibonacciLevels(drawing)) return
    drawing.levels = normalizeFibonacciLevels(cloneFibonacciLevels(levels), defaultLevelsFor(drawing.kind))
    drawing.multicolor = true
    this.repaint?.()
  }

  updateSelectedFibonacciLevels(
    levels: readonly FibonacciLevel[],
    previousLevels?: readonly FibonacciLevel[],
  ): void {
    const drawing = this.getSelected()
    if (!drawing || !hasFibonacciLevels(drawing)) return
    const fallback = defaultLevelsFor(drawing.kind)
    const before = this.historySnapshot()
    if (previousLevels) {
      const previousDrawing = before.drawings.find((candidate) => candidate.id === drawing.id)
      if (previousDrawing && hasFibonacciLevels(previousDrawing)) {
        previousDrawing.levels = normalizeFibonacciLevels(cloneFibonacciLevels(previousLevels), fallback)
        previousDrawing.multicolor = true
      }
    }
    const next = normalizeFibonacciLevels(cloneFibonacciLevels(levels), fallback)
    const previous = previousLevels
      ? normalizeFibonacciLevels(cloneFibonacciLevels(previousLevels), fallback)
      : normalizeFibonacciLevels(drawing.levels, fallback)
    // The style the drawing had before the levels were set (a preview may have changed them already): the level table's own edit is the restyle.
    const styleBefore = styleOf({ ...drawing, levels: previous } as Drawing)
    drawing.levels = next
    drawing.multicolor = true
    if (JSON.stringify(previous) === JSON.stringify(next)) {
      this.repaint?.()
      return
    }
    this.rememberRestyled([drawing], [styleBefore])
    this.recordHistory(before)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Commits one pivot's price and/or time — the Coordinates tab's per-row
   *  edit. Only the field(s) passed change; a price edit never touches the
   *  point's time (and vice versa), so it never silently snaps the point to a
   *  different bar. mergeKey folds rapid edits to the same field (holding a
   *  native number-input's spinner) into one undo step. */
  updateSelectedElliottPoint(index: number, patch: Partial<DrawingPoint>): void {
    const drawing = this.getSelected()
    if (!drawing || !isElliottWaveDrawing(drawing)) return
    if (index < 0 || index >= drawing.points.length) return
    const current = drawing.points[index]
    const next: DrawingPoint = { ...current, ...patch }
    if (next.time === current.time && next.price === current.price) return
    const before = this.historySnapshot()
    drawing.points[index] = next
    const field = patch.price !== undefined ? 'price' : 'time'
    this.recordHistory(before, `elliott-point:${drawing.id}:${index}:${field}`)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Bulk-restores an Elliott wave's settings-editable fields in one
   *  history step — the settings dialog's Cancel action. */
  restoreSelectedElliottSnapshot(snapshot: ElliottWaveSnapshot): void {
    const drawing = this.getSelected()
    if (!drawing || !isElliottWaveDrawing(drawing) || drawing.id !== snapshot.id) return
    const before = this.historySnapshot()
    restoreElliottSnapshot(drawing, snapshot)
    if (JSON.stringify(before.drawings.find((candidate) => candidate.id === drawing.id)) === JSON.stringify(drawing)) return
    this.recordHistory(before)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** The selected drawing's template-able settings (Elliott / Fibonacci only). */
  getSelectedTemplateSettings(): DrawingTemplatePayload | null {
    const drawing = this.getSelected()
    return drawing ? extractDrawingSettings(drawing) : null
  }

  /**
   * Restyles the selected drawing from a template in ONE history step. Goes
   * around updateSelected on purpose: that path resets Fibonacci multicolor on
   * any colour change and clears resolutionVisibility on an intervalVisibility
   * change, so field-by-field patching would both reorder-corrupt the result
   * and cost several undo steps. Returns false when the template doesn't fit.
   */
  applySelectedTemplate(payload: DrawingTemplatePayload): boolean {
    const drawing = this.getSelected()
    if (!drawing) return false
    const next = applyDrawingTemplate(drawing, payload)
    if (!next) return false
    if (JSON.stringify(next) === JSON.stringify(drawing)) return true
    const before = this.historySnapshot()
    const style = styleOf(drawing)
    const index = this.drawings.findIndex((candidate) => candidate.id === drawing.id)
    this.drawings[index] = next
    this.rememberRestyled([next], [style])
    this.recordHistory(before)
    this.persist()
    this.notifySelection()
    this.repaint?.()
    return true
  }

  /** Deep copies of every committed drawing on this pane's instrument. */
  exportDrawings(): Drawing[] {
    return this.drawings.map((drawing) => cloneDrawing(drawing))
  }

  deleteSelected(): void {
    // Only what's on screen: a selected drawing that went out of sight stays.
    const visible = new Set(this.drawings.filter((drawing) => this.isVisibleNow(drawing)).map((drawing) => drawing.id))
    const ids = new Set(this.selectionIds().filter((id) => visible.has(id)))
    if (ids.size === 0) return
    const next = this.drawings.filter((drawing) => !ids.has(drawing.id))
    if (next.length === this.drawings.length) return
    this.recordHistory(this.historySnapshot())
    this.drawings = next
    this.selectedId = null
    this.extraSelectedIds.clear()
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Clears every unlocked drawing; locked drawings are left in place, same
   *  as delete and nudge already leave them untouched. */
  clearAll(): void {
    const clearable = this.drawings.some((drawing) => !drawing.locked)
    if (!clearable && !this.draft && !this.measure) return
    if (clearable) this.recordHistory(this.historySnapshot())
    this.drawings = this.drawings.filter((drawing) => drawing.locked)
    this.draft = null
    this.draftStage = null
    this.strokeAt = null
    this.measure = null
    this.measureMoved = false
    this.drag = null
    this.dragHistory = null
    this.selectedId = null
    this.extraSelectedIds.clear()
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  cancelDraft(): void {
    if (this.draft) {
      this.draft = null
      this.draftMoved = false
      this.draftStage = null
      this.strokeAt = null
      this.repaint?.()
      return
    }
    if (this.measure) this.clearMeasure()
  }

  hover(x: number, y: number): string | null {
    const cursor = this.hoverAt(x, y)
    this.reportCrosshair()
    return cursor
  }

  /** Lock vertical cursor line by time: the crosshair's vertical line
   *  stays on `time`'s bar, and the legend reads it; null frees it. */
  setCursorLock(time: number | null): void {
    if (this.cursorLock === time) return
    this.cursorLock = time
    this.reportCrosshair()
    this.repaint?.()
  }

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

  /** Tells onCrosshairMove where this chart's own crosshair is (once per change). */
  private reportCrosshair(): void {
    const frame = this.baseFrame
    const pos = this.showsCrosshair() ? this.hoverPos : null
    let point: SyncedCrosshair | null = null
    if (frame && pos && frame.ts.count > 0) {
      point = {
        time: this.cursorLock ?? slotAt(frame, pos.x).time,
        price: inMain(frame, pos.y) ? frame.yToPrice(pos.y) : null,
      }
    }
    const key = point ? `${point.time}|${point.price}` : null
    if (key === this.lastReported) return
    this.lastReported = key
    this.onCrosshairMove(point)
  }

  private hoverAt(x: number, y: number): string | null {
    this.enterMain()
    const frame = this.frame
    if (!frame || x < 0 || y < 0 || x > frame.plotWidth || y > frame.contentHeight) {
      this.hoverPos = null
      this.pointerPos = null
      return null
    }
    this.pointerPos = { x, y }
    // A drawing being placed (or a measure) follows the pointer in the pane
    // it started in; otherwise it's the pane under the pointer.
    const pane = this.draft || this.measure?.active ? this.gesturePane : this.paneAtY(y)
    if (pane === null || !this.enterPane(pane)) {
      // Between panes, or a pane drawn too small: the crosshair runs on, nothing to pick.
      this.hoverPos = this.showsCrosshair() ? { x, y } : null
      return null
    }
    // hoverPos stays in canvas rows (the crosshair's); points and hits use the pane's.
    const ly = y - this.activeTop
    if (this.measure?.active) {
      const point = this.pointFromXY(x, ly, true)
      if (point) this.measure.b = point
      this.hoverPos = { x, y }
      this.repaint?.()
      return 'crosshair'
    }
    if (this.draft && isDrawingKind(this.tool)) {
      const point = this.strokeAt ? null : this.pointFromXY(x, ly, true)
      if (point) this.updateDraft(point)
      this.hoverPos = { x, y }
      this.repaint?.()
      return 'crosshair'
    }
    this.hoverPos = this.showsCrosshair() ? { x, y } : null
    if (pane === undefined && this.onAddAlertButton(x)) return 'pointer'
    if (isDrawingKind(this.tool) || this.tool === 'measure') return 'crosshair'
    const handle = this.hitHandle(x, ly, HANDLE_HIT_RADIUS)
    if (handle) return handle.drawing.locked ? 'pointer' : 'grab'
    const drawing = this.hitDrawing(x, ly)
    if (drawing && !(!this.selectionIds().includes(drawing.id) && this.onFillOnly(drawing, x, ly))) return drawing.locked ? 'pointer' : 'move'
    return this.hoverTarget(x, y) ?? (this.tool === 'arrow' ? 'default' : 'crosshair')
  }

  /** A drawing placed whole by one press (a horizontal or vertical line, a
   *  horizontal ray, a cross line) put down at the pointer as a press there
   *  would, magnet and all: Alt+H and the like. False when the
   *  pointer isn't over a pane, or the tool takes more than one press. */
  placeAtPointer(kind: DrawingKind): boolean {
    const pos = this.pointerPos
    if (!pos || toolFor(kind).placement !== 'press' || this.draft) return false
    this.enterMain()
    const pane = this.paneAtY(pos.y)
    if (pane === null || !this.enterPane(pane)) return false
    const frame = this.frame
    const y = pos.y - this.activeTop
    if (!frame || pos.x < 0 || y < 0 || pos.x > frame.plotWidth || y > frame.plotHeight) return false
    const point = this.pointFromXY(pos.x, y, true)
    if (!point) return false
    this.commitDrawing(this.createDrawing(kind, point, pos.x))
    this.repaint?.()
    return true
  }

  pointerDown(x: number, canvasY: number, pointerType = 'mouse', shiftKey = false, modKey = false): boolean {
    this.enterMain()
    // A drawing being placed (or a measure) carries on in the pane it started in.
    const pane = this.draft || this.measure?.active ? this.gesturePane : this.paneAtY(canvasY)
    if (pane === null || !this.enterPane(pane)) return false
    const frame = this.frame
    const y = canvasY - this.activeTop
    if (!frame || x < 0 || y < 0 || x > frame.plotWidth || y > frame.plotHeight) return false
    this.gesturePane = pane
    const onPriceChart = pane === undefined
    // Touch has no hover, so it never sees the ⊕; Shift+press still measures.
    if (onPriceChart && pointerType !== 'touch' && !shiftKey && !modKey && this.onAddAlertButton(x)) {
      this.addAlertPress = frame.yToPrice(y)
      return true
    }
    // Measuring reads prices and candles, so it's the price chart's alone.
    const measureRequested = onPriceChart && (this.measure?.active === true
      || this.tool === 'measure'
      || (shiftKey && this.tool === 'crosshair'))
    if (this.measure && !this.measure.active) this.clearMeasure(false)
    if (measureRequested) {
      const point = this.pointFromXY(x, y, true)
      if (!point) return false
      if (this.measure?.active) {
        this.measure.b = point
        if (this.measureHasSize(this.measure)) this.completeMeasure()
        this.repaint?.()
        return true
      }
      this.measure = { a: point, b: { ...point }, active: true, quick: shiftKey }
      this.measureMoved = false
      this.select(null)
      this.repaint?.()
      return true
    }
    if (isDrawingKind(this.tool)) {
      const point = this.pointFromXY(x, y, true)
      if (!point) return false
      const tool = toolFor(this.tool)
      if (tool.placement === 'press') {
        // One press places it whole (a position's target and stop zones are
        // then dragged into place: it lands selected, handles showing).
        this.commitDrawing(this.createDrawing(this.tool, point, x))
        return true
      }
      if (tool.placement === 'stroke') {
        // Drawn while held: from the press, not the magnet's candle.
        this.draft = this.createDrawing(this.tool, this.strokePoint(x, y), x)
        this.draftStage = null
        this.draftMoved = false
        this.strokeAt = { x, y }
        this.select(null)
        this.repaint?.()
        return true
      }
      if (this.draft) {
        const draft = this.draft
        const draftTool = toolForDrawing(draft)
        this.updateDraft(point)
        if (draftTool.draft) {
          // A multi-press placement: the tool says whether this press moves it
          // on a stage or places it.
          const step = draftTool.draft.press(draft, this.draftStage, this.draftContext())
          this.draftStage = step.stage
          if (step.commit) this.commitDrawing(draft)
          this.draftMoved = false
        } else if (this.drawingHasSize(draft)) {
          this.commitDrawing(draft)
        }
        this.repaint?.()
        return true
      }
      this.draft = this.createDrawing(this.tool, point, x)
      this.draftStage = tool.draft?.initialStage ?? null
      this.draftMoved = false
      this.select(null)
      this.repaint?.()
      return true
    }

    const radius = pointerType === 'touch' ? TOUCH_HANDLE_HIT_RADIUS : HANDLE_HIT_RADIUS
    // Several at once, with the pointer (Cross-Hair or Arrow): ⌘ (Ctrl)
    // and a click adds a drawing or takes it out, a drag on empty chart boxes
    // them in; on a drawing, a ⌘-drag copies it instead. Shift does the
    // same with the Arrow (with the Cross-Hair, Shift measures: above).
    const pointerTool = this.tool === 'arrow' || this.tool === 'crosshair'
    if (pointerTool && (modKey || (shiftKey && this.tool === 'arrow'))) {
      const target = this.hitHandle(x, y, radius)?.drawing ?? this.hitDrawing(x, y)
      if (target && modKey) {
        this.modPress = { id: target.id, x, y }
        return true
      }
      if (target) {
        this.select(target.id, true)
        return true
      }
      this.marquee = { x0: x, y0: y, x1: x, y1: y }
      this.repaint?.()
      return true
    }
    const handle = this.hitHandle(x, y, radius)
    if (handle) {
      this.select(handle.drawing.id)
      if (handle.drawing.locked) return true
      const start = this.pointFromXY(x, y, false)
      if (!start) return true
      this.drag = {
        drawingId: handle.drawing.id,
        role: handle.role,
        start,
        original: cloneDrawing(handle.drawing),
      }
      this.dragHistory = this.historySnapshot()
      return true
    }

    const drawing = this.hitDrawing(x, y)
    if (!drawing || (!this.selectionIds().includes(drawing.id) && this.onFillOnly(drawing, x, y))) {
      // Inside a drawing's shading, a drag scrolls the chart and a click
      // picks the drawing (tap below).
      this.select(null)
      return false
    }
    if (!this.selectionIds().includes(drawing.id)) this.select(drawing.id)
    if (drawing.locked) return true
    const start = this.pointFromXY(x, y, false)
    if (!start) return true
    // Drawings on other panes are measured in other units, so they stay put.
    const members = this.selectionDrawings().filter((entry) => !entry.locked && !entry.hidden && entry.pane === drawing.pane)
    const group = members.length > 1
      ? new Map(members.map((entry) => [entry.id, cloneDrawing(entry)]))
      : undefined
    this.drag = { drawingId: drawing.id, role: 'body', start, original: cloneDrawing(drawing), group }
    this.dragHistory = this.historySnapshot()
    return true
  }

  /** A click on a drawing's shading (a drag there scrolls the chart): picks it. */
  tap(x: number, canvasY: number): boolean {
    if (isDrawingKind(this.tool) || this.tool === 'measure' || this.draft || this.measure?.active) return false
    const pane = this.paneAtY(canvasY)
    if (pane === null || !this.enterPane(pane)) return false
    const drawing = this.hitDrawing(x, canvasY - this.activeTop)
    if (!drawing) return false
    this.select(drawing.id)
    this.repaint?.()
    return true
  }

  pointerMove(x: number, canvasY: number): void {
    if (this.addAlertPress !== null) {
      this.hoverPos = { x, y: canvasY }
      this.repaint?.()
      return
    }
    if (!this.enterGesturePane()) return
    const y = canvasY - this.activeTop
    if (this.measure?.active) {
      const point = this.pointFromXY(x, y, true)
      if (!point) return
      this.measure.b = point
      this.measureMoved = this.measureHasSize(this.measure)
      this.hoverPos = { x, y: canvasY }
      this.repaint?.()
      return
    }
    if (this.draft && this.strokeAt) {
      this.extendStroke(x, y, false)
      this.hoverPos = { x, y: canvasY }
      this.repaint?.()
      return
    }
    if (this.draft) {
      const point = this.pointFromXY(x, y, true)
      if (!point) return
      this.updateDraft(point)
      this.draftMoved = this.drawingHasSize(this.draft)
      this.hoverPos = { x, y: canvasY }
      this.repaint?.()
      return
    }
    if (this.modPress) {
      if (Math.hypot(x - this.modPress.x, y - this.modPress.y) < CLONE_DRAG_PX) return
      this.startCloneDrag(this.modPress, x, y)
      this.repaint?.()
      return
    }
    if (this.marquee) {
      this.marquee.x1 = x
      this.marquee.y1 = y
      this.repaint?.()
      return
    }
    if (!this.drag) return
    const point = this.dragPoint(x, y, this.drag)
    if (!point) return
    this.updateDrag(point)
    this.hoverPos = { x, y: canvasY }
    this.repaint?.()
  }

  pointerUp(x: number, canvasY: number): void {
    if (this.addAlertPress !== null) {
      // Adds at the price that was under the press, if it ends on the ⊕ too.
      const price = this.addAlertPress
      this.addAlertPress = null
      this.enterMain()
      if (this.baseFrame && inMain(this.baseFrame, canvasY) && this.onAddAlertButton(x)) this.onAddAlert?.(price)
      return
    }
    if (!this.enterGesturePane()) return
    const y = canvasY - this.activeTop
    if (this.measure?.active) {
      const point = this.pointFromXY(x, y, true)
      if (point) this.measure.b = point
      if (this.measureMoved && this.measureHasSize(this.measure)) this.completeMeasure()
      this.measureMoved = false
      this.repaint?.()
      return
    }
    if (this.draft && this.strokeAt) {
      // A stroke ends with the release: kept if it drew something, else dropped.
      this.extendStroke(x, y, true)
      const stroke = this.draft
      if (this.drawingHasSize(stroke)) this.commitDrawing(stroke)
      else this.cancelDraft()
      this.repaint?.()
      return
    }
    if (this.draft) {
      const point = this.pointFromXY(x, y, true)
      if (point) this.updateDraft(point)
      const draftTool = toolForDrawing(this.draft)
      if (draftTool.draft) {
        this.draftStage = draftTool.draft.release(this.draft, this.draftStage, this.draftMoved, this.draftContext())
      } else if (this.draftMoved && this.drawingHasSize(this.draft)) {
        this.commitDrawing(this.draft)
      }
      this.draftMoved = false
      this.repaint?.()
      return
    }
    if (this.modPress) {
      // A ⌘-click: that drawing joins the selection, or leaves it.
      const { id } = this.modPress
      this.modPress = null
      this.select(id, true)
      this.repaint?.()
      return
    }
    if (this.marquee) {
      const frame = this.frame
      const { x0, y0 } = this.marquee
      this.marquee = null
      if (frame) {
        const minX = Math.min(x0, x), maxX = Math.max(x0, x)
        const minY = Math.min(y0, y), maxY = Math.max(y0, y)
        const hits = this.drawings.filter((drawing) => (
          this.inActivePane(drawing)
          && this.isVisibleNow(drawing)
          && this.handlesFor(drawing, frame).some((h) => h.x >= minX && h.x <= maxX && h.y >= minY && h.y <= maxY)
        ))
        this.selectedId = hits[0]?.id ?? null
        this.extraSelectedIds = new Set(hits.slice(1).map((drawing) => drawing.id))
        this.notifySelection()
      }
      this.repaint?.()
      return
    }
    if (!this.drag) return
    const drag = this.drag
    const finalPoint = this.dragPoint(x, y, drag)
    if (finalPoint) this.updateDrag(finalPoint)
    this.hoverPos = { x, y: canvasY }
    this.completeDrag(drag)
  }

  /**
   * A ⌘-press on a drawing has moved: copies of it (or of the whole
   * selection, when it's in one, on its pane) are made where they are, picked,
   * and dragged with the pointer; the originals stay. Letting go keeps them as
   * one undo step; Esc takes them away.
   */
  private startCloneDrag(press: { id: string; x: number; y: number }, x: number, y: number): void {
    this.modPress = null
    const pressed = this.drawings.find((drawing) => drawing.id === press.id)
    const start = this.pointFromXY(press.x, press.y, false)
    if (!pressed || !start) return
    const targets = this.selectionIds().includes(pressed.id)
      ? this.selectionDrawings().filter((drawing) => drawing.pane === pressed.pane && !drawing.hidden)
      : [pressed]
    const before = this.historySnapshot()
    const copies = this.copiesOf(targets)
    this.drawings.push(...copies)
    const primary = copies[targets.indexOf(pressed)] ?? copies[0]
    this.selectedId = primary.id
    this.extraSelectedIds = new Set(copies.filter((copy) => copy !== primary).map((copy) => copy.id))
    this.drag = {
      drawingId: primary.id,
      role: 'body',
      start,
      original: cloneDrawing(primary),
      group: copies.length > 1 ? new Map(copies.map((copy) => [copy.id, cloneDrawing(copy)])) : undefined,
      clone: before,
    }
    this.dragHistory = before
    this.notifySelection()
    const point = this.dragPoint(x, y, this.drag)
    if (point) this.updateDrag(point)
  }

  private completeDrag(drag: DragState): void {
    // A copy is a change wherever it was let go, even where it started.
    const changed = drag.clone !== undefined || (drag.group
      ? [...drag.group].some(([memberId, memberOriginal]) => (
        JSON.stringify(this.drawings.find((entry) => entry.id === memberId)) !== JSON.stringify(memberOriginal)
      ))
      : JSON.stringify(this.drawings.find((drawing) => drawing.id === drag.drawingId))
        !== JSON.stringify(drag.original))
    if (changed && this.dragHistory) this.recordHistory(this.dragHistory)
    this.drag = null
    this.dragHistory = null
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  pointerInterrupted(): void {
    if (this.drag) {
      this.completeDrag(this.drag)
      return
    }
    this.pointerCancel()
  }

  /** Esc: cancels a drag, a box being drawn or a ⌘-press under way (true), or
   *  says there was none (false: the caller lets go of the selection). */
  cancelGesture(): boolean {
    if (!this.drag && !this.marquee && !this.modPress) return false
    this.pointerCancel()
    return true
  }

  pointerCancel(): void {
    this.addAlertPress = null
    this.modPress = null
    if (this.drag?.clone) {
      // Esc mid ⌘-drag: no copies, the selection as it was.
      this.restoreHistory(this.drag.clone)
      this.dragHistory = null
      this.notifySelection()
      this.repaint?.()
      return
    }
    if (this.measure?.active) this.clearMeasure(false)
    if (this.draft) {
      this.draft = null
      this.draftMoved = false
      this.draftStage = null
      this.strokeAt = null
    }
    if (this.drag) {
      if (this.drag.group) {
        for (const [memberId, memberOriginal] of this.drag.group) {
          const index = this.drawings.findIndex((drawing) => drawing.id === memberId)
          if (index >= 0) this.drawings[index] = memberOriginal
        }
      } else {
        const index = this.drawings.findIndex((drawing) => drawing.id === this.drag?.drawingId)
        if (index >= 0) this.drawings[index] = this.drag.original
      }
      this.drag = null
      this.dragHistory = null
      this.notifySelection()
    }
    this.marquee = null
    this.repaint?.()
  }

  private commitDrawing(drawing: Drawing): void {
    this.recordHistory(this.historySnapshot())
    // Named after its tool and a number on this chart.
    if (!drawing.name?.trim()) drawing.name = nextDrawingName(this.drawings, drawing.kind)
    this.drawings.push(drawing)
    // A usage event: which tool placed a drawing (telemetry/events.ts), nothing of the drawing itself.
    noteDrawingPlaced(drawing.kind)
    this.draft = null
    this.draftMoved = false
    this.draftStage = null
    this.strokeAt = null
    this.selectedId = drawing.id
    this.persist()
    this.notifySelection()
    this.tool = 'crosshair'
    this.onToolAutoReset()
    this.repaint?.()
    // A tool whose text isn't optional is typed into as soon as it's placed.
    const textHook = toolForDrawing(drawing).text
    if (textHook && !textHook.optional && this.textEditListener) {
      this.newTextEntry = { id: drawing.id, undoDepth: this.book.undoStack.length }
      this.textEditListener(drawing.id, true)
    }
  }

  // ----- typed text (see ToolTextHook; the editor is the host's) -------

  /** The inline text editor: told when a drawing's text should be typed
   *  (`isNew`: it was just placed). */
  onTextEdit(listener: ((id: string, isNew: boolean) => void) | null): void {
    this.textEditListener = listener
  }

  /** Opens the editor on `id`'s text; false when it has none or is locked. */
  requestTextEdit(id: string): boolean {
    const drawing = this.drawings.find((entry) => entry.id === id)
    if (!drawing || drawing.locked || !toolForDrawing(drawing).text || !this.textEditListener) return false
    this.select(id)
    this.textEditListener(id, false)
    return true
  }

  /** The drawing at canvas (x, y), if any, locked or not (a right-click picks it). */
  drawingAt(x: number, canvasY: number): string | null {
    this.enterMain()
    const pane = this.paneAtY(canvasY)
    if (pane === null || !this.enterPane(pane)) return null
    // Its handles count too: an anchor at the line's end is part of it.
    const drawing = this.hitDrawing(x, canvasY - this.activeTop) ?? this.hitHandle(x, canvasY - this.activeTop, 8)?.drawing ?? null
    this.enterMain()
    return drawing?.id ?? null
  }

  /** The unlocked drawing with text at canvas (x, y), if any (a double-click edits it). */
  textDrawingAt(x: number, canvasY: number): string | null {
    this.enterMain()
    const pane = this.paneAtY(canvasY)
    if (pane === null || !this.enterPane(pane)) return null
    const drawing = this.hitDrawing(x, canvasY - this.activeTop)
    this.enterMain()
    return drawing && !drawing.locked && toolForDrawing(drawing).text ? drawing.id : null
  }

  /** Where `id`'s text is edited, in canvas coordinates, and its text now. */
  textEditTarget(id: string): (TextEditAnchor & { text: string }) | null {
    const drawing = this.drawings.find((entry) => entry.id === id)
    const hook = drawing ? toolForDrawing(drawing).text : undefined
    if (!drawing || !hook) return null
    const region = this.regionFrame(drawing.pane)
    if (!region) return null
    const anchor = hook.anchor(drawing, region.frame)
    return { ...anchor, y: anchor.y + region.top, text: hook.get(drawing) }
  }

  /** Stores typed text (capped). Blank text removes a drawing just placed
   *  whose text isn't optional, and leaves an existing one as it was. A new
   *  drawing's text joins its placement's undo step; an edit is a step of its own. */
  commitText(id: string, text: string, isNew: boolean): void {
    const drawing = this.drawings.find((entry) => entry.id === id)
    const hook = drawing ? toolForDrawing(drawing).text : undefined
    if (!drawing || !hook) return
    const capped = cutUnits(text, MAX_ANNOTATION_TEXT)
    const value = capped.trim() === '' ? '' : capped
    if (value === '' && !hook.optional) {
      if (isNew) this.discardNewText(id)
      return
    }
    if (isNew) this.newTextEntry = null
    if (hook.get(drawing) === value) return
    if (!isNew) this.recordHistory(this.historySnapshot())
    hook.set(drawing, value)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  /** Typing given up: a drawing just placed with no text goes. */
  cancelText(id: string, isNew: boolean): void {
    const drawing = this.drawings.find((entry) => entry.id === id)
    const hook = drawing ? toolForDrawing(drawing).text : undefined
    if (!drawing || !hook || !isNew) return
    if (!hook.optional && hook.get(drawing).trim() === '') this.discardNewText(id)
    else this.newTextEntry = null
  }

  /** Removes a drawing placed for typing and the undo step its placement made. */
  private discardNewText(id: string): void {
    const entry = this.newTextEntry
    this.newTextEntry = null
    const index = this.drawings.findIndex((drawing) => drawing.id === id)
    if (index < 0) return
    this.drawings.splice(index, 1)
    if (entry?.id === id && this.book.undoStack.length === entry.undoDepth) this.book.undoStack.pop()
    if (this.selectedId === id) this.selectedId = null
    this.extraSelectedIds.delete(id)
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  leave(): void {
    this.hoverPos = null
    this.pointerPos = null
    this.reportCrosshair()
    this.repaint?.()
  }

  destroy(): void {
    // Hand the shared book back to the windows still showing this instrument.
    this.closeBook()
    this.book = createBook([])
    this.selectedId = null
    this.hoverPos = null
    this.draft = null
    this.measure = null
    this.measureMoved = false
    this.draftStage = null
    this.strokeAt = null
    this.drag = null
    this.dragHistory = null
    this.frame = null
    this.baseFrame = null
    this.changeListeners.clear()
    this.repaint = null
    this.textEditListener = null
  }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    this.baseFrame = frame
    this.enterMain()
    const candles = this.getCandles()
    // The candle under the crosshair: the OHLC line reads it, and so do the
    // indicator legends (through onHoverIndexChange); otherwise the latest.
    // A locked vertical cursor line holds its bar; otherwise another chart's
    // crosshair (layout sync) stands in when the pointer isn't here.
    const lockX = this.cursorLock !== null && candles.length > 0 && !this.crosshairSuppressed ? slotAt(frame, frame.timeToX(this.cursorLock)).x : null
    const synced = lockX === null && !this.hoverPos && this.syncedCrosshair && candles.length > 0 && !this.crosshairSuppressed ? this.syncedCrosshair : null
    const syncedX = synced ? slotAt(frame, frame.timeToX(synced.time)).x : null
    const hoverX = lockX ?? (this.hoverPos ? this.hoverPos.x : syncedX)
    const hovered = hoverX !== null && candles.length > 0
      ? Math.max(0, Math.min(candles.length - 1, Math.round(frame.ts.xToIndex(hoverX) - 0.5)))
      : null
    if (hovered !== this.hoverIndex) {
      this.hoverIndex = hovered
      this.onHoverIndexChange(hovered)
    }
    const crosshair = this.showsCrosshair() && !this.crosshairSuppressed ? this.hoverPos : null
    // The price chart, then each indicator pane with the drawings on it. With
    // a pane filling the chart (double-click), the price chart has no rows.
    if (frame.plotHeight >= 1) this.renderPane(ctx, undefined)
    for (const region of this.paneRegions()) this.renderPane(ctx, region.id)
    this.enterMain()
    this.drawSelectionTimeAxis(ctx, frame)
    if (crosshair) this.drawCrosshair(ctx, frame, crosshair, lockX)
    else if (lockX !== null) this.drawLockedCursor(ctx, frame, lockX)
    else if (synced) this.drawSyncedCrosshair(ctx, frame, synced)
    if (lockX !== null) this.drawCursorLocks(ctx, frame, lockX)
    // The OHLCV legend is always on: hovered bar while the crosshair is over
    // the chart, latest bar otherwise.
    if (frame.plotHeight >= 1 && candles.length > 0) this.drawCandleLegend(ctx, frame, hovered ?? candles.length - 1)
  }

  /** One pane's drawings, clipped to it: those on it, the one being placed
   *  there, its share of the selection handles, and a box-select in it. */
  private renderPane(ctx: CanvasRenderingContext2D, pane: string | undefined): void {
    if (!this.enterPane(pane)) return
    const frame = this.frame as SurfaceFrame
    const gestureHere = this.gesturePane === pane
    ctx.save()
    ctx.translate(0, this.activeTop)
    ctx.beginPath()
    ctx.rect(0, 0, frame.plotWidth, frame.plotHeight)
    ctx.clip()
    for (const drawing of this.drawings) {
      if (this.inActivePane(drawing) && this.isVisibleNow(drawing)) this.drawDrawing(ctx, frame, drawing)
    }
    if (this.draft && gestureHere) {
      if (!toolForDrawing(this.draft).renderDraft?.(ctx, frame, this.draft, this.draftStage)) {
        this.drawDrawing(ctx, frame, this.draft)
      }
    }
    if (this.measure && pane === undefined) drawMeasure(ctx, frame, this.measure, this.getCandles(), this.pricePrecision)
    for (const drawing of this.selectionDrawings()) {
      if (this.inActivePane(drawing) && this.isVisibleNow(drawing)) this.drawHandles(ctx, frame, drawing)
    }
    if (this.marquee && gestureHere) {
      const { x0, y0, x1, y1 } = this.marquee
      ctx.save()
      ctx.strokeStyle = frame.colors.crosshair
      ctx.fillStyle = 'rgba(41, 98, 255, 0.08)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
      ctx.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0))
      ctx.restore()
    }
    ctx.restore()
  }

  /** The frame drawings on `pane` use: the price chart's own, or one whose row
   *  0 is the pane's top and whose prices are the pane's values. Null when
   *  that pane isn't on screen. */
  /** Where a click at canvas (x, y) on the price chart would land, magnet
   *  and all, as a point (the crosshair shows it before the click). */
  private mainPointAt(x: number, y: number): DrawingPoint | null {
    if (!this.enterPane(undefined)) return null
    const point = this.pointFromXY(x, y - this.activeTop, true)
    this.enterMain()
    return point
  }

  private regionFrame(pane: string | undefined): { frame: SurfaceFrame; top: number } | null {
    const base = this.baseFrame
    if (!base) return null
    if (pane === undefined) {
      if (base.plotHeight < 1) return null
      if (base.plotTop === 0) return { frame: base, top: 0 }
      // Indicator panes above it: its rows start lower down.
      const top = base.plotTop
      return {
        top,
        frame: {
          ...base,
          plotTop: 0,
          contentHeight: base.plotHeight,
          priceToY: (value) => base.priceToY(value) - top,
          yToPrice: (y) => base.yToPrice(y + top),
        },
      }
    }
    const region = this.paneRegions().find((entry) => entry.id === pane)
    if (!region) return null
    // The pane's first row is the line between it and the one above.
    const top = region.top + 1
    const height = region.bottom - top
    if (height < 1) return null
    const scale = region.scale
    return {
      top,
      frame: {
        ...base,
        plotTop: 0,
        plotHeight: height,
        contentHeight: height,
        priceToY: (value) => scale.priceToY(value) - top,
        yToPrice: (y) => scale.yToPrice(y + top),
      },
    }
  }

  /** The pane at canvas `y`: undefined for the price chart, an indicator's
   *  uid for its pane, null for neither. */
  private paneAtY(y: number): string | undefined | null {
    const base = this.baseFrame
    if (!base) return null
    if (inMain(base, y)) return undefined
    return this.paneRegions().find((entry) => y > entry.top && y <= entry.bottom)?.id ?? null
  }

  /** Works in `pane` from here on: its frame, its drawings, its rows. False
   *  when it isn't on screen. */
  private enterPane(pane: string | undefined): boolean {
    const region = this.regionFrame(pane)
    if (!region) return false
    this.frame = region.frame
    this.activePane = pane
    this.activeTop = region.top
    return true
  }

  /** Back to the whole chart, for what isn't any one pane's (the crosshair, the OHLC line). */
  private enterMain(): void {
    this.frame = this.baseFrame
    this.activePane = undefined
    this.activeTop = 0
  }

  /** Enters the pane the current press started in. If it's gone (its
   *  indicator was removed mid-gesture), the gesture is dropped. */
  private enterGesturePane(): boolean {
    if (this.enterPane(this.gesturePane)) return true
    this.enterMain()
    this.pointerCancel()
    return false
  }

  private inActivePane(drawing: Drawing): boolean {
    return drawing.pane === this.activePane
  }

  /** Decimals for the prices drawings print: the instrument's on the price
   *  chart, two for an indicator's values. */
  private labelPrecision(): number {
    return this.activePane === undefined ? this.pricePrecision : 2
  }

  /** Whether the tool shows a crosshair (the arrow doesn't). */
  private showsCrosshair(): boolean {
    return this.tool === 'crosshair' || this.tool === 'measure' || isDrawingKind(this.tool)
  }

  /** A new drawing of `kind` at `point` (pressed at canvas `x`), on the active pane. */
  private createDrawing(kind: DrawingKind, point: DrawingPoint, x: number): Drawing {
    const base = {
      id: createId(),
      ...DEFAULT_DRAWING_STYLE,
      ...(this.activePane !== undefined ? { pane: this.activePane } : {}),
    }
    // In the style the tool was last given, else the built-in one.
    return styledWithToolDefault(toolFor(kind).create(base, point, { intervalMs: this.currentIntervalMs, frame: this.frame, x }))
  }

  private updateDraft(point: DrawingPoint): void {
    const drawing = this.draft
    if (!drawing) return
    toolForDrawing(drawing).updateDraft(drawing, point, this.draftStage)
  }

  /** A stroke's point at (x, y) in the active pane: where the pointer is,
   *  not snapped to a candle or by the magnet (a freehand line isn't). */
  /** Where a drag is: on a candle, as every point is, except a stroke's own
   *  points, which stay where the pointer is, as they were drawn. */
  private dragPoint(x: number, y: number, drag: DragState): DrawingPoint | null {
    const drawing = drag.role === 'body' ? null : this.drawings.find((candidate) => candidate.id === drag.drawingId)
    if (drawing && this.frame && toolForDrawing(drawing).placement === 'stroke') return this.strokePoint(x, y)
    return this.pointFromXY(x, y, dragSnapsToCandles(drag.role))
  }

  private strokePoint(x: number, y: number): DrawingPoint {
    const frame = this.frame as SurfaceFrame
    const px = Math.max(0, Math.min(frame.plotWidth, x))
    const py = Math.max(0, Math.min(frame.plotHeight, y))
    return { time: frame.xToTime(px), price: frame.yToPrice(py) }
  }

  /** Adds (x, y) to the stroke being drawn once it's STROKE_MIN_STEP px from
   *  the last point kept (`last`: the release, kept if it moved at all). */
  private extendStroke(x: number, y: number, last: boolean): void {
    const at = this.strokeAt
    if (!at || !this.frame) return
    const travel = Math.hypot(x - at.x, y - at.y)
    if (travel < (last ? 0.5 : STROKE_MIN_STEP)) return
    this.strokeAt = { x, y }
    this.updateDraft(this.strokePoint(x, y))
  }

  /**
   * Ends an open-ended placement (a polyline) where it is: a double-click on
   * the chart or Enter. The tool decides whether what's been placed is kept
   * (see DraftBehaviour.finish). False when no draft of that sort is going,
   * so the double-click or Enter can do what it otherwise does.
   */
  finishDraft(): boolean {
    const draft = this.draft
    const behaviour = draft ? toolForDrawing(draft).draft : undefined
    if (!draft || !behaviour?.finish) return false
    if (!this.enterPane(this.gesturePane)) {
      this.cancelDraft()
      return true
    }
    if (behaviour.finish(draft, this.draftStage, this.draftContext())) this.commitDrawing(draft)
    else this.cancelDraft()
    this.enterMain()
    return true
  }

  /** What a multi-press placement reads to decide its next step. */
  private draftContext(): DraftContext {
    return { frame: this.frame, hasSize: (drawing) => this.drawingHasSize(drawing) }
  }

  /** Elliott waves can hide themselves outside their configured interval
   *  range (see IntervalVisibility); every other drawing kind is always visible. */
  private isVisibleNow(drawing: Drawing): boolean {
    if (drawing.hidden === true) return false
    return isDrawingOnInterval(drawing, this.currentIntervalMs)
  }

  private drawingHasSize(drawing: Drawing): boolean {
    const frame = this.frame
    if (!frame) return false
    return toolForDrawing(drawing).hasSize(drawing, frame)
  }

  private measureHasSize(measure: MeasureState): boolean {
    return measureHasSize(measure, this.frame)
  }

  private completeMeasure(): void {
    if (!this.measure) return
    this.measure.active = false
    this.measureMoved = false
    if (!this.measure.quick && this.tool === 'measure') {
      this.tool = 'crosshair'
      this.onToolAutoReset()
    }
  }

  private clearMeasure(repaint = true): void {
    this.measure = null
    this.measureMoved = false
    if (repaint) this.repaint?.()
  }

  private updateDrag(point: DrawingPoint): void {
    const drag = this.drag
    if (!drag) return
    const drawing = this.drawings.find((candidate) => candidate.id === drag.drawingId)
    if (!drawing) return
    const original = drag.original
    if (drag.role === 'body') {
      const dt = point.time - drag.start.time
      const dp = point.price - drag.start.price
      if (drag.group) {
        for (const [memberId, memberOriginal] of drag.group) {
          const live = this.drawings.find((entry) => entry.id === memberId)
          if (live) moveDrawing(live, memberOriginal, dt, dp, this.frame, drag.start.price)
        }
        return
      }
      moveDrawing(drawing, original, dt, dp, this.frame, drag.start.price)
      return
    }
    toolForDrawing(drawing).dragHandle(drawing, original, drag.role, point, drag.start, this.frame ?? undefined)
  }

  /** Time always sits on a candle (its open time), so points land where the
   *  crosshair shows; `snap` is the magnet, which also pulls the price to the
   *  candle's open, high, low or close. */
  private pointFromXY(x: number, y: number, snap: boolean): DrawingPoint | null {
    const frame = this.frame
    if (!frame) return null
    const px = Math.max(0, Math.min(frame.plotWidth, x))
    const py = Math.max(0, Math.min(frame.plotHeight, y))
    const raw = { time: slotAt(frame, px).time, price: frame.yToPrice(py) }
    return snap ? this.snapPoint(raw, px, py, frame) : raw
  }

  private snapPoint(raw: DrawingPoint, x: number, y: number, frame: SurfaceFrame): DrawingPoint {
    // The magnet pulls to candle prices, which an indicator's pane doesn't have.
    if (!this.magnetOn || this.magnetBypass || this.activePane !== undefined) return raw
    const candles = this.getCandles()
    if (candles.length === 0) return raw
    const center = Math.round(frame.ts.xToIndex(x) - 0.5)
    const threshold = [0, 48, 96, Number.POSITIVE_INFINITY][this.magnetStrength]
    let best: { point: DrawingPoint; distance: number } | null = null
    for (let index = Math.max(0, center - 2); index <= Math.min(candles.length - 1, center + 2); index += 1) {
      const candle = candles[index]
      for (const price of [candle.open, candle.high, candle.low, candle.close]) {
        const candidate = { time: candle.time, price }
        const distance = Math.hypot(frame.timeToX(candidate.time) - x, frame.priceToY(price) - y)
        if (distance <= threshold && (!best || distance < best.distance)) best = { point: candidate, distance }
      }
    }
    return best?.point ?? raw
  }

  private drawDrawing(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing, forPicking = false): void {
    ctx.save()
    ctx.strokeStyle = drawing.lineColor
    ctx.lineWidth = drawing.lineWidth
    ctx.globalAlpha = drawing.lineOpacity
    setLineStyle(ctx, drawing.lineStyle)
    const context: RenderContext = {
      candles: this.getCandles(),
      precision: this.labelPrecision(),
      isSelected: () => drawing.id === this.selectedId || this.extraSelectedIds.has(drawing.id),
      // Picking paints it as it is when not hovered (and can't ask what's hovered: that's the pick).
      isHovered: () => !forPicking && this.hoverPos !== null && this.hitDrawing(this.hoverPos.x, this.hoverPos.y)?.id === drawing.id,
      leftInset: this.legendInset,
    }
    toolForDrawing(drawing).render(ctx, frame, drawing, context)
    ctx.restore()
  }

  /** The selected drawing's span on the time axis, as is usual: it marks it:
   *  a pale blue band between its times and a blue tag at each end. Drawn
   *  under the crosshair's tag. */
  private drawSelectionTimeAxis(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    const drawing = this.selectedId !== null && this.extraSelectedIds.size === 0
      ? this.drawings.find((candidate) => candidate.id === this.selectedId)
      : undefined
    const times = drawing && this.isVisibleNow(drawing) ? toolForDrawing(drawing).axisTimes?.(drawing) : undefined
    if (!times || times.length === 0) return
    const xs = times.map((time) => frame.timeToX(time))
    const from = Math.max(0, Math.min(...xs))
    const to = Math.min(frame.plotWidth, Math.max(...xs))
    const top = frame.contentHeight + 1
    ctx.save()
    if (to > from) {
      ctx.fillStyle = SELECTION_AXIS_BAND
      ctx.fillRect(from, top, to - from, 18)
    }
    ctx.font = '400 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [index, time] of times.entries()) {
      const x = xs[index]
      if (x < 0 || x > frame.plotWidth) continue
      const text = formatFullTime(time, frame.ts.intervalMs, frame.time)
      const width = Math.ceil(ctx.measureText(text).width) + 12
      const left = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
      ctx.fillStyle = SELECTION_AXIS_TAG
      roundedRect(ctx, left, top, width, 18, 3)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(text, left + width / 2, top + 9)
    }
    ctx.restore()
  }

  private drawHandles(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing): void {
    const handles = this.handlesFor(drawing, frame)
    ctx.save()
    ctx.globalAlpha = 1
    ctx.lineWidth = 2
    ctx.fillStyle = frame.colors.bg
    ctx.strokeStyle = drawing.lineColor
    for (const handle of handles) {
      ctx.beginPath()
      ctx.arc(handle.x, handle.y, HANDLE_RADIUS, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  /** The ⊕ shows with the plain crosshair only, never while drawing or measuring. */
  private addAlertButtonShown(): boolean {
    return this.onAddAlert !== null && this.tool === 'crosshair' && !this.measure?.active
      && this.chartSettings.showCrosshair && this.chartSettings.plusButton && !this.crosshairSuppressed
  }

  /** The ⊕ follows the crosshair up and down, so it owns the plot's last column. */
  private onAddAlertButton(x: number): boolean {
    const frame = this.frame
    if (!frame || !this.addAlertButtonShown()) return false
    const left = frame.plotWidth - ADD_ALERT_INSET
    return x >= left - 2 && x <= left + ADD_ALERT_SIZE + 2
  }

  /** `lockX`: a locked vertical cursor line's bar, which the vertical line and time tag keep to. */
  private drawCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number }, lockX: number | null = null): void {
    if (!this.chartSettings.showCrosshair) return
    if (point.x < 0 || point.y < 0 || point.x > frame.plotWidth || point.y > frame.contentHeight) return
    // Below the price chart it runs through the indicator pane there and
    // reads that pane's value; a drawing being placed, dragged or measured
    // keeps it on the price chart.
    const inPane = !inMain(frame, point.y)
    const gesture = (this.gesturePane === undefined && (this.draft !== null || this.drag !== null || this.measure?.active === true))
      || this.addAlertPress !== null
    const pane = inPane && !gesture ? this.paneAt(point.y) : null
    if (inPane && !pane) return
    // Snap only while a drawing tool (or measure, which places points the
    // same way) is active, mirroring where a click would land (magnet state
    // and Ctrl/Cmd bypass included). The plain crosshair tool always tracks
    // the cursor freely.
    const anchor = !pane && (isDrawingKind(this.tool) || this.tool === 'measure') ? this.mainPointAt(point.x, point.y) : null
    // The vertical line and time tag sit on the candle under the pointer (or
    // the locked one) and show when it opened; the price line follows the pointer.
    const slot = slotAt(frame, lockX ?? point.x)
    // On the candle's wick: the middle column of its odd-width body.
    const x = Math.round((anchor && lockX === null ? frame.timeToX(anchor.time) : slot.x) - 0.5) + 0.5
    const y = Math.round(anchor ? frame.priceToY(anchor.price) : point.y) + 0.5
    ctx.save()
    const size = frame.settings.scaleTextSize
    const tag = tagHeight(size)
    const small = Math.max(15, size + 4)
    ctx.strokeStyle = frame.colors.crosshair
    ctx.lineWidth = frame.settings.crosshairWidth
    ctx.setLineDash(dashPattern(frame.settings.crosshairStyle, frame.settings.crosshairWidth))
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, frame.contentHeight)
    ctx.moveTo(0, y)
    ctx.lineTo(frame.plotWidth, y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = scaleFont(size)
    // In a pane the tag shows the pane's value and stays inside the pane.
    const band = pane ?? { top: frame.plotTop, bottom: frame.plotTop + frame.plotHeight }
    const crossPrice = anchor ? anchor.price : frame.yToPrice(point.y)
    // On a percent axis the tag reads as a change, with the price in small print under it.
    const percentBase = pane ? null : frame.percentBaseline ?? null
    const priceText = pane ? pane.value : percentBase === null ? formatPrice(crossPrice, this.pricePrecision)
      : frame.priceMode === 'indexed' ? formatIndexed(crossPrice, percentBase) : formatPercentChange(crossPrice, percentBase)
    const timeText = formatFullTime(anchor && lockX === null ? anchor.time : slot.time, frame.ts.intervalMs, frame.time)
    ctx.fillStyle = frame.colors.crosshairTagBg
    const priceTagCenter = Math.max(band.top + tag / 2, Math.min(y, band.bottom - tag / 2))
    roundedRect(ctx, frame.plotWidth + 1, priceTagCenter - tag / 2, Math.max(1, frame.width - frame.plotWidth - 1), tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(priceText, frame.plotWidth + 6, priceTagCenter)
    if (percentBase !== null) {
      ctx.fillStyle = frame.colors.crosshairTagBg
      roundedRect(ctx, frame.plotWidth + 1, priceTagCenter + tag / 2 + 1, Math.max(1, frame.width - frame.plotWidth - 1), small, 3)
      ctx.fill()
      ctx.fillStyle = frame.colors.crosshairTagText
      ctx.font = scaleFont(size - 1)
      ctx.fillText(formatPrice(crossPrice, this.pricePrecision), frame.plotWidth + 6, priceTagCenter + tag / 2 + 1 + small / 2 + 0.5)
      ctx.font = scaleFont(size)
    }
    if (!pane && this.addAlertButtonShown()) {
      const left = frame.plotWidth - ADD_ALERT_INSET
      ctx.fillStyle = frame.colors.crosshairTagBg
      roundedRect(ctx, left, priceTagCenter - ADD_ALERT_SIZE / 2, ADD_ALERT_SIZE, ADD_ALERT_SIZE, 3)
      ctx.fill()
      drawCirclePlus(ctx, left + ADD_ALERT_SIZE / 2, priceTagCenter, frame.colors.crosshairTagText)
    }
    const width = Math.ceil(ctx.measureText(timeText).width) + 12
    const tagLeft = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
    ctx.fillStyle = frame.colors.crosshairTagBg
    roundedRect(ctx, tagLeft, frame.contentHeight + 1, width, tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'center'
    ctx.fillText(timeText, tagLeft + width / 2, frame.contentHeight + 1 + tag / 2)
    ctx.restore()
  }

  /** A locked vertical cursor line with the pointer away: the line and its time tag. */
  private drawLockedCursor(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void {
    if (!this.chartSettings.showCrosshair) return
    const slot = slotAt(frame, lockX)
    if (slot.x < 0 || slot.x > frame.plotWidth) return
    const x = Math.round(slot.x) + 0.5
    const size = frame.settings.scaleTextSize
    const tag = tagHeight(size)
    ctx.save()
    ctx.strokeStyle = frame.colors.crosshair
    ctx.lineWidth = frame.settings.crosshairWidth
    ctx.setLineDash(dashPattern(frame.settings.crosshairStyle, frame.settings.crosshairWidth))
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, frame.contentHeight)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = scaleFont(size)
    ctx.textBaseline = 'middle'
    const timeText = formatFullTime(slot.time, frame.ts.intervalMs, frame.time)
    const width = Math.ceil(ctx.measureText(timeText).width) + 12
    const tagLeft = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
    ctx.fillStyle = frame.colors.crosshairTagBg
    roundedRect(ctx, tagLeft, frame.contentHeight + 1, width, tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'center'
    ctx.fillText(timeText, tagLeft + width / 2, frame.contentHeight + 1 + tag / 2)
    ctx.restore()
  }

  /** A small padlock on the locked line at the foot of the price chart and of each pane. */
  private drawCursorLocks(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void {
    if (!this.chartSettings.showCrosshair || lockX < 0 || lockX > frame.plotWidth) return
    const x = Math.round(lockX)
    const bottoms = [
      ...(frame.plotHeight >= 1 ? [frame.plotTop + frame.plotHeight] : []),
      ...this.paneRegions().map((region) => region.bottom),
    ]
    ctx.save()
    ctx.fillStyle = frame.colors.crosshairTagBg
    ctx.strokeStyle = frame.colors.crosshairTagText
    ctx.lineWidth = 1
    for (const bottom of bottoms) {
      const top = Math.round(bottom) - 15
      roundedRect(ctx, x - 6, top, 12, 13, 3)
      ctx.fill()
      // The shackle, then the body.
      ctx.beginPath()
      ctx.arc(x, top + 6, 2, Math.PI, 0)
      ctx.stroke()
      ctx.fillStyle = frame.colors.crosshairTagText
      ctx.fillRect(x - 3, top + 6, 6, 4)
      ctx.fillStyle = frame.colors.crosshairTagBg
    }
    ctx.restore()
  }

  /**
   * Another chart's crosshair: a vertical line on the candle holding its time,
   * and a price line only when it carries a price (the same symbol).
   */
  private drawSyncedCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: SyncedCrosshair): void {
    if (!this.chartSettings.showCrosshair) return
    const slot = slotAt(frame, frame.timeToX(point.time))
    if (slot.x < 0 || slot.x > frame.plotWidth) return
    const x = Math.round(slot.x) + 0.5
    const y = point.price !== null && frame.plotHeight >= 1 ? Math.round(frame.priceToY(point.price)) + 0.5 : null
    const showPrice = y !== null && inMain(frame, y)
    ctx.save()
    ctx.strokeStyle = frame.colors.crosshair
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, frame.contentHeight)
    if (showPrice) {
      ctx.moveTo(0, y)
      ctx.lineTo(frame.plotWidth, y)
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = '400 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    ctx.textBaseline = 'middle'
    if (showPrice) {
      const center = Math.max(frame.plotTop + 9, Math.min(y, frame.plotTop + frame.plotHeight - 9))
      ctx.fillStyle = frame.colors.crosshairTagBg
      roundedRect(ctx, frame.plotWidth + 1, center - 9, Math.max(1, frame.width - frame.plotWidth - 1), 18, 3)
      ctx.fill()
      ctx.fillStyle = frame.colors.crosshairTagText
      ctx.textAlign = 'left'
      ctx.fillText(formatPrice(point.price as number, this.pricePrecision), frame.plotWidth + 6, center)
    }
    const timeText = formatFullTime(slot.time, frame.ts.intervalMs, frame.time)
    const width = Math.ceil(ctx.measureText(timeText).width) + 12
    const tagLeft = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
    ctx.fillStyle = frame.colors.crosshairTagBg
    roundedRect(ctx, tagLeft, frame.contentHeight + 1, width, 18, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'center'
    ctx.fillText(timeText, tagLeft + width / 2, frame.contentHeight + 10)
    ctx.restore()
  }

  private drawCandleLegend(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, index: number): void {
    const candles = this.getCandles()
    const candle = candles[index]
    if (!candle) return
    const style = this.legendStyle
    const settings = frame.settings
    const up = candle.close >= candle.open
    const value = ensureContrast(up ? frame.colors.up : frame.colors.down, frame.colors.bg)
    const tone = (change: number): string => ensureContrast(change >= 0 ? frame.colors.up : frame.colors.down, frame.colors.bg)
    // The status line (Chart settings > Status line): the bar's values, its
    // change, its volume and the change since the previous day's close.
    const parts: LegendPart[] = []
    if (settings.legendValues) {
      parts.push(
        { key: 'O', label: 'O', text: formatPrice(candle.open, this.pricePrecision), color: value },
        { key: 'H', label: 'H', text: formatPrice(candle.high, this.pricePrecision), color: value },
        { key: 'L', label: 'L', text: formatPrice(candle.low, this.pricePrecision), color: value },
        { key: 'C', label: 'C', text: formatPrice(candle.close, this.pricePrecision), color: value },
      )
    }
    if (settings.legendBarChange) {
      const base = index > 0 ? candles[index - 1].close : candle.open
      parts.push({ key: 'change', label: '', text: changeText(candle.close - base, base, this.pricePrecision), color: tone(candle.close - base) })
    }
    if (style.volume && settings.legendVolume) parts.push({ key: 'Vol', label: 'Vol', text: formatCompact(candle.volume), color: value })
    if (settings.legendDayChange) {
      const day = this.dayChange(frame)
      if (day) parts.push({ key: 'day', label: 'Day', text: changeText(day.change, day.base, this.pricePrecision), color: tone(day.change) })
    }
    if (parts.length === 0) return
    const piece = (part: LegendPart): string => (part.label ? `${part.label} ${part.text}` : part.text)
    const line = (): string => parts.map(piece).join('   ')
    ctx.save()
    ctx.globalAlpha = 1
    ctx.font = LEGEND_FONT
    // On a narrow chart it would run under the market tag: parts make way,
    // the day's change and Vol first, then O, H and L; the close stays.
    const left = (style.left ?? this.legendInset + 8) + (this.legendTitleWidth > 0 ? this.legendTitleWidth + 4 : 0)
    const room = frame.plotWidth - left - this.legendReserve
    for (const key of ['day', 'Vol', 'O', 'H', 'L', 'change']) {
      if (parts.length <= 1 || ctx.measureText(line()).width <= room) break
      const at = parts.findIndex((part) => part.key === key)
      if (at >= 0) parts.splice(at, 1)
    }
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const y = frame.plotTop + style.top
    if (settings.legendBackground) {
      // A see-through backdrop in the chart's colour, as the setting's opacity says.
      ctx.globalAlpha = settings.legendBackgroundOpacity
      ctx.fillStyle = frame.colors.bg
      roundedRect(ctx, left - 4, y - 10, ctx.measureText(line()).width + 8, 20, 4)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    // Straight on the chart: a halo in the chart's colour around the letters
    // keeps it readable over candles and lines. The candle colours are too
    // light to read as text on a white chart.
    let x = left
    for (const part of parts) {
      if (part.label && style.labelColor !== null) {
        // The letters in their own colour, the values in theirs.
        ctx.fillStyle = style.labelColor
        fillTextWithHalo(ctx, `${part.label} `, x, y, frame.colors.bg)
        x += ctx.measureText(`${part.label} `).width
        ctx.fillStyle = part.color
        fillTextWithHalo(ctx, part.text, x, y, frame.colors.bg)
        x += ctx.measureText(`${part.text}   `).width
      } else {
        ctx.fillStyle = part.color
        fillTextWithHalo(ctx, piece(part), x, y, frame.colors.bg)
        x += ctx.measureText(`${piece(part)}   `).width
      }
    }
    ctx.restore()
  }

  /** The last bar's change since the previous day's close: the bar before
   *  this day (on the exchange's clock), or a daily chart's previous bar. */
  private dayChangeCache: { count: number; last: number; base: number | null } | null = null
  private dayChange(frame: SurfaceFrame): { change: number; base: number } | null {
    const candles = this.getCandles()
    const last = candles[candles.length - 1]
    if (!last || candles.length < 2) return null
    let cached = this.dayChangeCache
    if (!cached || cached.count !== candles.length || cached.last !== last.time) {
      let base: number | null = null
      if (frame.ts.intervalMs >= DAY_MS) base = candles[candles.length - 2].close
      else {
        const clock = frame.sessionClock ?? UTC_CLOCK
        const dayOf = (time: number): number => Math.floor((time + clock.offsetMs(time)) / DAY_MS)
        const today = dayOf(last.time)
        for (let i = candles.length - 2; i >= 0; i -= 1) {
          if (dayOf(candles[i].time) < today) {
            base = candles[i].close
            break
          }
        }
      }
      cached = { count: candles.length, last: last.time, base }
      this.dayChangeCache = cached
    }
    return cached.base === null ? null : { change: last.close - cached.base, base: cached.base }
  }

  private handlesFor(drawing: Drawing, frame: SurfaceFrame): ToolHandle[] {
    return toolForDrawing(drawing).handles(drawing, frame, { candles: this.getCandles() })
  }

  private hitHandle(x: number, y: number, radius: number): HandleHit | null {
    const frame = this.frame
    const drawing = this.getSelected()
    if (!frame || !drawing || !this.inActivePane(drawing) || !this.isVisibleNow(drawing)) return null
    for (const handle of this.handlesFor(drawing, frame)) {
      if (Math.hypot(handle.x - x, handle.y - y) <= radius) return { drawing, role: handle.role }
    }
    return null
  }

  /** The drawing under (x, y) in the active pane: the one painted there
   *  (pick-buffer.ts), or where there's no canvas, the one whose hit test says so. */
  private hitDrawing(x: number, y: number): Drawing | null {
    const frame = this.frame
    if (!frame) return null
    const picked = this.pickDrawing(frame, x, y)
    if (picked !== undefined) return picked
    const data = { candles: this.getCandles() }
    for (let index = this.drawings.length - 1; index >= 0; index -= 1) {
      const drawing = this.drawings[index]
      if (!this.inActivePane(drawing) || !this.isVisibleNow(drawing)) continue
      if (toolForDrawing(drawing).hitTest(drawing, frame, x, y, data)) return drawing
    }
    return null
  }

  /** The drawing painted at (x, y) in the active pane; undefined where
   *  there's no canvas to paint them on. */
  private pickDrawing(frame: SurfaceFrame, x: number, y: number, linesOnly = false): Drawing | null | undefined {
    if (!this.picks) return undefined
    const pane = this.activePane
    let buffer = this.picks.get(pane ?? '')
    if (!buffer) {
      const created = PickBuffer.create()
      if (!created) {
        this.picks = null
        return undefined
      }
      buffer = created
      this.picks.set(pane ?? '', buffer)
    }
    const drawings = this.drawings.filter((drawing) => this.inActivePane(drawing) && this.isVisibleNow(drawing))
    buffer.reset(this.pickKey(frame, drawings), frame.plotWidth, frame.plotHeight, (paint) => {
      for (const drawing of drawings) paint(drawing.id, (ctx) => this.drawDrawing(ctx, frame, drawing, true))
    })
    const id = buffer.pick(x, y, linesOnly)
    return id === null ? null : drawings.find((drawing) => drawing.id === id) ?? null
  }

  /**
   * Whether (x, y) is only inside `drawing`'s shading (a Fibonacci band, a
   * rectangle's or a position's fill), not on its lines or labels. A press
   * there on a drawing that isn't selected is the chart's: dragging scrolls
   * it (it grabbed the whole drawing). Once selected, it moves it.
   */
  private onFillOnly(drawing: Drawing, x: number, y: number): boolean {
    const frame = this.frame
    if (!frame) return false
    const byLine = this.pickDrawing(frame, x, y, true)
    return byLine !== undefined && byLine?.id !== drawing.id
  }

  /** Everything the pane's paint depends on: the same key, the same picture. */
  private pickKey(frame: SurfaceFrame, drawings: readonly Drawing[]): string {
    const candles = this.getCandles()
    // The middle price tells a log scale from a linear one over the same range;
    // the last candle moves the tools drawn from the data (VWAP, volume…).
    return JSON.stringify([
      frame.plotWidth, frame.plotHeight, frame.ts.view, frame.yToPrice(0), frame.yToPrice(frame.plotHeight / 2), frame.yToPrice(frame.plotHeight),
      this.selectedId, [...this.extraSelectedIds], this.labelPrecision(), candles.length, candles[candles.length - 1], drawings,
    ])
  }

  private select(id: string | null, additive = false): void {
    if (!additive) {
      const extrasChanged = this.extraSelectedIds.size > 0
      this.extraSelectedIds.clear()
      if (this.selectedId === id && !extrasChanged) return
      this.selectedId = id
      this.notifySelection()
      this.repaint?.()
      return
    }
    if (id === null) return
    if (this.selectedId === id) {
      const [next] = this.extraSelectedIds
      if (next !== undefined) this.extraSelectedIds.delete(next)
      this.selectedId = next ?? null
    } else if (this.extraSelectedIds.has(id)) {
      this.extraSelectedIds.delete(id)
    } else if (this.selectedId === null) {
      this.selectedId = id
    } else {
      this.extraSelectedIds.add(id)
    }
    this.notifySelection()
    this.repaint?.()
  }

  private notifySelection(): void {
    this.onSelectionChange(this.getSelected())
    this.emitChange()
  }

  private historySnapshot(): DrawingHistoryState {
    return {
      drawings: this.drawings.map((drawing) => cloneDrawing(drawing)),
      selectedId: this.selectedId,
      extraSelectedIds: [...this.extraSelectedIds],
    }
  }

  private recordHistory(state: DrawingHistoryState, mergeKey?: string): void {
    const now = Date.now()
    const book = this.book
    const merge = mergeKey !== undefined
      && mergeKey === book.lastHistoryMergeKey
      && now - book.lastHistoryMergeAt < 750
    const step = newStep()
    if (!merge) {
      book.undoStack.push({ ...cloneHistoryState(state), step })
      if (book.undoStack.length > HISTORY_LIMIT) book.undoStack.shift()
    } else {
      // The run of merged steps (nudges) now ends here.
      const top = book.undoStack.at(-1)
      if (top) top.step = step
    }
    book.redoStack = []
    book.lastHistoryMergeKey = mergeKey ?? null
    book.lastHistoryMergeAt = now
  }

  private restoreHistory(state: DrawingHistoryState): void {
    this.drawings = state.drawings.map((drawing) => cloneDrawing(drawing))
    this.selectedId = state.selectedId && this.drawings.some((drawing) => drawing.id === state.selectedId)
      ? state.selectedId
      : null
    const restorable = new Set(this.drawings.map((drawing) => drawing.id))
    this.extraSelectedIds = new Set((state.extraSelectedIds ?? []).filter((id) => restorable.has(id) && id !== this.selectedId))
    this.draft = null
    this.draftMoved = false
    this.measure = null
    this.measureMoved = false
    this.draftStage = null
    this.strokeAt = null
    this.drag = null
    this.modPress = null
    this.dragHistory = null
    this.book.lastHistoryMergeKey = null
    this.book.lastHistoryMergeAt = 0
    this.persist()
    this.notifySelection()
    this.repaint?.()
  }

  private persist(): void {
    try {
      workspaceStorage.setItem(this.storageKey, JSON.stringify(this.drawings))
    } catch {
      // Storage full or blocked: the drawing stays usable in this session, and
      // the host is told the change isn't kept (onStorageFailure).
    }
    this.onDrawingsChange(this.drawings.length)
    for (const layer of this.book.layers) if (layer !== this) layer.syncWithBook()
  }

  /**
   * Another tab saved this instrument's drawings: take its copy in place, so
   * this tab's selection, open settings window and view stay (the
   * whole chart was rebuilt, closing them). The undo history goes, as its
   * steps would put this tab's older copy back over the other tab's change.
   * False when storage holds what this tab has already.
   */
  reloadFromStorage(): boolean {
    const stored = this.load()
    if (JSON.stringify(stored) === JSON.stringify(this.drawings)) return false
    this.book.drawings = stored
    this.book.undoStack = []
    this.book.redoStack = []
    this.book.lastHistoryMergeKey = null
    this.book.lastHistoryMergeAt = 0
    for (const layer of this.book.layers) layer.syncWithBook()
    return true
  }

  /** Another window on this instrument just changed the shared book: drop any
   *  selection or drag that points at a drawing that's gone, then repaint. */
  private syncWithBook(): void {
    const live = new Set(this.drawings.map((drawing) => drawing.id))
    if (this.selectedId !== null && !live.has(this.selectedId)) this.selectedId = null
    this.extraSelectedIds = new Set([...this.extraSelectedIds].filter((id) => live.has(id)))
    if (this.drag && !live.has(this.drag.drawingId)) {
      this.drag = null
      this.dragHistory = null
    }
    this.notifySelection()
    this.onDrawingsChange(this.drawings.length)
    this.repaint?.()
  }

  /** Joins the book every live layer on this.storageKey shares, loading it
   *  from storage only when no other layer has it open — a new window starts
   *  from the same drawings and history as its siblings. A layer without a
   *  storage scope keeps a private book. */
  private openBook(allowLegacyMigration: boolean): DrawingBook {
    const shared = this.storageKey !== LEGACY_STORAGE_KEY
    let book = shared ? openBooks.get(this.storageKey) : undefined
    if (!book) {
      book = createBook(this.load(allowLegacyMigration))
      if (shared) openBooks.set(this.storageKey, book)
    }
    book.layers.add(this)
    return book
  }

  private closeBook(): void {
    this.book.layers.delete(this)
    if (this.book.layers.size === 0 && openBooks.get(this.storageKey) === this.book) openBooks.delete(this.storageKey)
  }

  private load(allowLegacyMigration = false): Drawing[] {
    try {
      let serialized = workspaceStorage.getItem(this.storageKey)
      if (serialized === null && allowLegacyMigration && this.storageKey !== LEGACY_STORAGE_KEY) {
        serialized = workspaceStorage.getItem(LEGACY_STORAGE_KEY)
      }
      const value: unknown = JSON.parse(serialized ?? '[]')
      if (!Array.isArray(value)) return []
      const drawings = value.filter(isPersistedDrawing).map((drawing) => normalizeDrawing(cloneDrawing(drawing)))
      // Drawings made before names were numbered get theirs once, in the order they were made.
      const numbered = numberDrawings(drawings)
      if (serialized !== null && (numbered || workspaceStorage.getItem(this.storageKey) === null)) {
        workspaceStorage.setItem(this.storageKey, JSON.stringify(drawings))
      }
      return drawings
    } catch {
      return []
    }
  }
}

/** Reads an instrument's saved drawings without a live layer — layout
 *  templates stage drawings in storage before the panes that show them exist. */
export function loadScopedDrawings(scope: string): Drawing[] {
  try {
    const value: unknown = JSON.parse(workspaceStorage.getItem(scopedStorageKey(scope)) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter(isPersistedDrawing).map((drawing) => normalizeDrawing(cloneDrawing(drawing)))
  } catch {
    return []
  }
}

export function saveScopedDrawings(scope: string, drawings: readonly Drawing[]): boolean {
  try {
    workspaceStorage.setItem(scopedStorageKey(scope), JSON.stringify(drawings))
    return true
  } catch {
    return false
  }
}

/** Removes the drawings on indicator pane `uid` from every instrument's set in
 *  this store: the indicator was removed, and its pane went with it. */
/** A drawing and its place in its instrument's list. */
export interface PlacedDrawing {
  index: number
  drawing: Drawing
}

/** Drawings taken off an indicator's pane, by the storage key they came from. */
export type TakenPaneDrawings = Array<{ key: string; placed: PlacedDrawing[] }>

/** `drawings` with `placed` back at their places (one already there by id stays as it is). */
function putBack(drawings: readonly Drawing[], placed: readonly PlacedDrawing[]): Drawing[] {
  const next = [...drawings]
  const present = new Set(next.map((drawing) => drawing.id))
  for (const { index, drawing } of [...placed].sort((a, b) => a.index - b.index)) {
    if (present.has(drawing.id)) continue
    next.splice(Math.min(index, next.length), 0, cloneDrawing(drawing))
    present.add(drawing.id)
  }
  return next
}

/** Removes the drawings on indicator pane `uid`, over every instrument in this store. */
export function removePaneDrawings(uid: string): void {
  takePaneDrawings(uid)
}

/** Removes the drawings on indicator pane `uid`, over every instrument in this
 *  store, and returns them so restorePaneDrawings can put them back. */
export function takePaneDrawings(uid: string): TakenPaneDrawings {
  const prefix = `${STORAGE_PREFIX}:`
  const taken: TakenPaneDrawings = []
  for (const [key, book] of openBooks) {
    if (!key.startsWith(prefix)) continue
    const [layer] = book.layers
    const placed = layer?.takeDrawingsOnPane(uid) ?? []
    if (placed.length > 0) taken.push({ key, placed })
  }
  for (const key of workspaceStorage.keys()) {
    if (!key.startsWith(prefix) || openBooks.has(key)) continue
    try {
      const value: unknown = JSON.parse(workspaceStorage.getItem(key) ?? '[]')
      if (!Array.isArray(value)) continue
      const placed: PlacedDrawing[] = []
      value.forEach((drawing, index) => {
        if (drawing && typeof drawing === 'object' && (drawing as { pane?: unknown }).pane === uid) placed.push({ index, drawing: drawing as Drawing })
      })
      if (placed.length === 0) continue
      workspaceStorage.setItem(key, JSON.stringify(value.filter((_, index) => !placed.some((entry) => entry.index === index))))
      taken.push({ key, placed })
    } catch {
      // A set that can't be read or written stays as it was.
    }
  }
  return taken
}

/** Puts back drawings taken with takePaneDrawings (undoing an indicator's removal). */
export function restorePaneDrawings(taken: TakenPaneDrawings): void {
  for (const { key, placed } of taken) {
    const layer = openBooks.get(key)?.layers.values().next().value
    if (layer) {
      layer.putBackDrawings(placed)
      continue
    }
    try {
      const value: unknown = JSON.parse(workspaceStorage.getItem(key) ?? '[]')
      const drawings = Array.isArray(value) ? value as Drawing[] : []
      workspaceStorage.setItem(key, JSON.stringify(putBack(drawings, placed)))
    } catch {
      // Storage unavailable: those drawings stay gone.
    }
  }
}

/** Ends every instrument's run of merged steps (nudges): a step made elsewhere comes between. */
export function breakHistoryMerges(): void {
  for (const book of openBooks.values()) book.lastHistoryMergeKey = null
}

/** One market's drawings in this store, and the (lower-cased) scope they're kept under. */
export interface MarketDrawings {
  scope: string
  drawings: Drawing[]
}

/**
 * Every market that has drawings in this store (Manage layout drawings,
 *), the one with the most first. A market open in a chart is read from
 * the chart's own copy, the rest from storage.
 */
export function listWorkspaceDrawings(): MarketDrawings[] {
  const prefix = `${STORAGE_PREFIX}:`
  const found = new Map<string, Drawing[]>()
  for (const [key, book] of openBooks) {
    if (key.startsWith(prefix)) found.set(key, book.drawings)
  }
  for (const key of workspaceStorage.keys()) {
    if (!key.startsWith(prefix) || found.has(key)) continue
    try {
      const value: unknown = JSON.parse(workspaceStorage.getItem(key) ?? '[]')
      if (Array.isArray(value)) found.set(key, value.filter(isPersistedDrawing).map((drawing) => normalizeDrawing(cloneDrawing(drawing))))
    } catch {
      // A set that can't be read isn't listed.
    }
  }
  const markets: MarketDrawings[] = []
  for (const [key, drawings] of found) {
    const scope = scopeOfStorageKey(key)
    if (scope !== null && drawings.length > 0) markets.push({ scope, drawings: [...drawings] })
  }
  return markets.sort((a, b) => b.drawings.length - a.drawings.length || a.scope.localeCompare(b.scope))
}

/** Removes every drawing of the market kept under `scope` (a chart showing it takes them off, as one undo step there). */
export function removeScopeDrawings(scope: string): void {
  const key = scopedStorageKey(scope)
  const layer = openBooks.get(key)?.layers.values().next().value
  if (layer) {
    layer.removeDrawings(layer.listDrawings().map((drawing) => drawing.id))
    return
  }
  try {
    workspaceStorage.setItem(key, '[]')
  } catch {
    // Storage unavailable: they stay.
  }
}

/** How many drawings sit on indicator pane `uid`, over every instrument in
 *  this store: what removing that indicator would take with it. */
export function countPaneDrawings(uid: string): number {
  const prefix = `${STORAGE_PREFIX}:`
  let count = 0
  for (const [key, book] of openBooks) {
    if (!key.startsWith(prefix)) continue
    const [layer] = book.layers
    count += layer ? layer.exportDrawings().filter((drawing) => drawing.pane === uid).length : 0
  }
  for (const key of workspaceStorage.keys()) {
    if (!key.startsWith(prefix) || openBooks.has(key)) continue
    try {
      const value: unknown = JSON.parse(workspaceStorage.getItem(key) ?? '[]')
      if (!Array.isArray(value)) continue
      count += value.filter((drawing) => drawing && typeof drawing === 'object' && (drawing as { pane?: unknown }).pane === uid).length
    } catch {
      // A set that can't be read counts for nothing.
    }
  }
  return count
}

export function createDrawingId(): string {
  return createId()
}

/** Copied drawings, shared by every tab of this browser (drawing-layer paste). */
const CLIPBOARD_KEY = 'candl.drawing-clipboard.v1'

/**
 * Pasted drawings that would land out of sight (copied on another market, at
 * its prices, or from a time scrolled away) move into the middle of the view
 * together, as one: price scaled by one ratio, so a box 0.5% tall on BTC is
 * 0.5% tall on ETH. Drawings on an indicator's pane keep their place.
 */
function bringIntoView(copies: Drawing[], frame: SurfaceFrame): void {
  const lead = copies.find((copy) => copy.pane === undefined && isPoint((copy as { a?: unknown }).a)) as (Drawing & { a: { time: number; price: number } }) | undefined
  if (!lead) return
  const x = frame.timeToX(lead.a.time)
  const y = frame.priceToY(lead.a.price)
  const inView = x >= 0 && x <= frame.plotWidth && y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight
  if (inView || !(lead.a.price > 0)) return
  const time = frame.xToTime(frame.plotWidth * 0.4)
  const price = frame.yToPrice(frame.plotTop + frame.plotHeight / 2)
  if (!Number.isFinite(time) || !(price > 0)) return
  const byRatio = { priceScale: { log: true } } as unknown as SurfaceFrame
  for (const copy of copies) {
    if (copy.pane !== undefined) continue
    moveDrawing(copy, cloneDrawing(copy), time - lead.a.time, price - lead.a.price, byRatio, lead.a.price)
  }
}

function isPoint(value: unknown): value is { time: number; price: number } {
  return isObject(value) && typeof value.time === 'number' && typeof value.price === 'number'
}

/**
 * Moves `drawing` from `original` as its tool moves it: `deltaTime`, and
 * `deltaPrice` from `fromPrice` (where the pointer started). On a log scale an
 * equal price difference is a different distance on screen at each price, so
 * there every price the move shifts goes as far on screen as the pointer did
 * (one ratio for all), the channels' offsets with them: the drawing moves
 * whole instead of stretching.
 */
function moveDrawing(drawing: Drawing, original: Drawing, deltaTime: number, deltaPrice: number, frame?: SurfaceFrame | null, fromPrice?: number): void {
  if (drawing.kind !== original.kind) return
  const tool = toolForDrawing(drawing)
  tool.move(drawing, original, deltaTime, deltaPrice)
  if (!frame?.priceScale?.log || fromPrice === undefined || !(fromPrice > 0)) return
  const ratio = (fromPrice + deltaPrice) / fromPrice
  if (!(ratio > 0) || !Number.isFinite(ratio) || ratio === 1) return
  // The prices a move shifts: those a move of one price unit shifts by one.
  const probe = cloneDrawing(original)
  tool.move(probe, original, 0, 1)
  scaleShiftedPrices(drawing, original, probe, ratio)
  const offset = (original as { offsetPrice?: unknown }).offsetPrice
  if (typeof offset === 'number') (drawing as { offsetPrice?: number }).offsetPrice = offset * ratio
}

/** Sets each number of `target` that `moved` has one above `original` to `original` × `ratio`. */
function scaleShiftedPrices(target: unknown, original: unknown, moved: unknown, ratio: number): void {
  if (!isObject(target) || !isObject(original) || !isObject(moved)) return
  for (const key of Object.keys(original)) {
    const from = original[key]
    const shifted = moved[key]
    if (typeof from === 'number' && typeof shifted === 'number') {
      if (Math.abs(shifted - from - 1) < 1e-9) target[key] = from * ratio
    } else scaleShiftedPrices(target[key], from, shifted, ratio)
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object'
}

function drawCirclePlus(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2)
  ctx.moveTo(cx - 2.75, cy)
  ctx.lineTo(cx + 2.75, cy)
  ctx.moveTo(cx, cy - 2.75)
  ctx.lineTo(cx, cy + 2.75)
  ctx.stroke()
  ctx.restore()
}

function createId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `drawing-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export function cloneDrawing<T extends Drawing>(drawing: T): T {
  return JSON.parse(JSON.stringify(drawing)) as T
}

/** Backfills defaults on drawings persisted before some of their fields existed
 *  (Elliott waves: degree and interval visibility). */
export function normalizeDrawing(drawing: Drawing): Drawing {
  const tool = toolForStoredKind(drawing.kind)
  return tool?.normalize ? tool.normalize(drawing) : drawing
}

function cloneHistoryState(state: DrawingHistoryState): DrawingHistoryState {
  return {
    drawings: state.drawings.map((drawing) => cloneDrawing(drawing)),
    selectedId: state.selectedId,
    extraSelectedIds: state.extraSelectedIds ? [...state.extraSelectedIds] : undefined,
    ...(state.step === undefined ? {} : { step: state.step }),
  }
}

function isBase(value: Record<string, unknown>): boolean {
  return typeof value.id === 'string'
    && (value.name === undefined || typeof value.name === 'string')
    && isColor(value.lineColor)
    && typeof value.lineOpacity === 'number'
    && typeof value.lineWidth === 'number'
    && (value.lineStyle === 'solid' || value.lineStyle === 'dashed' || value.lineStyle === 'dotted')
    && typeof value.locked === 'boolean'
    && (value.hidden === undefined || typeof value.hidden === 'boolean')
    && (value.pane === undefined || (typeof value.pane === 'string' && value.pane !== ''))
    && (value.group === undefined || isGroupRef(value.group))
    && (value.intervalVisibility === undefined || isIntervalVisibility(value.intervalVisibility))
    && (value.createdIntervalMs === undefined || (typeof value.createdIntervalMs === 'number' && Number.isFinite(value.createdIntervalMs)))
    && (value.resolutionVisibility === undefined || isResolutionVisibility(value.resolutionVisibility))
}

/** Whether canvas row `y` is on the price chart (not an indicator pane). */
function inMain(frame: SurfaceFrame, y: number): boolean {
  return frame.plotHeight >= 1 && y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight
}

/** Whether `drawing` shows on a chart at `intervalMs` under its own interval rules. */
export function isDrawingOnInterval(drawing: Drawing, intervalMs: number): boolean {
  if (drawing.resolutionVisibility) return isResolutionVisible(drawing.resolutionVisibility, intervalMs)
  return isIntervalVisible(drawing.intervalVisibility, drawing.createdIntervalMs, intervalMs)
}

function isGroupRef(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const group = value as Record<string, unknown>
  return typeof group.id === 'string' && group.id !== '' && typeof group.name === 'string'
}

export function isPersistedDrawing(value: unknown): value is Drawing {
  if (!value || typeof value !== 'object') return false
  const drawing = value as Record<string, unknown>
  if (!isBase(drawing)) return false
  return toolForStoredKind(drawing.kind)?.isPersisted(drawing) ?? false
}
