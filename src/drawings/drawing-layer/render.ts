// Painting the drawings, their handles and the selection's marks on the time axis.
import { formatFullTime } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing } from '../types'
import { toolForDrawing } from '../tools'
import { drawMeasure } from '../tools/measure'
import { roundedRect, setLineStyle, slotAt } from '../tools/shared'
import type { RenderContext } from '../tools/types'
import type { DrawingLayer } from './index'
import { HANDLE_RADIUS, SELECTION_AXIS_TAG, SELECTION_AXIS_BAND, ADD_ALERT_SIZE, ADD_ALERT_INSET } from './model'
import { warnOnce } from './sanitize'

/** How far (px) past the plot's sides a drawing's own span may be before it's left unpainted: room for its labels. */
export const OFFSCREEN_MARGIN = 400

/** The times at the plot's sides, OFFSCREEN_MARGIN px out: between them a drawing may show. Null: not known (nothing is left out). */
export type ShownTimes = readonly [number, number] | null

/** The span of time a drawing must touch to be painted in `frame`: worked out once a pane, not once a drawing. */
export function shownTimes(frame: SurfaceFrame): ShownTimes {
  const from = frame.xToTime(-OFFSCREEN_MARGIN)
  const to = frame.xToTime(frame.plotWidth + OFFSCREEN_MARGIN)
  return Number.isFinite(from) && Number.isFinite(to) && to >= from ? [from, to] : null
}

/**
 * Whether `drawing` can show between `shown`: false only for a tool that says
 * between which times all its paint lies (see DrawingToolModule.timeSpan)
 * when both are well off the same side of the plot.
 */
export function mayShow(shown: ShownTimes, drawing: Drawing): boolean {
  if (!shown) return true
  const span = toolForDrawing(drawing).timeSpan?.(drawing)
  if (!span) return true
  const [from, to] = shown
  // Written so a time that isn't a number never leaves a drawing out.
  return !((span[0] < from && span[1] < from) || (span[0] > to && span[1] > to))
}

export function render(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  layer.baseFrame = frame
  layer.enterMain()
  const candles = layer.getCandles()
  // The candle under the crosshair: the OHLC line reads it, and so do the
  // indicator legends (through onHoverIndexChange); otherwise the latest.
  // A locked vertical cursor line holds its bar; otherwise another chart's
  // crosshair (layout sync) stands in when the pointer isn't here.
  const lockX = layer.cursorLock !== null && candles.length > 0 && !layer.crosshairSuppressed ? slotAt(frame, frame.timeToX(layer.cursorLock)).x : null
  const synced = lockX === null && !layer.hoverPos && layer.syncedCrosshair && candles.length > 0 && !layer.crosshairSuppressed ? layer.syncedCrosshair : null
  const syncedX = synced ? slotAt(frame, frame.timeToX(synced.time)).x : null
  const hoverX = lockX ?? (layer.hoverPos ? layer.hoverPos.x : syncedX)
  const hovered = hoverX !== null && candles.length > 0
    ? Math.max(0, Math.min(candles.length - 1, Math.round(frame.ts.xToIndex(hoverX) - 0.5)))
    : null
  if (hovered !== layer.hoverIndex) {
    layer.hoverIndex = hovered
    layer.onHoverIndexChange(hovered)
  }
  const crosshair = layer.showsCrosshair() && !layer.crosshairSuppressed ? layer.hoverPos : null
  // The price chart, then each indicator pane with the drawings on it. With
  // a pane filling the chart (double-click), the price chart has no rows.
  if (frame.plotHeight >= 1) layer.renderPane(ctx, undefined)
  const regions = layer.paneRegions()
  for (const region of regions) layer.renderPane(ctx, region.id)
  // A pane that's gone (its indicator removed) keeps nothing painted for picking.
  if (layer.picks && layer.picks.size > regions.length + 1) {
    for (const key of [...layer.picks.keys()]) {
      if (key !== '' && !regions.some((region) => region.id === key)) {
        layer.picks.delete(key)
        layer.paneLists.delete(key)
      }
    }
  }
  layer.enterMain()
  layer.drawSelectionTimeAxis(ctx, frame)
  if (crosshair) layer.drawCrosshair(ctx, frame, crosshair, lockX)
  else if (lockX !== null) layer.drawLockedCursor(ctx, frame, lockX)
  else if (synced) layer.drawSyncedCrosshair(ctx, frame, synced)
  if (lockX !== null) layer.drawCursorLocks(ctx, frame, lockX)
  // The OHLCV legend is always on: hovered bar while the crosshair is over
  // the chart, latest bar otherwise.
  if (frame.plotHeight >= 1 && candles.length > 0) layer.drawCandleLegend(ctx, frame, hovered ?? candles.length - 1)
}

/** One pane's drawings, clipped to it: those on it, the one being placed
 *  there, its share of the selection handles, and a box-select in it. */
export function renderPane(layer: DrawingLayer, ctx: CanvasRenderingContext2D, pane: string | undefined): void {
  if (!layer.enterPane(pane)) return
  const frame = layer.frame as SurfaceFrame
  const gestureHere = layer.gesturePane === pane
  ctx.save()
  ctx.translate(0, layer.activeTop)
  ctx.beginPath()
  ctx.rect(0, 0, frame.plotWidth, frame.plotHeight)
  ctx.clip()
  const shown = shownTimes(frame)
  for (const drawing of layer.paneDrawings(pane)) {
    if (mayShow(shown, drawing)) layer.drawDrawing(ctx, frame, drawing)
  }
  if (layer.draft && gestureHere) {
    if (!toolForDrawing(layer.draft).renderDraft?.(ctx, frame, layer.draft, layer.draftStage)) {
      layer.drawDrawing(ctx, frame, layer.draft)
    }
  }
  if (layer.measure && pane === undefined) drawMeasure(ctx, frame, layer.measure, layer.getCandles(), layer.pricePrecision)
  for (const drawing of layer.selectionDrawings()) {
    if (layer.inActivePane(drawing) && layer.isVisibleNow(drawing)) layer.drawHandles(ctx, frame, drawing)
  }
  if (layer.marquee && gestureHere) {
    const { x0, y0, x1, y1 } = layer.marquee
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

export function drawDrawing(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing, forPicking = false): void {
  // One whose paint threw is left out until it (or anything) changes: the rest of the chart still draws.
  if (layer.failedRenders.size > 0 && layer.failedRenders.has(`${drawing.id}:${layer.book.version}`)) return
  const candles = layer.getCandles()
  const context: RenderContext = {
    candles,
    precision: layer.labelPrecision(),
    isSelected: () => drawing.id === layer.selectedId || layer.extraSelectedIds.has(drawing.id),
    // Picking paints it as it is when not hovered (and can't ask what's hovered: that's the pick).
    isHovered: () => !forPicking && layer.hoveredId === drawing.id,
    leftInset: layer.legendInset,
  }
  if (forPicking) {
    // What's painted for picking is kept until something it shows changes: the candles count once a drawing reads them.
    Object.defineProperty(context, 'candles', {
      get() {
        layer.pickReadCandles = true
        return candles
      },
    })
  }
  ctx.save()
  try {
    ctx.strokeStyle = drawing.lineColor
    ctx.lineWidth = drawing.lineWidth
    ctx.globalAlpha = drawing.lineOpacity
    setLineStyle(ctx, drawing.lineStyle)
    toolForDrawing(drawing).render(ctx, frame, drawing, context)
  } catch (error) {
    if (layer.failedRenders.size > 200) layer.failedRenders.clear()
    layer.failedRenders.add(`${drawing.id}:${layer.book.version}`)
    warnOnce(`render:${drawing.id}`, `A drawing (${String(drawing.kind)}) could not be drawn and was left out: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    ctx.restore()
  }
}

/** The selected drawing's span on the time axis:
 *  a pale blue band between its times and a blue tag at each end. Drawn
 *  under the crosshair's tag. */
export function drawSelectionTimeAxis(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  const drawing = layer.selectedId !== null && layer.extraSelectedIds.size === 0
    ? layer.findDrawing(layer.selectedId)
    : null
  const times = drawing && layer.isVisibleNow(drawing) ? toolForDrawing(drawing).axisTimes?.(drawing) : undefined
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

export function drawHandles(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: Drawing): void {
  const handles = layer.handlesFor(drawing, frame)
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
export function addAlertButtonShown(layer: DrawingLayer): boolean {
  return layer.onAddAlert !== null && layer.tool === 'crosshair' && !layer.measure?.active
    && layer.chartSettings.showCrosshair && layer.chartSettings.plusButton && !layer.crosshairSuppressed
}

/** The ⊕ follows the crosshair up and down, so it owns the plot's last column. */
export function onAddAlertButton(layer: DrawingLayer, x: number): boolean {
  const frame = layer.frame
  if (!frame || !layer.addAlertButtonShown()) return false
  const left = frame.plotWidth - ADD_ALERT_INSET
  return x >= left - 2 && x <= left + ADD_ALERT_SIZE + 2
}
