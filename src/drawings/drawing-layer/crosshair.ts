// The crosshair, the locked cursor line and another chart's synced crosshair.
import { formatFullTime, formatIndexed, formatPercentChange, formatPrice } from '../../chart/scales'
import { dashPattern, scaleFont, tagHeight } from '../../chart/themes'
import type { SurfaceFrame } from '../../surface/types'
import { isDrawingKind } from '../types'
import { roundedRect, slotAt } from '../tools/shared'
import type { DrawingLayer } from './index'
import { type SyncedCrosshair, ADD_ALERT_SIZE, ADD_ALERT_INSET } from './model'
import { drawCirclePlus, inMain } from './drawing-utils'

/** Tells onCrosshairMove where this chart's own crosshair is (once per change). */
export function reportCrosshair(layer: DrawingLayer): void {
  const frame = layer.baseFrame
  const pos = layer.showsCrosshair() ? layer.hoverPos : null
  let point: SyncedCrosshair | null = null
  if (frame && pos && frame.ts.count > 0) {
    point = {
      time: layer.cursorLock ?? slotAt(frame, pos.x).time,
      price: inMain(frame, pos.y) ? frame.yToPrice(pos.y) : null,
    }
  }
  const key = point ? `${point.time}|${point.price}` : null
  if (key === layer.lastReported) return
  layer.lastReported = key
  layer.onCrosshairMove(point)
}

/** `lockX`: a locked vertical cursor line's bar, which the vertical line and time tag keep to. */
export function drawCrosshair(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number }, lockX: number | null = null): void {
  if (!layer.chartSettings.showCrosshair) return
  if (point.x < 0 || point.y < 0 || point.x > frame.plotWidth || point.y > frame.contentHeight) return
  // Below the price chart it runs through the indicator pane there and
  // reads that pane's value; a drawing being placed, dragged or measured
  // keeps it on the price chart.
  const inPane = !inMain(frame, point.y)
  const gesture = (layer.gesturePane === undefined && (layer.draft !== null || layer.drag !== null || layer.measure?.active === true))
    || layer.addAlertPress !== null
  const pane = inPane && !gesture ? layer.paneAt(point.y) : null
  if (inPane && !pane) return
  // Snap only while a drawing tool (or measure, which places points the
  // same way) is active, mirroring where a click would land (magnet state
  // and Ctrl/Cmd bypass included). The plain crosshair tool always tracks
  // the cursor freely.
  const anchor = !pane && (isDrawingKind(layer.tool) || layer.tool === 'measure') ? layer.mainPointAt(point.x, point.y) : null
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
  const priceText = pane ? pane.value : percentBase === null ? formatPrice(crossPrice, layer.pricePrecision)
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
    ctx.fillText(formatPrice(crossPrice, layer.pricePrecision), frame.plotWidth + 6, priceTagCenter + tag / 2 + 1 + small / 2 + 0.5)
    ctx.font = scaleFont(size)
  }
  if (!pane && layer.addAlertButtonShown()) {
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
export function drawLockedCursor(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void {
  if (!layer.chartSettings.showCrosshair) return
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
export function drawCursorLocks(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, lockX: number): void {
  if (!layer.chartSettings.showCrosshair || lockX < 0 || lockX > frame.plotWidth) return
  const x = Math.round(lockX)
  const bottoms = [
    ...(frame.plotHeight >= 1 ? [frame.plotTop + frame.plotHeight] : []),
    ...layer.paneRegions().map((region) => region.bottom),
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
export function drawSyncedCrosshair(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: SyncedCrosshair): void {
  if (!layer.chartSettings.showCrosshair) return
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
    ctx.fillText(formatPrice(point.price as number, layer.pricePrecision), frame.plotWidth + 6, center)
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
