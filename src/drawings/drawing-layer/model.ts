// Constants and shapes the drawing layer modules share.
import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { Drawing, DrawingKind, DrawingPoint } from '../types'
import type { HandleRole } from '../tools/types'
import { DRAWINGS_STORAGE_PREFIX } from '../storage-key'
import type { DrawingLayer } from './index'

export const LEGACY_STORAGE_KEY = 'candl-charts-drawings-legacy'

export const STORAGE_PREFIX = DRAWINGS_STORAGE_PREFIX

export const HANDLE_RADIUS = 6

export const HANDLE_HIT_RADIUS = 12

export const TOUCH_HANDLE_HIT_RADIUS = 22

export const HISTORY_LIMIT = 100

/** How long (ms) a change waits before it is written to storage: a held slider or arrow key writes once. */
export const SAVE_DELAY_MS = 250

/** The most drawings one instrument's saved set is read with; the rest are left out. */
export const MAX_DRAWINGS = 5000

/** The longest saved set (characters of JSON) that is read at all. */
export const MAX_DRAWINGS_JSON = 16_000_000

/** Screen travel (px) between the points a 'stroke' placement (the brush) keeps. */
export const STROKE_MIN_STEP = 3

export interface HandleHit {
  drawing: Drawing
  role: HandleRole
}

export interface DragState {
  drawingId: string
  role: HandleRole | 'body'
  start: DrawingPoint
  original: Drawing
  /** Present when a multi-selection is body-dragged: id → pre-drag clone. */
  group?: Map<string, Drawing>
  /** Whether the drag has changed anything yet: a press that never moves is a click. */
  moved?: boolean
  /** A ⌘-drag's copies: the drawings as they were before the copies
   *  were made. Esc puts this back; letting go keeps the copies as one step. */
  clone?: DrawingHistoryState
}

/** A ⌘-press on a drawing that moves further than this is a drag that copies it; less is a click that selects it. */
export const CLONE_DRAG_PX = 4

// Magnet snapping applies only to roles that place an anchor at the pointer.
// Delta-based roles (whole-shape or channel translation/width) must track the
// raw pointer, or a strong magnet pins the delta near zero and the drawing
// springs back on fast drags.
export function dragSnapsToCandles(role: HandleRole | 'body'): boolean {
  return role !== 'body' && role !== 'top-mid' && role !== 'bottom-mid'
}

export interface DrawingHistoryState {
  drawings: Drawing[]
  selectedId: string | null
  extraSelectedIds?: string[]
  /** Its place among all undo steps (core/history-order.ts): when it was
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
export interface DrawingBook {
  drawings: Drawing[]
  /** Counts every change to the drawings: what was painted for an older count is out of date. */
  version: number
  /** The drawings as the last undo snapshot copied them, by id (see historySnapshot). */
  snapshotCache: Map<string, { json: string; copy: Drawing }>
  /** A write to storage waiting to be made (see persist). */
  saveTimer: ReturnType<typeof setTimeout> | null
  undoStack: DrawingHistoryState[]
  redoStack: DrawingHistoryState[]
  lastHistoryMergeKey: string | null
  lastHistoryMergeAt: number
  readonly layers: Set<DrawingLayer>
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
  /** A drawing was placed with a tool (not copied, pasted, imported or brought back by undo). */
  onDrawingPlaced?: (kind: DrawingKind) => void
  onDrawingsChange?: (count: number) => void
  /** The drawings could not be written to storage (full, or blocked): they stay usable in this session only. */
  onStorageFailure?: (error: unknown) => void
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
export const SELECTION_AXIS_TAG = '#2962FF'

export const SELECTION_AXIS_BAND = 'rgba(41, 98, 255, 0.25)'

/** The crosshair's ⊕: an 18px square ending 2px short of the price axis. */
export const ADD_ALERT_SIZE = 18

export const ADD_ALERT_INSET = 20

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
export interface LegendPart {
  key: string
  label: string
  text: string
  color: string
}

export const DAY_MS = 86_400_000

/** "+0.40 (+0.09%)", "−12.50 (−1.20%)". */
export function changeText(change: number, base: number, precision: number): string {
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  const percent = base !== 0 ? Math.abs(change / base) * 100 : 0
  return `${sign}${formatPrice(Math.abs(change), precision)} (${sign}${percent.toFixed(2)}%)`
}
