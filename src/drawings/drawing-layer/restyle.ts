// Changes to the selected drawings' style, levels, points and templates.
import type { Drawing, DrawingPoint, DrawingStylePatch, FibonacciLevel } from '../types'
import { isElliottWaveDrawing } from '../types'
import { isAutoName, nextDrawingName } from '../drawing-names'
import { rememberToolStyle, styleOf } from '../tool-defaults'
import { applyDrawingTemplate, extractDrawingSettings } from '../../templates/drawing-template'
import type { DrawingTemplatePayload } from '../../templates/schema'
import { cloneFibonacciLevels, normalizeFibonacciLevels } from '../fibonacci'
import { toolForDrawing } from '../tools'
import { restoreElliottSnapshot, type ElliottWaveSnapshot } from '../tools/elliott-shared'
import { defaultLevelsFor, hasFibonacciLevels } from '../tools/fibonacci-shared'
import type { DrawingLayer } from './index'
import { clamp01, cloneDrawing } from './drawing-utils'

/** Restyles every selected drawing (the toolbar changes them all), as
 *  one undo step; a name goes to the primary alone. */
export function updateSelected(layer: DrawingLayer, patch: DrawingStylePatch): void {
  const drawing = layer.getSelected()
  if (!drawing) return
  // A held opacity slider is one undo step: its later edits take no snapshot of their own.
  const mergeKey = patch.lineOpacity !== undefined
    ? `opacity:${drawing.id}:line`
    : patch.fillOpacity !== undefined
      ? `opacity:${drawing.id}:fill`
      : undefined
  const before = layer.snapshotForEdit(mergeKey)
  const targets = layer.selectionDrawings()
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
  layer.rememberRestyled(targets, styles)
  layer.recordHistory(before, mergeKey)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/**
 * Changes every selected drawing through `change` (the toolbar's controls:
 *), as one undo step if it changed anything; `mergeKey` folds rapid
 * edits of one control (a held slider) into one step.
 */
export function updateSelectionWith(layer: DrawingLayer, change: (drawing: Drawing) => void, mergeKey?: string): void {
  const targets = layer.selectionDrawings()
  if (targets.length === 0) return
  const fullKey = mergeKey === undefined ? undefined : `${mergeKey}:${layer.selectedId}`
  const before = layer.snapshotForEdit(fullKey)
  const serializedBefore = JSON.stringify(targets)
  const styles = targets.map(styleOf)
  for (const target of targets) layer.changeKeepingName(target, change)
  if (JSON.stringify(targets) === serializedBefore) return
  layer.rememberRestyled(targets, styles)
  layer.recordHistory(before, fullKey)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/**
 * The drawings an edit restyled (their style values differ from `styles`,
 * from before it) give their tool's style to the drawings made next.
 * A lock, a rename or a move leaves the style as it was, so it's not touched.
 */
export function rememberRestyled(layer: DrawingLayer, drawings: readonly Drawing[], styles: readonly string[]): void {
  drawings.forEach((drawing, index) => {
    if (layer.settingsOpen.has(drawing.id) || styleOf(drawing) === styles[index]) return
    rememberToolStyle(drawing)
  })
}

/**
 * Runs `change` on `drawing`. When it turns the drawing into another kind (a
 * pitchfork's Style), a numbered name goes with the kind: it takes the next
 * number of the new one on this chart (a name given by hand stays).
 */
export function changeKeepingName(layer: DrawingLayer, drawing: Drawing, change: (drawing: Drawing) => void): void {
  const kind = drawing.kind
  const numbered = isAutoName(drawing)
  change(drawing)
  if (drawing.kind !== kind && numbered) drawing.name = nextDrawingName(layer.drawings.filter((entry) => entry !== drawing), drawing.kind)
}

/**
 * Changes the selected drawing through `change` (a settings row's write, a
 * menu item's edit), as one undo step if it changed anything. Unlike
 * updateSelected nothing is clamped here: the caller writes valid values.
 * `mergeKey` folds rapid edits of one control (a held slider) into one step.
 */
export function updateSelectedWith(layer: DrawingLayer, change: (drawing: Drawing) => void, mergeKey?: string): void {
  const drawing = layer.getSelected()
  if (!drawing) return
  const fullKey = mergeKey === undefined ? undefined : `${mergeKey}:${drawing.id}`
  const before = layer.snapshotForEdit(fullKey)
  const serializedBefore = JSON.stringify(drawing)
  const style = styleOf(drawing)
  layer.changeKeepingName(drawing, change)
  if (JSON.stringify(drawing) === serializedBefore) return
  layer.rememberRestyled([drawing], [style])
  layer.recordHistory(before, fullKey)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function previewSelectedFibonacciLevels(layer: DrawingLayer, levels: readonly FibonacciLevel[]): void {
  const drawing = layer.getSelected()
  if (!drawing || !hasFibonacciLevels(drawing)) return
  drawing.levels = normalizeFibonacciLevels(cloneFibonacciLevels(levels), defaultLevelsFor(drawing.kind))
  drawing.multicolor = true
  layer.touch()
  layer.repaint?.()
}

export function updateSelectedFibonacciLevels(layer: DrawingLayer, levels: readonly FibonacciLevel[], previousLevels?: readonly FibonacciLevel[]): void {
  const drawing = layer.getSelected()
  if (!drawing || !hasFibonacciLevels(drawing)) return
  const fallback = defaultLevelsFor(drawing.kind)
  const before = layer.historySnapshot()
  if (previousLevels) {
    // A snapshot's drawings are shared with the snapshots before it: this one gets a copy of its own to change.
    const at = before.drawings.findIndex((candidate) => candidate.id === drawing.id)
    const previousDrawing = at >= 0 ? cloneDrawing(before.drawings[at]) : null
    if (previousDrawing && hasFibonacciLevels(previousDrawing)) {
      previousDrawing.levels = normalizeFibonacciLevels(cloneFibonacciLevels(previousLevels), fallback)
      previousDrawing.multicolor = true
      before.drawings[at] = previousDrawing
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
    layer.touch()
    layer.repaint?.()
    return
  }
  layer.rememberRestyled([drawing], [styleBefore])
  layer.recordHistory(before)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Commits one pivot's price and/or time — the Coordinates tab's per-row
 *  edit. Only the field(s) passed change; a price edit never touches the
 *  point's time (and vice versa), so it never silently snaps the point to a
 *  different bar. mergeKey folds rapid edits to the same field (holding a
 *  native number-input's spinner) into one undo step. */
export function updateSelectedElliottPoint(layer: DrawingLayer, index: number, patch: Partial<DrawingPoint>): void {
  const drawing = layer.getSelected()
  if (!drawing || !isElliottWaveDrawing(drawing)) return
  if (index < 0 || index >= drawing.points.length) return
  const current = drawing.points[index]
  const next: DrawingPoint = { ...current, ...patch }
  if (next.time === current.time && next.price === current.price) return
  const field = patch.price !== undefined ? 'price' : 'time'
  const mergeKey = `elliott-point:${drawing.id}:${index}:${field}`
  const before = layer.snapshotForEdit(mergeKey)
  drawing.points[index] = next
  layer.recordHistory(before, mergeKey)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Bulk-restores an Elliott wave's settings-editable fields in one
 *  history step — the settings dialog's Cancel action. */
export function restoreSelectedElliottSnapshot(layer: DrawingLayer, snapshot: ElliottWaveSnapshot): void {
  const drawing = layer.getSelected()
  if (!drawing || !isElliottWaveDrawing(drawing) || drawing.id !== snapshot.id) return
  const before = layer.historySnapshot()
  restoreElliottSnapshot(drawing, snapshot)
  if (JSON.stringify(before.drawings.find((candidate) => candidate.id === drawing.id)) === JSON.stringify(drawing)) return
  layer.recordHistory(before)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** The selected drawing's template-able settings (Elliott / Fibonacci only). */
export function getSelectedTemplateSettings(layer: DrawingLayer): DrawingTemplatePayload | null {
  const drawing = layer.getSelected()
  return drawing ? extractDrawingSettings(drawing) : null
}

/**
 * Restyles the selected drawing from a template in ONE history step. Goes
 * around updateSelected on purpose: that path resets Fibonacci multicolor on
 * any colour change and clears resolutionVisibility on an intervalVisibility
 * change, so field-by-field patching would both reorder-corrupt the result
 * and cost several undo steps. Returns false when the template doesn't fit.
 */
export function applySelectedTemplate(layer: DrawingLayer, payload: DrawingTemplatePayload): boolean {
  const drawing = layer.getSelected()
  if (!drawing) return false
  const next = applyDrawingTemplate(drawing, payload)
  if (!next) return false
  if (JSON.stringify(next) === JSON.stringify(drawing)) return true
  const before = layer.historySnapshot()
  const style = styleOf(drawing)
  const index = layer.drawings.findIndex((candidate) => candidate.id === drawing.id)
  layer.drawings[index] = next
  layer.rememberRestyled([next], [style])
  layer.recordHistory(before)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
  return true
}
