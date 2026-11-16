// Undo and redo, and the hold a settings dialog keeps on the history.
import { rememberToolStyle, styleOf } from '../tool-defaults'
import { movedStep, newStep, stillRedoable } from '../../core/history-order'
import type { DrawingLayer } from './index'
import { HISTORY_LIMIT, type DrawingHistoryState, type SettingsSession } from './model'
import type { Drawing } from '../types'
import { cloneDrawing } from './drawing-utils'

/** How long (ms) after an edit another with the same merge key still joins its undo step. */
const MERGE_WINDOW_MS = 750

export function undo(layer: DrawingLayer): boolean {
  const previous = layer.book.undoStack.pop()
  if (!previous) return false
  layer.book.redoStack.push({ ...layer.historySnapshot(), step: movedStep() })
  if (layer.book.redoStack.length > HISTORY_LIMIT) layer.book.redoStack.shift()
  layer.restoreHistory(previous)
  return true
}

export function redo(layer: DrawingLayer): boolean {
  if (layer.redoStep() === null) return false
  const next = layer.book.redoStack.pop()
  if (!next) return false
  layer.book.undoStack.push({ ...layer.historySnapshot(), step: movedStep() })
  if (layer.book.undoStack.length > HISTORY_LIMIT) layer.book.undoStack.shift()
  layer.restoreHistory(next)
  return true
}

/** The place of the step undo would take back (null: none), to weigh against other histories'. */
export function undoStep(layer: DrawingLayer): number | null {
  const top = layer.book.undoStack.at(-1)
  return top ? top.step ?? 0 : null
}

/** The place of the step redo would put back (null: none, or a step made since rules it out). */
export function redoStep(layer: DrawingLayer): number | null {
  const top = layer.book.redoStack.at(-1)
  if (!top) return null
  return top.step === undefined || stillRedoable(top.step) ? top.step ?? 0 : null
}

/**
 * For a dialog that edits the picked drawing live without a settings session
 * (the Fibonacci and Elliott ones): its edits aren't the tool's style until
 * `release(true)` (Done) keeps what they did; `release(false)` (Cancel puts the
 * drawing back) leaves the tool's style as it was. Null when nothing is picked.
 */
export function holdStyle(layer: DrawingLayer): ((keep: boolean) => void) | null {
  const drawing = layer.getSelected()
  if (!drawing) return null
  const { id } = drawing
  const start = styleOf(drawing)
  layer.settingsOpen.add(id)
  return (keep) => {
    layer.settingsOpen.delete(id)
    const now = layer.drawings.find((entry) => entry.id === id)
    if (keep && now && styleOf(now) !== start) rememberToolStyle(now)
  }
}

/**
 * Opens a settings session on the selected drawing (a settings dialog).
 * Edits made meanwhile apply live and record history as usual; ending the
 * session folds them: commit leaves one undo step (none if nothing changed),
 * cancel puts the drawing back as it was and leaves none.
 */
export function beginSettingsSession(layer: DrawingLayer): SettingsSession | null {
  const drawing = layer.getSelected()
  if (!drawing) return null
  layer.settingsOpen.add(drawing.id)
  return {
    drawingId: drawing.id,
    before: layer.historySnapshot(),
    undoTop: layer.book.undoStack.at(-1) ?? null,
    // Snapshots are never changed once taken, so the steps themselves are shared.
    redo: layer.book.redoStack.map((entry) => ({ ...entry })),
  }
}

/** Ends a session keeping its edits, as one undo step. */
export function commitSettingsSession(layer: DrawingLayer, session: SettingsSession): void {
  layer.settingsOpen.delete(session.drawingId)
  // Gone (deleted, another instrument's book): its steps aren't ours to fold.
  if (!layer.drawings.some((drawing) => drawing.id === session.drawingId)) return
  layer.dropSessionHistory(session)
  const now = layer.drawings.find((drawing) => drawing.id === session.drawingId)
  const then = session.before.drawings.find((drawing) => drawing.id === session.drawingId)
  // What Ok keeps is the tool's style from now on (what Cancel puts back is not).
  if (now && then && styleOf(now) !== styleOf(then)) rememberToolStyle(now)
  if (now && then && JSON.stringify(now) !== JSON.stringify(then)) {
    layer.book.undoStack.push({ ...session.before, step: newStep() })
    if (layer.book.undoStack.length > HISTORY_LIMIT) layer.book.undoStack.shift()
    layer.book.redoStack = []
  } else {
    layer.restoreSessionRedo(session)
  }
}

/** Ends a session undoing its edits, leaving no undo step. */
export function cancelSettingsSession(layer: DrawingLayer, session: SettingsSession): void {
  layer.settingsOpen.delete(session.drawingId)
  if (!layer.drawings.some((drawing) => drawing.id === session.drawingId)) return
  layer.dropSessionHistory(session)
  layer.restoreSessionRedo(session)
  const then = session.before.drawings.find((drawing) => drawing.id === session.drawingId)
  const index = layer.drawings.findIndex((drawing) => drawing.id === session.drawingId)
  if (!then || index < 0 || JSON.stringify(layer.drawings[index]) === JSON.stringify(then)) return
  layer.drawings[index] = cloneDrawing(then)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** The redo steps from before `session`, back: its own steps came to nothing, so they can still be redone (renumbered after them). */
export function restoreSessionRedo(layer: DrawingLayer, session: SettingsSession): void {
  layer.book.redoStack = session.redo.map((entry) => ({ ...entry, step: movedStep() }))
}

/** Drops the undo steps recorded since `session` began. */
export function dropSessionHistory(layer: DrawingLayer, session: SettingsSession): void {
  const stack = layer.book.undoStack
  const keep = session.undoTop === null ? 0 : stack.indexOf(session.undoTop) + 1
  stack.length = Math.max(0, Math.min(stack.length, keep))
  layer.book.lastHistoryMergeKey = null
  layer.book.lastHistoryMergeAt = 0
}

/**
 * Everything as it is now, for an undo step to put back. A snapshot's
 * drawings are copies nothing may change afterwards: one that is the same as
 * in the snapshot before is that snapshot's own copy again, so a hundred
 * steps of a thousand drawings hold each drawing once per change to it, not a
 * hundred times.
 */
export function historySnapshot(layer: DrawingLayer): DrawingHistoryState {
  const known = layer.book.snapshotCache
  const next = new Map<string, { json: string; copy: Drawing }>()
  const drawings = layer.drawings.map((drawing) => {
    const json = JSON.stringify(drawing)
    const last = known.get(drawing.id)
    const entry = last && last.json === json ? last : { json, copy: JSON.parse(json) as Drawing }
    next.set(drawing.id, entry)
    return entry.copy
  })
  layer.book.snapshotCache = next
  return {
    drawings,
    selectedId: layer.selectedId,
    extraSelectedIds: [...layer.extraSelectedIds],
  }
}

/** Whether an edit with `mergeKey` made now joins the undo step before it (a held slider, an arrow key held down). */
export function mergesWithLast(layer: DrawingLayer, mergeKey: string | undefined): boolean {
  const book = layer.book
  return mergeKey !== undefined
    && mergeKey === book.lastHistoryMergeKey
    && book.undoStack.length > 0
    && Date.now() - book.lastHistoryMergeAt < MERGE_WINDOW_MS
}

/** The snapshot an edit with `mergeKey` records, taken before it: none (null) when it joins the step before. */
export function snapshotForEdit(layer: DrawingLayer, mergeKey?: string): DrawingHistoryState | null {
  return mergesWithLast(layer, mergeKey) ? null : layer.historySnapshot()
}

/**
 * Records an edit: `state` is everything as it was before it (a snapshot the
 * caller no longer uses), or null for an edit that joins the step before it
 * (see snapshotForEdit).
 */
export function recordHistory(layer: DrawingLayer, state: DrawingHistoryState | null, mergeKey?: string): void {
  const book = layer.book
  const merge = state === null || mergesWithLast(layer, mergeKey)
  const step = newStep()
  if (!merge && state) {
    book.undoStack.push({ ...state, step })
    if (book.undoStack.length > HISTORY_LIMIT) book.undoStack.shift()
  } else {
    // The run of merged steps (nudges) now ends here.
    const top = book.undoStack.at(-1)
    if (top) top.step = step
  }
  book.redoStack = []
  book.lastHistoryMergeKey = mergeKey ?? null
  book.lastHistoryMergeAt = Date.now()
}

export function restoreHistory(layer: DrawingLayer, state: DrawingHistoryState): void {
  layer.drawings = state.drawings.map((drawing) => cloneDrawing(drawing))
  layer.selectedId = state.selectedId && layer.drawings.some((drawing) => drawing.id === state.selectedId)
    ? state.selectedId
    : null
  const restorable = new Set(layer.drawings.map((drawing) => drawing.id))
  layer.extraSelectedIds = new Set((state.extraSelectedIds ?? []).filter((id) => restorable.has(id) && id !== layer.selectedId))
  layer.draft = null
  layer.draftMoved = false
  layer.measure = null
  layer.measureMoved = false
  layer.draftStage = null
  layer.strokeAt = null
  layer.drag = null
  layer.modPress = null
  layer.dragHistory = null
  layer.book.lastHistoryMergeKey = null
  layer.book.lastHistoryMergeAt = 0
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}
