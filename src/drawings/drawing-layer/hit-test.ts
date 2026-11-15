// Which drawing or handle is under the pointer, and which pane a point is in.
import { PickBuffer } from '../pick-buffer'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing } from '../types'
import { toolForDrawing } from '../tools'
import type { ToolHandle } from '../tools/types'
import type { DrawingLayer } from './index'
import type { HandleHit } from './model'
import { inMain } from './drawing-utils'

/** The drawing at canvas (x, y), if any, locked or not (a right-click picks it). */
export function drawingAt(layer: DrawingLayer, x: number, canvasY: number): string | null {
  layer.enterMain()
  const pane = layer.paneAtY(canvasY)
  if (pane === null || !layer.enterPane(pane)) return null
  // Its handles count too: an anchor at the line's end is part of it.
  const drawing = layer.hitDrawing(x, canvasY - layer.activeTop) ?? layer.hitHandle(x, canvasY - layer.activeTop, 8)?.drawing ?? null
  layer.enterMain()
  return drawing?.id ?? null
}

/** The unlocked drawing with text at canvas (x, y), if any (a double-click edits it). */
export function textDrawingAt(layer: DrawingLayer, x: number, canvasY: number): string | null {
  layer.enterMain()
  const pane = layer.paneAtY(canvasY)
  if (pane === null || !layer.enterPane(pane)) return null
  const drawing = layer.hitDrawing(x, canvasY - layer.activeTop)
  layer.enterMain()
  return drawing && !drawing.locked && toolForDrawing(drawing).text ? drawing.id : null
}

export function regionFrame(layer: DrawingLayer, pane: string | undefined): { frame: SurfaceFrame; top: number } | null {
  const base = layer.baseFrame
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
  const region = layer.paneRegions().find((entry) => entry.id === pane)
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
export function paneAtY(layer: DrawingLayer, y: number): string | undefined | null {
  const base = layer.baseFrame
  if (!base) return null
  if (inMain(base, y)) return undefined
  return layer.paneRegions().find((entry) => y > entry.top && y <= entry.bottom)?.id ?? null
}

/** Works in `pane` from here on: its frame, its drawings, its rows. False
 *  when it isn't on screen. */
export function enterPane(layer: DrawingLayer, pane: string | undefined): boolean {
  const region = layer.regionFrame(pane)
  if (!region) return false
  layer.frame = region.frame
  layer.activePane = pane
  layer.activeTop = region.top
  return true
}

/** Back to the whole chart, for what isn't any one pane's (the crosshair, the OHLC line). */
export function enterMain(layer: DrawingLayer): void {
  layer.frame = layer.baseFrame
  layer.activePane = undefined
  layer.activeTop = 0
}

/** Enters the pane the current press started in. If it's gone (its
 *  indicator was removed mid-gesture), the gesture is dropped. */
export function enterGesturePane(layer: DrawingLayer): boolean {
  if (layer.enterPane(layer.gesturePane)) return true
  layer.enterMain()
  layer.pointerCancel()
  return false
}

export function handlesFor(layer: DrawingLayer, drawing: Drawing, frame: SurfaceFrame): ToolHandle[] {
  return toolForDrawing(drawing).handles(drawing, frame, { candles: layer.getCandles() })
}

export function hitHandle(layer: DrawingLayer, x: number, y: number, radius: number): HandleHit | null {
  const frame = layer.frame
  const drawing = layer.getSelected()
  if (!frame || !drawing || !layer.inActivePane(drawing) || !layer.isVisibleNow(drawing)) return null
  for (const handle of layer.handlesFor(drawing, frame)) {
    if (Math.hypot(handle.x - x, handle.y - y) <= radius) return { drawing, role: handle.role }
  }
  return null
}

/** The drawing under (x, y) in the active pane: the one painted there
 *  (pick-buffer.ts), or where there's no canvas, the one whose hit test says so. */
export function hitDrawing(layer: DrawingLayer, x: number, y: number): Drawing | null {
  const frame = layer.frame
  if (!frame) return null
  const picked = layer.pickDrawing(frame, x, y)
  if (picked !== undefined) return picked
  const data = { candles: layer.getCandles() }
  for (let index = layer.drawings.length - 1; index >= 0; index -= 1) {
    const drawing = layer.drawings[index]
    if (!layer.inActivePane(drawing) || !layer.isVisibleNow(drawing)) continue
    if (toolForDrawing(drawing).hitTest(drawing, frame, x, y, data)) return drawing
  }
  return null
}

/** The drawing painted at (x, y) in the active pane; undefined where
 *  there's no canvas to paint them on. */
export function pickDrawing(layer: DrawingLayer, frame: SurfaceFrame, x: number, y: number, linesOnly = false): Drawing | null | undefined {
  if (!layer.picks) return undefined
  const pane = layer.activePane
  let buffer = layer.picks.get(pane ?? '')
  if (!buffer) {
    const created = PickBuffer.create()
    if (!created) {
      layer.picks = null
      return undefined
    }
    buffer = created
    layer.picks.set(pane ?? '', buffer)
  }
  const drawings = layer.drawings.filter((drawing) => layer.inActivePane(drawing) && layer.isVisibleNow(drawing))
  buffer.reset(layer.pickKey(frame, drawings), frame.plotWidth, frame.plotHeight, (paint) => {
    for (const drawing of drawings) paint(drawing.id, (ctx) => layer.drawDrawing(ctx, frame, drawing, true))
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
export function onFillOnly(layer: DrawingLayer, drawing: Drawing, x: number, y: number): boolean {
  const frame = layer.frame
  if (!frame) return false
  const byLine = layer.pickDrawing(frame, x, y, true)
  return byLine !== undefined && byLine?.id !== drawing.id
}

/** Everything the pane's paint depends on: the same key, the same picture. */
export function pickKey(layer: DrawingLayer, frame: SurfaceFrame, drawings: readonly Drawing[]): string {
  const candles = layer.getCandles()
  // The middle price tells a log scale from a linear one over the same range;
  // the last candle moves the tools drawn from the data (VWAP, volume…).
  return JSON.stringify([
    frame.plotWidth, frame.plotHeight, frame.ts.view, frame.yToPrice(0), frame.yToPrice(frame.plotHeight / 2), frame.yToPrice(frame.plotHeight),
    layer.selectedId, [...layer.extraSelectedIds], layer.labelPrecision(), candles.length, candles[candles.length - 1], drawings,
  ])
}
