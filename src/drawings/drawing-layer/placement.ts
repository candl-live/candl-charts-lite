// Placing new drawings and dragging their points, and typing text into them.
import { cutUnits } from '../../core/text'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing, DrawingKind, DrawingPoint } from '../types'
import { MAX_ANNOTATION_TEXT } from '../types'
import { DEFAULT_DRAWING_STYLE } from '../defaults'
import { nextDrawingName } from '../drawing-names'
import { styledWithToolDefault } from '../tool-defaults'
import { toolFor, toolForDrawing } from '../tools'
import { slotAt } from '../tools/shared'
import type { TextEditAnchor } from '../tools/types'
import type { DrawingLayer } from './index'
import { STROKE_MIN_STEP, type DragState, dragSnapsToCandles } from './model'
import { moveDrawing, createId } from './drawing-utils'

export function commitDrawing(layer: DrawingLayer, drawing: Drawing): void {
  layer.recordHistory(layer.historySnapshot())
  // Named after its tool and a number on this chart.
  if (!drawing.name?.trim()) drawing.name = nextDrawingName(layer.drawings, drawing.kind)
  layer.drawings.push(drawing)
  layer.draft = null
  layer.draftMoved = false
  layer.draftStage = null
  layer.strokeAt = null
  layer.selectedId = drawing.id
  layer.persist()
  layer.notifySelection()
  layer.tool = 'crosshair'
  layer.onToolAutoReset()
  layer.onDrawingPlaced(drawing.kind)
  layer.repaint?.()
  // A tool whose text isn't optional is typed into as soon as it's placed.
  const textHook = toolForDrawing(drawing).text
  if (textHook && !textHook.optional && layer.textEditListener) {
    layer.newTextEntry = { id: drawing.id, undoDepth: layer.book.undoStack.length }
    layer.textEditListener(drawing.id, true)
  }
}

/** Opens the editor on `id`'s text; false when it has none or is locked. */
export function requestTextEdit(layer: DrawingLayer, id: string): boolean {
  const drawing = layer.findDrawing(id) ?? undefined
  if (!drawing || drawing.locked || !toolForDrawing(drawing).text || !layer.textEditListener) return false
  layer.select(id)
  layer.textEditListener(id, false)
  return true
}

/** Where `id`'s text is edited, in canvas coordinates, and its text now. */
export function textEditTarget(layer: DrawingLayer, id: string): (TextEditAnchor & { text: string }) | null {
  const drawing = layer.findDrawing(id) ?? undefined
  const hook = drawing ? toolForDrawing(drawing).text : undefined
  if (!drawing || !hook) return null
  const region = layer.regionFrame(drawing.pane)
  if (!region) return null
  const anchor = hook.anchor(drawing, region.frame)
  return { ...anchor, y: anchor.y + region.top, text: hook.get(drawing) }
}

/** Stores typed text (capped). Blank text removes a drawing just placed
 *  whose text isn't optional, and leaves an existing one as it was. A new
 *  drawing's text joins its placement's undo step; an edit is a step of its own. */
export function commitText(layer: DrawingLayer, id: string, text: string, isNew: boolean): void {
  const drawing = layer.findDrawing(id) ?? undefined
  const hook = drawing ? toolForDrawing(drawing).text : undefined
  if (!drawing || !hook) return
  const capped = cutUnits(text, MAX_ANNOTATION_TEXT)
  const value = capped.trim() === '' ? '' : capped
  if (value === '' && !hook.optional) {
    if (isNew) layer.discardNewText(id)
    return
  }
  if (isNew) layer.newTextEntry = null
  if (hook.get(drawing) === value) return
  if (!isNew) layer.recordHistory(layer.historySnapshot())
  hook.set(drawing, value)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** Typing given up: a drawing just placed with no text goes. */
export function cancelText(layer: DrawingLayer, id: string, isNew: boolean): void {
  const drawing = layer.findDrawing(id) ?? undefined
  const hook = drawing ? toolForDrawing(drawing).text : undefined
  if (!drawing || !hook || !isNew) return
  if (!hook.optional && hook.get(drawing).trim() === '') layer.discardNewText(id)
  else layer.newTextEntry = null
}

/** Removes a drawing placed for typing and the undo step its placement made. */
export function discardNewText(layer: DrawingLayer, id: string): void {
  const entry = layer.newTextEntry
  layer.newTextEntry = null
  const index = layer.drawings.findIndex((drawing) => drawing.id === id)
  if (index < 0) return
  layer.drawings.splice(index, 1)
  if (entry?.id === id && layer.book.undoStack.length === entry.undoDepth) layer.book.undoStack.pop()
  if (layer.selectedId === id) layer.selectedId = null
  layer.extraSelectedIds.delete(id)
  layer.persist()
  layer.notifySelection()
  layer.repaint?.()
}

/** The frame drawings on `pane` use: the price chart's own, or one whose row
 *  0 is the pane's top and whose prices are the pane's values. Null when
 *  that pane isn't on screen. */
/** Where a click at canvas (x, y) on the price chart would land, magnet
 *  and all, as a point (the crosshair shows it before the click). */
export function mainPointAt(layer: DrawingLayer, x: number, y: number): DrawingPoint | null {
  if (!layer.enterPane(undefined)) return null
  const point = layer.pointFromXY(x, y - layer.activeTop, true)
  layer.enterMain()
  return point
}

/** A new drawing of `kind` at `point` (pressed at canvas `x`), on the active pane. */
export function createDrawing(layer: DrawingLayer, kind: DrawingKind, point: DrawingPoint, x: number): Drawing {
  const base = {
    id: createId(),
    ...DEFAULT_DRAWING_STYLE,
    ...(layer.activePane !== undefined ? { pane: layer.activePane } : {}),
  }
  // In the style the tool was last given, else the built-in one.
  return styledWithToolDefault(toolFor(kind).create(base, point, { intervalMs: layer.currentIntervalMs, frame: layer.frame, x }))
}

export function updateDraft(layer: DrawingLayer, point: DrawingPoint): void {
  const drawing = layer.draft
  if (!drawing) return
  toolForDrawing(drawing).updateDraft(drawing, point, layer.draftStage)
}

/** A stroke's point at (x, y) in the active pane: where the pointer is,
 *  not snapped to a candle or by the magnet (a freehand line isn't). */
/** Where a drag is: on a candle, as every point is, except a stroke's own
 *  points, which stay where the pointer is, as they were drawn. */
export function dragPoint(layer: DrawingLayer, x: number, y: number, drag: DragState): DrawingPoint | null {
  const drawing = drag.role === 'body' ? null : layer.findDrawing(drag.drawingId)
  if (drawing && layer.frame && toolForDrawing(drawing).placement === 'stroke') return layer.strokePoint(x, y)
  return layer.pointFromXY(x, y, dragSnapsToCandles(drag.role))
}

export function strokePoint(layer: DrawingLayer, x: number, y: number): DrawingPoint {
  const frame = layer.frame as SurfaceFrame
  const px = Math.max(0, Math.min(frame.plotWidth, x))
  const py = Math.max(0, Math.min(frame.plotHeight, y))
  // Kept to the millisecond and to ten figures: finer than a pixel at any zoom,
  // and a stroke of hundreds of points is saved a good deal shorter for it.
  const time = frame.xToTime(px)
  const price = frame.yToPrice(py)
  return {
    time: Number.isFinite(time) ? Math.round(time) : time,
    price: Number.isFinite(price) ? Number(price.toPrecision(10)) : price,
  }
}

/** Adds (x, y) to the stroke being drawn once it's STROKE_MIN_STEP px from
 *  the last point kept (`last`: the release, kept if it moved at all). */
export function extendStroke(layer: DrawingLayer, x: number, y: number, last: boolean): void {
  const at = layer.strokeAt
  if (!at || !layer.frame) return
  const travel = Math.hypot(x - at.x, y - at.y)
  if (travel < (last ? 0.5 : STROKE_MIN_STEP)) return
  layer.strokeAt = { x, y }
  layer.updateDraft(layer.strokePoint(x, y))
}

/**
 * Ends an open-ended placement (a polyline) where it is: a double-click on
 * the chart or Enter. The tool decides whether what's been placed is kept
 * (see DraftBehaviour.finish). False when no draft of that sort is going,
 * so the double-click or Enter can do what it otherwise does.
 */
export function finishDraft(layer: DrawingLayer): boolean {
  const draft = layer.draft
  const behaviour = draft ? toolForDrawing(draft).draft : undefined
  if (!draft || !behaviour?.finish) return false
  if (!layer.enterPane(layer.gesturePane)) {
    layer.cancelDraft()
    return true
  }
  if (behaviour.finish(draft, layer.draftStage, layer.draftContext())) layer.commitDrawing(draft)
  else layer.cancelDraft()
  layer.enterMain()
  return true
}

export function completeMeasure(layer: DrawingLayer): void {
  if (!layer.measure) return
  layer.measure.active = false
  layer.measureMoved = false
  if (!layer.measure.quick && layer.tool === 'measure') {
    layer.tool = 'crosshair'
    layer.onToolAutoReset()
  }
}

export function clearMeasure(layer: DrawingLayer, repaint = true): void {
  layer.measure = null
  layer.measureMoved = false
  if (repaint) layer.repaint?.()
}

export function updateDrag(layer: DrawingLayer, point: DrawingPoint): void {
  const drag = layer.drag
  if (!drag) return
  const drawing = layer.findDrawing(drag.drawingId)
  if (!drawing) return
  const original = drag.original
  drag.moved = true
  layer.touch()
  if (drag.role === 'body') {
    const dt = point.time - drag.start.time
    const dp = point.price - drag.start.price
    if (drag.group) {
      for (const [memberId, memberOriginal] of drag.group) {
        const live = layer.findDrawing(memberId)
        if (live) moveDrawing(live, memberOriginal, dt, dp, layer.frame, drag.start.price)
      }
      return
    }
    moveDrawing(drawing, original, dt, dp, layer.frame, drag.start.price)
    return
  }
  toolForDrawing(drawing).dragHandle(drawing, original, drag.role, point, drag.start, layer.frame ?? undefined)
}

/** Time always sits on a candle (its open time), so points land where the
 *  crosshair shows; `snap` is the magnet, which also pulls the price to the
 *  candle's open, high, low or close. */
export function pointFromXY(layer: DrawingLayer, x: number, y: number, snap: boolean): DrawingPoint | null {
  const frame = layer.frame
  if (!frame) return null
  const px = Math.max(0, Math.min(frame.plotWidth, x))
  const py = Math.max(0, Math.min(frame.plotHeight, y))
  const raw = { time: slotAt(frame, px).time, price: frame.yToPrice(py) }
  return snap ? layer.snapPoint(raw, px, py, frame) : raw
}

export function snapPoint(layer: DrawingLayer, raw: DrawingPoint, x: number, y: number, frame: SurfaceFrame): DrawingPoint {
  // The magnet pulls to candle prices, which an indicator's pane doesn't have.
  if (!layer.magnetOn || layer.magnetBypass || layer.activePane !== undefined) return raw
  const candles = layer.getCandles()
  if (candles.length === 0) return raw
  const center = Math.round(frame.ts.xToIndex(x) - 0.5)
  const threshold = [0, 48, 96, Number.POSITIVE_INFINITY][layer.magnetStrength]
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
