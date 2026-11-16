// Saved drawings: the page-wide books every layer on one storage key shares,
// reading and writing them, and the store-wide helpers that work without a layer.
import type { Drawing } from '../types'
import { numberDrawings } from '../drawing-names'
import { workspaceStorage } from '../../core/storage'
import { scopeOfStorageKey, scopedStorageKey } from '../storage-key'
import type { DrawingLayer } from './index'
import { forgetFrames } from '../tools/annotation-shared'
import { LEGACY_STORAGE_KEY, STORAGE_PREFIX, SAVE_DELAY_MS, MAX_DRAWINGS_JSON, type DrawingBook } from './model'
import { createId, cloneDrawing } from './drawing-utils'
import { parseDrawings, readDrawings, warnOnce } from './sanitize'

/** Books by storage key, kept only while some layer has them open. */
export const openBooks = new Map<string, DrawingBook>()

export function createBook(drawings: Drawing[]): DrawingBook {
  return { drawings, version: 0, snapshotCache: new Map(), saveTimer: null, undoStack: [], redoStack: [], lastHistoryMergeKey: null, lastHistoryMergeAt: 0, layers: new Set() }
}

// ----- writing ---------------------------------------------------------------
//
// A change is written a moment after it's made, so a run of them (a held
// slider, an arrow key) is one write of the whole set, not one each. What's
// waiting is written at once when its last chart closes, when the page is
// hidden or left, and before anything reads that set from the store.

interface PendingSave {
  key: string
  fail: (error: unknown) => void
}

const pendingSaves = new Map<DrawingBook, PendingSave>()
let listeningForHide = false

function onPageHide(): void {
  flushDrawingWrites()
}

function listenForHide(on: boolean): void {
  if (on === listeningForHide || typeof globalThis.addEventListener !== 'function') return
  listeningForHide = on
  if (on) globalThis.addEventListener('pagehide', onPageHide)
  else globalThis.removeEventListener('pagehide', onPageHide)
}

function writeBook(book: DrawingBook): void {
  const save = pendingSaves.get(book)
  if (!save) return
  dropPendingSave(book)
  try {
    workspaceStorage.setItem(save.key, JSON.stringify(book.drawings))
  } catch (error) {
    // Storage full or blocked: the drawings stay usable in this session, and
    // the host is told the change isn't kept.
    warnOnce(`save:${save.key}`, 'Drawings could not be saved: storage is full or unavailable.')
    save.fail(error)
  }
}

function dropPendingSave(book: DrawingBook): void {
  if (book.saveTimer !== null) clearTimeout(book.saveTimer)
  book.saveTimer = null
  pendingSaves.delete(book)
  if (pendingSaves.size === 0) listenForHide(false)
}

function scheduleSave(layer: DrawingLayer): void {
  const book = layer.book
  pendingSaves.set(book, {
    key: layer.storageKey,
    fail: (error) => {
      const layers = book.layers.size > 0 ? [...book.layers] : [layer]
      for (const each of layers) each.onStorageFailure(error)
    },
  })
  if (book.saveTimer === null) book.saveTimer = setTimeout(() => writeBook(book), SAVE_DELAY_MS)
  listenForHide(true)
}

/** Writes every change still waiting to be saved now (`key`: that set's only). */
export function flushDrawingWrites(key?: string): void {
  for (const [book, save] of [...pendingSaves]) {
    if (key === undefined || save.key === key) writeBook(book)
  }
}

/** Reads an instrument's saved drawings without a live layer — layout
 *  templates stage drawings in storage before the panes that show them exist. */
export function loadScopedDrawings(scope: string): Drawing[] {
  try {
    const key = scopedStorageKey(scope)
    flushDrawingWrites(key)
    return parseDrawings(workspaceStorage.getItem(key))
  } catch {
    return []
  }
}

export function saveScopedDrawings(scope: string, drawings: readonly Drawing[]): boolean {
  try {
    const key = scopedStorageKey(scope)
    // An older change still waiting must not land on top of this.
    flushDrawingWrites(key)
    workspaceStorage.setItem(key, JSON.stringify(drawings))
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
export function putBack(drawings: readonly Drawing[], placed: readonly PlacedDrawing[]): Drawing[] {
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
 * Every market that has drawings in this store, the one with the most
 * first. A market open in a chart is read from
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
      if (Array.isArray(value)) found.set(key, readDrawings(value))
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
    layer.removeDrawings(layer.drawingIds())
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
    count += layer ? layer.drawings.filter((drawing) => drawing.pane === uid).length : 0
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

/** Removes every drawing on indicator pane `uid` here (the indicator went),
 *  with no undo step of its own. Returns whether any went. */
/** Takes the drawings on indicator pane `uid` off the chart, returning them and where they were. */
export function takeDrawingsOnPane(layer: DrawingLayer, uid: string): PlacedDrawing[] {
  const taken: PlacedDrawing[] = []
  layer.drawings.forEach((drawing, index) => {
    if (drawing.pane === uid) taken.push({ index, drawing: cloneDrawing(drawing) })
  })
  if (taken.length === 0) return taken
  layer.drawings = layer.drawings.filter((drawing) => drawing.pane !== uid)
  layer.dropStaleSelection()
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
  return taken
}

/** Puts drawings taken with takeDrawingsOnPane back where they were (any already here stay as they are). */
export function putBackDrawings(layer: DrawingLayer, placed: readonly PlacedDrawing[]): void {
  const next = putBack(layer.drawings, placed)
  if (next.length === layer.drawings.length) return
  layer.drawings = next
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function setStorageScope(layer: DrawingLayer, scope: string): void {
  const nextKey = scopedStorageKey(scope)
  if (nextKey === layer.storageKey) return
  layer.draft = null
  layer.draftMoved = false
  layer.draftStage = null
  layer.strokeAt = null
  layer.measure = null
  layer.measureMoved = false
  layer.drag = null
  layer.dragHistory = null
  layer.selectedId = null
  layer.extraSelectedIds.clear()
  layer.marquee = null
  layer.modPress = null
  layer.closeBook()
  layer.storageKey = nextKey
  layer.book = layer.openBook(false)
  layer.hoveredId = null
  layer.notifySelection()
  layer.onDrawingsChange(layer.drawings.length)
  layer.emitChange()
  layer.repaint?.()
}

export function destroy(layer: DrawingLayer): void {
  // Hand the shared book back to the windows still showing this instrument.
  layer.closeBook()
  layer.book = createBook([])
  layer.selectedId = null
  layer.hoverPos = null
  layer.draft = null
  layer.measure = null
  layer.measureMoved = false
  layer.draftStage = null
  layer.strokeAt = null
  layer.drag = null
  layer.dragHistory = null
  layer.frame = null
  layer.baseFrame = null
  layer.hoveredId = null
  layer.changeListeners.clear()
  layer.selectionListeners.clear()
  layer.repaint = null
  layer.textEditListener = null
  // What was painted for picking goes with the chart.
  layer.picks?.clear()
  layer.paneLists.clear()
}

/** The drawings changed: every window showing them hears of it now, and the
 *  store gets them a moment later (see scheduleSave). */
export function persist(self: DrawingLayer): void {
  self.touch()
  scheduleSave(self)
  self.onDrawingsChange(self.drawings.length)
  self.emitChange()
  for (const layer of self.book.layers) if (layer !== self) layer.syncWithBook()
}

/**
 * Another tab saved this instrument's drawings: take its copy in place, so
 * this tab's selection, open settings window and view stay (the
 * whole chart was rebuilt, closing them). The undo history goes, as its
 * steps would put this tab's older copy back over the other tab's change.
 * False when storage holds what this tab has already.
 */
export function reloadFromStorage(self: DrawingLayer): boolean {
  // The store's copy is the newer one: a change of this tab's still waiting to be written gives way to it.
  dropPendingSave(self.book)
  const stored = self.load()
  if (JSON.stringify(stored) === JSON.stringify(self.drawings)) return false
  self.book.drawings = stored
  self.book.version += 1
  self.book.snapshotCache.clear()
  self.book.undoStack = []
  self.book.redoStack = []
  self.book.lastHistoryMergeKey = null
  self.book.lastHistoryMergeAt = 0
  for (const layer of self.book.layers) layer.syncWithBook()
  return true
}

/** Another window on this instrument just changed the shared book: drop any
 *  selection or drag that points at a drawing that's gone, then repaint. */
export function syncWithBook(layer: DrawingLayer): void {
  const live = new Set(layer.drawings.map((drawing) => drawing.id))
  if (layer.selectedId !== null && !live.has(layer.selectedId)) layer.selectedId = null
  layer.extraSelectedIds = new Set([...layer.extraSelectedIds].filter((id) => live.has(id)))
  if (layer.drag && !live.has(layer.drag.drawingId)) {
    layer.drag = null
    layer.dragHistory = null
  }
  layer.notifySelection()
  layer.onDrawingsChange(layer.drawings.length)
  layer.emitChange()
  layer.repaint?.()
}

/** Joins the book every live layer on this.storageKey shares, loading it
 *  from storage only when no other layer has it open — a new window starts
 *  from the same drawings and history as its siblings. A layer without a
 *  storage scope keeps a private book. */
export function openBook(layer: DrawingLayer, allowLegacyMigration: boolean): DrawingBook {
  const shared = layer.storageKey !== LEGACY_STORAGE_KEY
  let book = shared ? openBooks.get(layer.storageKey) : undefined
  if (!book) {
    book = createBook(layer.load(allowLegacyMigration))
    if (shared) openBooks.set(layer.storageKey, book)
  }
  book.layers.add(layer)
  return book
}

export function closeBook(layer: DrawingLayer): void {
  const book = layer.book
  book.layers.delete(layer)
  if (book.layers.size > 0) return
  // The last chart on it: what's waiting is written, and nothing of it is kept.
  writeBook(book)
  forgetFrames(book.drawings.map((drawing) => drawing.id))
  if (openBooks.get(layer.storageKey) === book) openBooks.delete(layer.storageKey)
}

export function load(layer: DrawingLayer, allowLegacyMigration = false): Drawing[] {
  let serialized: string | null
  let migrated = false
  try {
    serialized = workspaceStorage.getItem(layer.storageKey)
    if (serialized === null && allowLegacyMigration && layer.storageKey !== LEGACY_STORAGE_KEY) {
      serialized = workspaceStorage.getItem(LEGACY_STORAGE_KEY)
      migrated = serialized !== null
    }
  } catch {
    return []
  }
  if (serialized === null || serialized.length > MAX_DRAWINGS_JSON) return parseDrawings(serialized)
  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const drawings = readDrawings(value)
  // Drawings made before names were numbered get theirs once, in the order they were made.
  numberDrawings(drawings)
  try {
    // The store keeps what was read: nothing that isn't a drawing stays in it.
    const clean = JSON.stringify(drawings)
    if (migrated || clean !== serialized) workspaceStorage.setItem(layer.storageKey, clean)
  } catch {
    // Storage full or blocked: they're still shown.
  }
  return drawings
}
