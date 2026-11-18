// Pointer input: hover, press, move, release and cancel.
import type { Drawing, DrawingKind } from '../types'
import { isDrawingKind } from '../types'
import { toolFor, toolForDrawing } from '../tools'
import type { DrawingLayer } from './index'
import { HANDLE_HIT_RADIUS, TOUCH_HANDLE_HIT_RADIUS, type DragState, type DrawingHistoryState, CLONE_DRAG_PX } from './model'
import { cloneDrawing, inMain } from './drawing-utils'

export function cancelDraft(layer: DrawingLayer): void {
  if (layer.draft) {
    layer.draft = null
    layer.draftMoved = false
    layer.draftStage = null
    layer.strokeAt = null
    layer.repaint?.()
    return
  }
  if (layer.measure) layer.clearMeasure()
}

export function hover(layer: DrawingLayer, x: number, y: number): string | null {
  const lit = layer.hoveredId
  const cursor = layer.hoverAt(x, y)
  layer.reportCrosshair()
  // The chart repaints only its overlay on a pointer move: the drawings ask for a whole paint when what they
  // show under the pointer changed (a drawing lit up or not), or while their own crosshair follows it (a tool armed).
  // A drawing being placed and a measure ask for theirs in hoverAt.
  const ownCrosshair = layer.showsCrosshair() && !layer.crosshairSuppressed && layer.hoverPos !== null
  if (layer.hoveredId !== lit || ownCrosshair || cursor !== layer.lastHoverCursor) layer.repaint?.()
  layer.lastHoverCursor = cursor
  return cursor
}

/** Lock vertical cursor line by time: the crosshair's vertical line
 *  stays on `time`'s bar, and the legend reads it; null frees it. */
export function setCursorLock(layer: DrawingLayer, time: number | null): void {
  if (layer.cursorLock === time) return
  layer.cursorLock = time
  layer.reportCrosshair()
  layer.repaint?.()
}

export function hoverAt(layer: DrawingLayer, x: number, y: number): string | null {
  layer.enterMain()
  const frame = layer.frame
  if (!frame || x < 0 || y < 0 || x > frame.plotWidth || y > frame.contentHeight) {
    layer.hoverPos = null
    layer.hoveredId = null
    layer.pointerPos = null
    return null
  }
  layer.pointerPos = { x, y }
  // A drawing being placed (or a measure) follows the pointer in the pane
  // it started in; otherwise it's the pane under the pointer.
  const pane = layer.draft || layer.measure?.active ? layer.gesturePane : layer.paneAtY(y)
  if (pane === null || !layer.enterPane(pane)) {
    // Between panes, or a pane drawn too small: the crosshair runs on, nothing to pick.
    layer.hoverPos = layer.showsCrosshair() ? { x, y } : null
    layer.hoveredId = null
    return null
  }
  // hoverPos stays in canvas rows (the crosshair's); points and hits use the pane's.
  const ly = y - layer.activeTop
  // Nothing is hovered while a measure or a new drawing follows the pointer.
  if (layer.measure?.active || (layer.draft && isDrawingKind(layer.tool))) layer.hoveredId = null
  if (layer.measure?.active) {
    const point = layer.pointFromXY(x, ly, true)
    if (point) layer.measure.b = point
    layer.hoverPos = { x, y }
    layer.repaint?.()
    return 'crosshair'
  }
  if (layer.draft && isDrawingKind(layer.tool)) {
    const point = layer.strokeAt ? null : layer.pointFromXY(x, ly, true)
    if (point) layer.updateDraft(point)
    layer.hoverPos = { x, y }
    layer.repaint?.()
    return 'crosshair'
  }
  layer.hoverPos = layer.showsCrosshair() ? { x, y } : null
  // The drawing under the pointer is found here, once a move, in its own pane's
  // rows: every drawing that paints differently when hovered just compares ids.
  const drawing = layer.hitDrawing(x, ly)
  layer.hoveredId = layer.hoverPos ? drawing?.id ?? null : null
  if (pane === undefined && layer.onAddAlertButton(x)) return 'pointer'
  if (isDrawingKind(layer.tool) || layer.tool === 'measure') return 'crosshair'
  const handle = layer.hitHandle(x, ly, HANDLE_HIT_RADIUS)
  if (handle) return handle.drawing.locked ? 'pointer' : 'grab'
  if (drawing && !(!layer.selectionIds().includes(drawing.id) && layer.onFillOnly(drawing, x, ly))) return drawing.locked ? 'pointer' : 'move'
  return layer.hoverTarget(x, y) ?? (layer.tool === 'arrow' ? 'default' : 'crosshair')
}

/** A drawing placed whole by one press (a horizontal or vertical line, a
 *  horizontal ray, a cross line) put down at the pointer as a press there
 *  would, magnet and all: Alt+H and the like. False when the
 *  pointer isn't over a pane, or the tool takes more than one press. */
export function placeAtPointer(layer: DrawingLayer, kind: DrawingKind): boolean {
  const pos = layer.pointerPos
  if (!pos || toolFor(kind).placement !== 'press' || layer.draft) return false
  layer.enterMain()
  const pane = layer.paneAtY(pos.y)
  if (pane === null || !layer.enterPane(pane)) return false
  const frame = layer.frame
  const y = pos.y - layer.activeTop
  if (!frame || pos.x < 0 || y < 0 || pos.x > frame.plotWidth || y > frame.plotHeight) return false
  const point = layer.pointFromXY(pos.x, y, true)
  if (!point) return false
  layer.commitDrawing(layer.createDrawing(kind, point, pos.x))
  layer.repaint?.()
  return true
}

export function pointerDown(layer: DrawingLayer, x: number, canvasY: number, pointerType = 'mouse', shiftKey = false, modKey = false): boolean {
  layer.enterMain()
  // A drawing being placed (or a measure) carries on in the pane it started in.
  const pane = layer.draft || layer.measure?.active ? layer.gesturePane : layer.paneAtY(canvasY)
  if (pane === null || !layer.enterPane(pane)) return false
  const frame = layer.frame
  const y = canvasY - layer.activeTop
  if (!frame || x < 0 || y < 0 || x > frame.plotWidth || y > frame.plotHeight) return false
  layer.gesturePane = pane
  const onPriceChart = pane === undefined
  // Touch has no hover, so it never sees the ⊕; Shift+press still measures.
  if (onPriceChart && pointerType !== 'touch' && !shiftKey && !modKey && layer.onAddAlertButton(x)) {
    layer.addAlertPress = frame.yToPrice(y)
    return true
  }
  // Measuring reads prices and candles, so it's the price chart's alone.
  const measureRequested = onPriceChart && (layer.measure?.active === true
    || layer.tool === 'measure'
    || (shiftKey && layer.tool === 'crosshair'))
  if (layer.measure && !layer.measure.active) layer.clearMeasure(false)
  if (measureRequested) {
    const point = layer.pointFromXY(x, y, true)
    if (!point) return false
    if (layer.measure?.active) {
      layer.measure.b = point
      if (layer.measureHasSize(layer.measure)) layer.completeMeasure()
      layer.repaint?.()
      return true
    }
    layer.measure = { a: point, b: { ...point }, active: true, quick: shiftKey }
    layer.measureMoved = false
    layer.select(null)
    layer.repaint?.()
    return true
  }
  if (isDrawingKind(layer.tool)) {
    const point = layer.pointFromXY(x, y, true)
    if (!point) return false
    const tool = toolFor(layer.tool)
    if (tool.placement === 'press') {
      // One press places it whole (a position's target and stop zones are
      // then dragged into place: it lands selected, handles showing).
      layer.commitDrawing(layer.createDrawing(layer.tool, point, x))
      return true
    }
    if (tool.placement === 'stroke') {
      // Drawn while held: from the press, not the magnet's candle.
      layer.draft = layer.createDrawing(layer.tool, layer.strokePoint(x, y), x)
      layer.draftStage = null
      layer.draftMoved = false
      layer.strokeAt = { x, y }
      layer.select(null)
      layer.repaint?.()
      return true
    }
    if (layer.draft) {
      const draft = layer.draft
      const draftTool = toolForDrawing(draft)
      layer.updateDraft(point)
      if (draftTool.draft) {
        // A multi-press placement: the tool says whether this press moves it
        // on a stage or places it.
        const step = draftTool.draft.press(draft, layer.draftStage, layer.draftContext())
        layer.draftStage = step.stage
        if (step.commit) layer.commitDrawing(draft)
        layer.draftMoved = false
      } else if (layer.drawingHasSize(draft)) {
        layer.commitDrawing(draft)
      }
      layer.repaint?.()
      return true
    }
    layer.draft = layer.createDrawing(layer.tool, point, x)
    layer.draftStage = tool.draft?.initialStage ?? null
    layer.draftMoved = false
    layer.select(null)
    layer.repaint?.()
    return true
  }

  const radius = pointerType === 'touch' ? TOUCH_HANDLE_HIT_RADIUS : HANDLE_HIT_RADIUS
  // Several at once, with the pointer (Cross-Hair or Arrow): ⌘ (Ctrl)
  // and a click adds a drawing or takes it out, a drag on empty chart boxes
  // them in; on a drawing, a ⌘-drag copies it instead. Shift does the
  // same with the Arrow (with the Cross-Hair, Shift measures: above).
  const pointerTool = layer.tool === 'arrow' || layer.tool === 'crosshair'
  if (pointerTool && (modKey || (shiftKey && layer.tool === 'arrow'))) {
    const target = layer.hitHandle(x, y, radius)?.drawing ?? layer.hitDrawing(x, y)
    if (target && modKey) {
      layer.modPress = { id: target.id, x, y }
      return true
    }
    if (target) {
      layer.select(target.id, true)
      return true
    }
    layer.marquee = { x0: x, y0: y, x1: x, y1: y }
    layer.repaint?.()
    return true
  }
  const handle = layer.hitHandle(x, y, radius)
  if (handle) {
    layer.select(handle.drawing.id)
    if (handle.drawing.locked) return true
    const start = layer.pointFromXY(x, y, false)
    if (!start) return true
    layer.drag = {
      drawingId: handle.drawing.id,
      role: handle.role,
      start,
      original: cloneDrawing(handle.drawing),
    }
    // No snapshot yet: a press that never moves is a click (see completeDrag).
    return true
  }

  const drawing = layer.hitDrawing(x, y)
  if (!drawing || (!layer.selectionIds().includes(drawing.id) && layer.onFillOnly(drawing, x, y))) {
    // Inside a drawing's shading, a drag scrolls the chart and a click
    // picks the drawing (tap below).
    layer.select(null)
    return false
  }
  if (!layer.selectionIds().includes(drawing.id)) layer.select(drawing.id)
  if (drawing.locked) return true
  const start = layer.pointFromXY(x, y, false)
  if (!start) return true
  // Drawings on other panes are measured in other units, so they stay put.
  const members = layer.selectionDrawings().filter((entry) => !entry.locked && !entry.hidden && entry.pane === drawing.pane)
  const group = members.length > 1
    ? new Map(members.map((entry) => [entry.id, cloneDrawing(entry)]))
    : undefined
  layer.drag = { drawingId: drawing.id, role: 'body', start, original: cloneDrawing(drawing), group }
  return true
}

/** A click on a drawing's shading (a drag there scrolls the chart): picks it. */
export function tap(layer: DrawingLayer, x: number, canvasY: number): boolean {
  if (isDrawingKind(layer.tool) || layer.tool === 'measure' || layer.draft || layer.measure?.active) return false
  const pane = layer.paneAtY(canvasY)
  if (pane === null || !layer.enterPane(pane)) return false
  const drawing = layer.hitDrawing(x, canvasY - layer.activeTop)
  if (!drawing) return false
  layer.select(drawing.id)
  layer.repaint?.()
  return true
}

export function pointerMove(layer: DrawingLayer, x: number, canvasY: number): void {
  if (layer.addAlertPress !== null) {
    layer.hoverPos = { x, y: canvasY }
    layer.repaint?.()
    return
  }
  if (!layer.enterGesturePane()) return
  const y = canvasY - layer.activeTop
  if (layer.measure?.active) {
    const point = layer.pointFromXY(x, y, true)
    if (!point) return
    layer.measure.b = point
    layer.measureMoved = layer.measureHasSize(layer.measure)
    layer.hoverPos = { x, y: canvasY }
    layer.repaint?.()
    return
  }
  if (layer.draft && layer.strokeAt) {
    layer.extendStroke(x, y, false)
    layer.hoverPos = { x, y: canvasY }
    layer.repaint?.()
    return
  }
  if (layer.draft) {
    const point = layer.pointFromXY(x, y, true)
    if (!point) return
    layer.updateDraft(point)
    layer.draftMoved = layer.drawingHasSize(layer.draft)
    layer.hoverPos = { x, y: canvasY }
    layer.repaint?.()
    return
  }
  if (layer.modPress) {
    if (Math.hypot(x - layer.modPress.x, y - layer.modPress.y) < CLONE_DRAG_PX) return
    layer.startCloneDrag(layer.modPress, x, y)
    layer.repaint?.()
    return
  }
  if (layer.marquee) {
    layer.marquee.x1 = x
    layer.marquee.y1 = y
    layer.repaint?.()
    return
  }
  if (!layer.drag) return
  const point = layer.dragPoint(x, y, layer.drag)
  if (!point) return
  layer.updateDrag(point)
  layer.hoverPos = { x, y: canvasY }
  layer.hoveredId = layer.drag.drawingId
  layer.repaint?.()
}

export function pointerUp(layer: DrawingLayer, x: number, canvasY: number): void {
  if (layer.addAlertPress !== null) {
    // Adds at the price that was under the press, if it ends on the ⊕ too.
    const price = layer.addAlertPress
    layer.addAlertPress = null
    layer.enterMain()
    if (layer.baseFrame && inMain(layer.baseFrame, canvasY) && layer.onAddAlertButton(x)) layer.onAddAlert?.(price)
    return
  }
  if (!layer.enterGesturePane()) return
  const y = canvasY - layer.activeTop
  if (layer.measure?.active) {
    const point = layer.pointFromXY(x, y, true)
    if (point) layer.measure.b = point
    if (layer.measureMoved && layer.measureHasSize(layer.measure)) layer.completeMeasure()
    layer.measureMoved = false
    layer.repaint?.()
    return
  }
  if (layer.draft && layer.strokeAt) {
    // A stroke ends with the release: kept if it drew something, else dropped.
    layer.extendStroke(x, y, true)
    const stroke = layer.draft
    if (layer.drawingHasSize(stroke)) layer.commitDrawing(stroke)
    else layer.cancelDraft()
    layer.repaint?.()
    return
  }
  if (layer.draft) {
    const point = layer.pointFromXY(x, y, true)
    if (point) layer.updateDraft(point)
    const draftTool = toolForDrawing(layer.draft)
    if (draftTool.draft) {
      layer.draftStage = draftTool.draft.release(layer.draft, layer.draftStage, layer.draftMoved, layer.draftContext())
    } else if (layer.draftMoved && layer.drawingHasSize(layer.draft)) {
      layer.commitDrawing(layer.draft)
    }
    layer.draftMoved = false
    layer.repaint?.()
    return
  }
  if (layer.modPress) {
    // A ⌘-click: that drawing joins the selection, or leaves it.
    const { id } = layer.modPress
    layer.modPress = null
    layer.select(id, true)
    layer.repaint?.()
    return
  }
  if (layer.marquee) {
    const frame = layer.frame
    const { x0, y0 } = layer.marquee
    layer.marquee = null
    if (frame) {
      const minX = Math.min(x0, x), maxX = Math.max(x0, x)
      const minY = Math.min(y0, y), maxY = Math.max(y0, y)
      const hits = layer.drawings.filter((drawing) => (
        layer.inActivePane(drawing)
        && layer.isVisibleNow(drawing)
        && layer.handlesFor(drawing, frame).some((h) => h.x >= minX && h.x <= maxX && h.y >= minY && h.y <= maxY)
      ))
      layer.selectedId = hits[0]?.id ?? null
      layer.extraSelectedIds = new Set(hits.slice(1).map((drawing) => drawing.id))
      layer.notifySelection()
    }
    layer.repaint?.()
    return
  }
  if (!layer.drag) return
  const drag = layer.drag
  const finalPoint = layer.dragPoint(x, y, drag)
  if (finalPoint) layer.updateDrag(finalPoint)
  layer.hoverPos = { x, y: canvasY }
  layer.completeDrag(drag)
}

/**
 * A ⌘-press on a drawing has moved: copies of it (or of the whole
 * selection, when it's in one, on its pane) are made where they are, picked,
 * and dragged with the pointer; the originals stay. Letting go keeps them as
 * one undo step; Esc takes them away.
 */
export function startCloneDrag(layer: DrawingLayer, press: { id: string; x: number; y: number }, x: number, y: number): void {
  layer.modPress = null
  const pressed = layer.findDrawing(press.id)
  const start = layer.pointFromXY(press.x, press.y, false)
  if (!pressed || !start) return
  const targets = layer.selectionIds().includes(pressed.id)
    ? layer.selectionDrawings().filter((drawing) => drawing.pane === pressed.pane && !drawing.hidden)
    : [pressed]
  const before = layer.historySnapshot()
  const copies = layer.copiesOf(targets)
  layer.drawings.push(...copies)
  layer.touch()
  const primary = copies[targets.indexOf(pressed)] ?? copies[0]
  layer.selectedId = primary.id
  layer.extraSelectedIds = new Set(copies.filter((copy) => copy !== primary).map((copy) => copy.id))
  layer.drag = {
    drawingId: primary.id,
    role: 'body',
    start,
    original: cloneDrawing(primary),
    group: copies.length > 1 ? new Map(copies.map((copy) => [copy.id, cloneDrawing(copy)])) : undefined,
    clone: before,
  }
  layer.dragHistory = before
  layer.notifySelection()
  const point = layer.dragPoint(x, y, layer.drag)
  if (point) layer.updateDrag(point)
}

/** The drawings a drag moves, as they were before it: by id. */
function dragOriginals(drag: DragState): Map<string, Drawing> {
  return drag.group ?? new Map([[drag.drawingId, drag.original]])
}

/**
 * Everything as it was before `drag`: taken now it's over, with the drawings
 * it moved put back as the copies made of them at the press. So a press that
 * never changes anything (a click picks a drawing) costs no snapshot at all.
 */
function preDragSnapshot(layer: DrawingLayer, drag: DragState): DrawingHistoryState {
  const snapshot = layer.historySnapshot()
  const originals = dragOriginals(drag)
  snapshot.drawings = snapshot.drawings.map((drawing) => originals.get(drawing.id) ?? drawing)
  return snapshot
}

export function completeDrag(layer: DrawingLayer, drag: DragState): void {
  // A copy is a change wherever it was let go, even where it started.
  const changed = drag.clone !== undefined || (drag.moved === true
    && [...dragOriginals(drag)].some(([id, original]) => JSON.stringify(layer.findDrawing(id)) !== JSON.stringify(original)))
  if (changed) layer.recordHistory(layer.dragHistory ?? preDragSnapshot(layer, drag))
  layer.drag = null
  layer.dragHistory = null
  // A press let go where it began changed nothing: nothing to save or to tell of.
  if (changed) layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

export function pointerInterrupted(layer: DrawingLayer): void {
  if (layer.drag) {
    layer.completeDrag(layer.drag)
    return
  }
  layer.pointerCancel()
}

export function pointerCancel(layer: DrawingLayer): void {
  layer.addAlertPress = null
  layer.modPress = null
  if (layer.drag?.clone) {
    // Esc mid ⌘-drag: no copies, the selection as it was.
    layer.restoreHistory(layer.drag.clone)
    layer.dragHistory = null
    layer.notifySelection()
    layer.repaint?.()
    return
  }
  if (layer.measure?.active) layer.clearMeasure(false)
  if (layer.draft) {
    layer.draft = null
    layer.draftMoved = false
    layer.draftStage = null
    layer.strokeAt = null
  }
  if (layer.drag) {
    // Back as they were at the press, in one pass over the list.
    const originals = dragOriginals(layer.drag)
    layer.drawings.forEach((drawing, index) => {
      const original = originals.get(drawing.id)
      if (original) layer.drawings[index] = original
    })
    layer.touch()
    layer.drag = null
    layer.dragHistory = null
    layer.notifySelection()
  }
  layer.marquee = null
  layer.repaint?.()
}

export function leave(layer: DrawingLayer): void {
  layer.hoverPos = null
  layer.hoveredId = null
  layer.pointerPos = null
  layer.reportCrosshair()
  layer.repaint?.()
}
