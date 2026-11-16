// The selection and edits to the drawings it names: show, hide, lock, rename,
// remove, reorder, copy and paste.
import type { Drawing, DrawingGroupRef } from '../types'
import { isElliottWaveDrawing, isFibonacciDrawing } from '../types'
import { copyNamer } from '../drawing-names'
import { sharedStorage } from '../../core/storage'
import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { DrawingLayer } from './index'
import { CLIPBOARD_KEY, bringIntoView, moveDrawing, createId, cloneDrawing } from './drawing-utils'
import { readDrawings } from './sanitize'

/** Whether the currently-selected drawing is visible under its own
 *  intervalVisibility rule at the current interval — a host gates the
 *  floating editor toolbar on this, since that DOM chrome isn't part of
 *  the canvas render this.isVisibleNow already governs. */
export function isSelectedVisibleNow(layer: DrawingLayer): boolean {
  const selected = layer.getSelected()
  // A drawing on a pane that isn't on screen (its indicator hidden, or a pane maximized over it) isn't either.
  return selected === null || (layer.isVisibleNow(selected) && (selected.pane === undefined || layer.regionFrame(selected.pane) !== null))
}

/** How many drawings there are, how many are locked and how many hidden: the toolbar's all-drawing buttons light by these. */
export function drawingStats(layer: DrawingLayer): { total: number; locked: number; hidden: number } {
  let locked = 0
  let hidden = 0
  for (const drawing of layer.drawings) {
    if (drawing.locked) locked += 1
    if (drawing.hidden === true) hidden += 1
  }
  return { total: layer.drawings.length, locked, hidden }
}

/** Selects exactly `ids`; the first becomes the primary. */
export function selectIds(layer: DrawingLayer, ids: readonly string[]): void {
  const live = new Set(layer.drawings.map((drawing) => drawing.id))
  const wanted = [...new Set(ids)].filter((id) => live.has(id))
  const primary = wanted[0] ?? null
  const extras = wanted.slice(1)
  if (primary === layer.selectedId && extras.length === layer.extraSelectedIds.size && extras.every((id) => layer.extraSelectedIds.has(id))) return
  layer.selectedId = primary
  layer.extraSelectedIds = new Set(extras)
  layer.notifySelection()
  layer.repaint?.()
}

/** Shows or hides `ids` on the chart, as one undo step. */
export function setDrawingsHidden(layer: DrawingLayer, ids: readonly string[], hidden: boolean): void {
  layer.patchDrawings(ids, (drawing) => {
    if (hidden) drawing.hidden = true
    else delete drawing.hidden
  })
  if (hidden) {
    layer.dropStaleSelection()
    layer.notifySelection()
  }
}

/** Locks or unlocks `ids`, as one undo step. */
export function setDrawingsLocked(layer: DrawingLayer, ids: readonly string[], locked: boolean): void {
  layer.patchDrawings(ids, (drawing) => {
    drawing.locked = locked
  })
}

/** Which intervals `ids` show on, "current" being the chart's interval now, as one undo step. */
export function setDrawingsIntervalVisibility(layer: DrawingLayer, ids: readonly string[], visibility: IntervalVisibility): void {
  const anchor = layer.currentIntervalMs
  layer.patchDrawings(ids, (drawing) => {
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
export function renameDrawing(layer: DrawingLayer, id: string, name: string): void {
  const trimmed = name.trim()
  layer.patchDrawings([id], (drawing) => {
    if (trimmed === '') delete drawing.name
    else drawing.name = trimmed
  })
}

/** Renames the group with id `groupId` (a blank name is ignored). */
export function renameGroup(layer: DrawingLayer, groupId: string, name: string): void {
  const trimmed = name.trim()
  if (trimmed === '') return
  const ids = layer.drawings.filter((drawing) => drawing.group?.id === groupId).map((drawing) => drawing.id)
  layer.patchDrawings(ids, (drawing) => {
    drawing.group = { id: groupId, name: trimmed }
  })
}

/** Removes `ids` (locked ones too: removing by name is deliberate), as one undo step. */
export function removeDrawings(layer: DrawingLayer, ids: readonly string[]): void {
  const doomed = new Set(ids)
  const next = layer.drawings.filter((drawing) => !doomed.has(drawing.id))
  if (next.length === layer.drawings.length) return
  layer.recordHistory(layer.historySnapshot())
  layer.drawings = next
  layer.dropStaleSelection()
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Copies of `ids`, a few bars to the right and selected, as duplicate does. */
export function cloneDrawings(layer: DrawingLayer, ids: readonly string[]): void {
  layer.selectIds(ids)
  layer.duplicateSelected()
}

/**
 * Puts one pane's drawings in a new order and sets their groups, as one undo
 * step. `entries` must be exactly the drawings on `pane`, back to front; the
 * drawings on other panes keep their places.
 */
export function arrangePane(layer: DrawingLayer, pane: string | undefined, entries: ReadonlyArray<{ id: string; group: DrawingGroupRef | null }>): void {
  const slots: number[] = []
  layer.drawings.forEach((drawing, index) => {
    if (drawing.pane === pane) slots.push(index)
  })
  const byId = new Map(slots.map((index) => [layer.drawings[index].id, layer.drawings[index]]))
  if (entries.length !== slots.length || new Set(entries.map((entry) => entry.id)).size !== entries.length) return
  if (!entries.every((entry) => byId.has(entry.id))) return
  const before = layer.historySnapshot()
  const serializedBefore = JSON.stringify(layer.drawings)
  const next = [...layer.drawings]
  entries.forEach((entry, order) => {
    const drawing = byId.get(entry.id) as Drawing
    if (entry.group) drawing.group = { id: entry.group.id, name: entry.group.name }
    else delete drawing.group
    next[slots[order]] = drawing
  })
  layer.drawings = next
  if (JSON.stringify(layer.drawings) === serializedBefore) return
  layer.recordHistory(before)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Applies `change` to each of `ids` and records it as one undo step, if it changed anything. */
export function patchDrawings(layer: DrawingLayer, ids: readonly string[], change: (drawing: Drawing) => void): void {
  const wanted = new Set(ids)
  const targets = layer.drawings.filter((drawing) => wanted.has(drawing.id))
  if (targets.length === 0) return
  const before = layer.historySnapshot()
  const serializedBefore = JSON.stringify(targets)
  targets.forEach(change)
  if (JSON.stringify(targets) === serializedBefore) return
  layer.recordHistory(before)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function dropStaleSelection(layer: DrawingLayer): void {
  // A drawing that's gone, or hidden (the eye), can't stay selected. One
  // only off this interval stays selected for the way back, and Delete
  // passes it by (deleteSelected), so nothing unseen is removed.
  const live = new Set(layer.drawings.filter((drawing) => drawing.hidden !== true).map((drawing) => drawing.id))
  if (layer.selectedId !== null && !live.has(layer.selectedId)) layer.selectedId = null
  layer.extraSelectedIds = new Set([...layer.extraSelectedIds].filter((id) => live.has(id) && id !== layer.selectedId))
  if (layer.selectedId === null && layer.extraSelectedIds.size > 0) {
    const [first] = layer.extraSelectedIds
    layer.extraSelectedIds.delete(first)
    layer.selectedId = first
  }
}

/** Arrow-key nudge: dxBars in bar widths, dyFraction of the visible price range. */
export function nudgeSelected(layer: DrawingLayer, dxBars: number, dyFraction: number): void {
  const frame = layer.baseFrame
  if (!frame) return
  const targets = layer.selectionDrawings().filter((drawing) => !drawing.locked && !drawing.hidden)
  if (targets.length === 0) return
  const dt = dxBars * frame.ts.intervalMs
  layer.recordHistory(layer.snapshotForEdit('nudge-selection'), 'nudge-selection')
  for (const drawing of targets) {
    // A step is a share of the pane's height, measured from its middle.
    const region = layer.regionFrame(drawing.pane)
    if (!region) continue
    const { frame: paneFrame } = region
    const from = paneFrame.yToPrice(paneFrame.plotHeight / 2)
    const to = paneFrame.yToPrice(paneFrame.plotHeight / 2 - dyFraction * paneFrame.plotHeight)
    moveDrawing(drawing, cloneDrawing(drawing), dt, to - from, paneFrame, from)
  }
  layer.persist()
  layer.repaint?.()
}

export function duplicateSelected(layer: DrawingLayer): void {
  const frame = layer.baseFrame
  const targets = layer.selectionDrawings()
  if (targets.length === 0) return
  const dt = (frame?.ts.intervalMs ?? 0) * 3
  layer.recordHistory(layer.historySnapshot())
  const copies = layer.copiesOf(targets, (copy) => moveDrawing(copy, cloneDrawing(copy), dt, 0))
  layer.drawings.push(...copies)
  layer.selectedId = copies[0].id
  layer.extraSelectedIds = new Set(copies.slice(1).map((copy) => copy.id))
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/**
 * Copies of `drawings` for this chart: new ids, outside any group (a group's
 * members stay together), named for the chart they land on (the next
 * number of their tool, or the name they were given by hand), then `place`d.
 */
export function copiesOf(layer: DrawingLayer, drawings: readonly Drawing[], place?: (copy: Drawing) => void): Drawing[] {
  const copies: Drawing[] = []
  // Each tool's highest number is found once, then counted on from.
  const copyName = copyNamer(layer.drawings)
  for (const drawing of drawings) {
    const copy = cloneDrawing(drawing)
    copy.id = createId()
    delete copy.group
    copy.name = copyName(drawing)
    place?.(copy)
    copies.push(copy)
  }
  return copies
}

export function copySelection(layer: DrawingLayer): boolean {
  const targets = layer.selectionDrawings()
  if (targets.length === 0) return false
  layer.clipboard = targets.map((drawing) => cloneDrawing(drawing))
  // Kept in storage too, so another tab can paste it.
  try {
    sharedStorage.setItem(CLIPBOARD_KEY, JSON.stringify(layer.clipboard))
  } catch { /* storage unavailable: this tab still has it */ }
  return true
}

/** What Paste puts down: the last copy made in any tab, else this tab's. */
export function clipboardDrawings(layer: DrawingLayer): Drawing[] {
  try {
    const stored: unknown = JSON.parse(sharedStorage.getItem(CLIPBOARD_KEY) ?? 'null')
    // A clipboard is another tab's word: each entry is checked like any saved drawing (ids may repeat, a paste renames them).
    const drawings = readDrawings(stored)
    if (drawings.length > 0) return drawings
  } catch { /* unreadable: fall back to this tab's copy */ }
  return layer.clipboard
}

export function pasteClipboard(layer: DrawingLayer): void {
  const clipboard = layer.clipboardDrawings()
  if (clipboard.length === 0) return
  const frame = layer.baseFrame
  const dt = (frame?.ts.intervalMs ?? 0) * 3
  layer.recordHistory(layer.historySnapshot())
  const copies = layer.copiesOf(clipboard, (copy) => moveDrawing(copy, cloneDrawing(copy), dt, 0))
  if (frame) bringIntoView(copies, frame)
  layer.drawings.push(...copies)
  layer.selectedId = copies[0].id
  layer.extraSelectedIds = new Set(copies.slice(1).map((copy) => copy.id))
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function reorderSelection(layer: DrawingLayer, where: 'front' | 'back'): void {
  const ids = new Set(layer.selectionIds())
  if (ids.size === 0) return
  const inSelection = layer.drawings.filter((drawing) => ids.has(drawing.id))
  const rest = layer.drawings.filter((drawing) => !ids.has(drawing.id))
  const next = where === 'front' ? [...rest, ...inSelection] : [...inSelection, ...rest]
  if (next.every((drawing, index) => drawing === layer.drawings[index])) return
  layer.recordHistory(layer.historySnapshot())
  layer.drawings = next
  layer.persist()
  layer.repaint?.()
}

/** Swap the anchor direction of the selected Fibonacci drawing (0% ↔ 100%). */
export function reverseSelectedFibonacci(layer: DrawingLayer): void {
  const drawing = layer.getSelected()
  // Time zones reverse too — swapping a/b projects the sequence backwards.
  if (!drawing || (!isFibonacciDrawing(drawing) && drawing.kind !== 'fibonacci-time-zones')) return
  layer.recordHistory(layer.historySnapshot())
  const a = drawing.a
  drawing.a = drawing.b
  drawing.b = a
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** How many drawings "Clear all" will actually remove — locked drawings
 *  are excluded, matching the delete/nudge actions which already skip
 *  locked drawings rather than silently discarding them. */
export function getClearableDrawingCount(layer: DrawingLayer): number {
  return layer.drawings.filter((drawing) => !drawing.locked).length
}

export function deleteSelected(layer: DrawingLayer): void {
  // Only what's on screen: a selected drawing that went out of sight stays.
  const visible = new Set(layer.drawings.filter((drawing) => layer.isVisibleNow(drawing)).map((drawing) => drawing.id))
  const ids = new Set(layer.selectionIds().filter((id) => visible.has(id)))
  if (ids.size === 0) return
  const next = layer.drawings.filter((drawing) => !ids.has(drawing.id))
  if (next.length === layer.drawings.length) return
  layer.recordHistory(layer.historySnapshot())
  layer.drawings = next
  layer.selectedId = null
  layer.extraSelectedIds.clear()
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Clears every unlocked drawing; locked drawings are left in place, same
 *  as delete and nudge already leave them untouched. */
export function clearAll(layer: DrawingLayer): void {
  const clearable = layer.drawings.some((drawing) => !drawing.locked)
  if (!clearable && !layer.draft && !layer.measure) return
  if (clearable) layer.recordHistory(layer.historySnapshot())
  layer.drawings = layer.drawings.filter((drawing) => drawing.locked)
  layer.draft = null
  layer.draftStage = null
  layer.strokeAt = null
  layer.measure = null
  layer.measureMoved = false
  layer.drag = null
  layer.dragHistory = null
  layer.selectedId = null
  layer.extraSelectedIds.clear()
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function select(layer: DrawingLayer, id: string | null, additive = false): void {
  if (!additive) {
    const extrasChanged = layer.extraSelectedIds.size > 0
    layer.extraSelectedIds.clear()
    if (layer.selectedId === id && !extrasChanged) return
    layer.selectedId = id
    layer.notifySelection()
    layer.repaint?.()
    return
  }
  if (id === null) return
  if (layer.selectedId === id) {
    const [next] = layer.extraSelectedIds
    if (next !== undefined) layer.extraSelectedIds.delete(next)
    layer.selectedId = next ?? null
  } else if (layer.extraSelectedIds.has(id)) {
    layer.extraSelectedIds.delete(id)
  } else if (layer.selectedId === null) {
    layer.selectedId = id
  } else {
    layer.extraSelectedIds.add(id)
  }
  layer.notifySelection()
  layer.repaint?.()
}

/** Which drawings are selected may have changed (or the selected one has): the host's selection hook and the selection listeners hear of it. A change to the drawings themselves is told through persist. */
export function notifySelection(layer: DrawingLayer): void {
  layer.onSelectionChange(layer.getSelected())
  for (const listener of layer.selectionListeners) listener()
}
