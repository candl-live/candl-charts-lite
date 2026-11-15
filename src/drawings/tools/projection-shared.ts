import { barBodyWidth, drawCandles } from '../../chart/candles'
import type { PriceScale, TimeScaleView } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint } from '../types'
import { shiftPoint } from './shared'

// The projection tools (forecast, bars pattern, ghost feed): two points a and
// b, and the ghost candles the last two draw.

/** How strongly ghost candles show, relative to the drawing's line. */
export const GHOST_OPACITY = 0.5

/**
 * Paints `ghosts` (candles at any times, on or off the data) with the chart's
 * own candle painter, every one in `color`. The painter walks candles by
 * index, so it gets a view of the ghosts that puts each at its own time.
 */
export function drawGhostCandles(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  ghosts: readonly Candle[],
  color: string,
  opacity: number,
): void {
  if (ghosts.length === 0) return
  const view = {
    barSpacing: () => frame.ts.barSpacing(),
    centerX: (index: number) => frame.timeToX(ghosts[index].time),
  } as unknown as TimeScaleView
  const scale = { priceToY: (price: number) => frame.priceToY(price) } as unknown as PriceScale
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.setLineDash([])
  drawCandles(ctx, ghosts as Candle[], 0, ghosts.length - 1, view, scale, frame.colors, () => color)
  ctx.restore()
}

/** The box a and b span on screen. */
export function screenBox(frame: SurfaceFrame, a: DrawingPoint, b: DrawingPoint) {
  const ax = frame.timeToX(a.time)
  const bx = frame.timeToX(b.time)
  const ay = frame.priceToY(a.price)
  const by = frame.priceToY(b.price)
  return { left: Math.min(ax, bx), right: Math.max(ax, bx), top: Math.min(ay, by), bottom: Math.max(ay, by) }
}

/** Whether (x, y) is inside `box`, grown by `margin`. */
export function inBox(box: { left: number; right: number; top: number; bottom: number }, x: number, y: number, margin: number): boolean {
  return x >= box.left - margin && x <= box.right + margin && y >= box.top - margin && y <= box.bottom + margin
}

/** The screen box round some candles, high to low. */
export function candlesBox(frame: SurfaceFrame, candles: readonly Candle[]) {
  const xs = candles.map((candle) => frame.timeToX(candle.time))
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: frame.priceToY(Math.max(...candles.map((candle) => candle.high))),
    bottom: frame.priceToY(Math.min(...candles.map((candle) => candle.low))),
  }
}

/** Whole bars between two times at the chart's interval. */
export function barsBetween(from: number, to: number, intervalMs: number): number {
  return intervalMs > 0 ? Math.round(Math.abs(to - from) / intervalMs) : 0
}

/** Translates a and b from `original`. */
export function moveAB<D extends { a: DrawingPoint; b: DrawingPoint }>(drawing: D, original: D, deltaTime: number, deltaPrice: number): void {
  drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
  drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
}

/** Ghost candles' colours by direction, and whether borders and wicks draw. */
export interface GhostCandleStyle {
  upColor: string
  downColor: string
  drawBorder: boolean
  borderUpColor: string
  borderDownColor: string
  drawWick: boolean
  wickUpColor: string
  wickDownColor: string
}

/**
 * Paints `ghosts` as candles in `style` (the chart painter's geometry: the
 * same body width and centred 1px wick), each part in its direction's colour.
 */
export function drawStyledGhostCandles(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  ghosts: readonly Candle[],
  style: GhostCandleStyle,
  opacity: number,
): void {
  if (ghosts.length === 0) return
  const byWidth = barBodyWidth(frame.ts.barSpacing())
  const bodyW = byWidth % 2 === 0 ? Math.max(1, byWidth - 1) : byWidth
  ctx.save()
  ctx.globalAlpha = opacity
  for (const candle of ghosts) {
    const up = candle.close >= candle.open
    const xc = frame.timeToX(candle.time)
    const bx = Math.round(xc - bodyW / 2)
    const yO = Math.round(frame.priceToY(candle.open))
    const yC = Math.round(frame.priceToY(candle.close))
    const top = Math.min(yO, yC)
    const bodyH = Math.max(1, Math.abs(yC - yO))
    if (style.drawWick) {
      const yH = Math.round(frame.priceToY(candle.high))
      const yL = Math.round(frame.priceToY(candle.low))
      ctx.fillStyle = up ? style.wickUpColor : style.wickDownColor
      ctx.fillRect(bx + ((bodyW - 1) >> 1), yH, 1, Math.max(1, yL - yH))
    }
    const body = up ? style.upColor : style.downColor
    const border = style.drawBorder ? (up ? style.borderUpColor : style.borderDownColor) : body
    if (border === body || bodyW <= 2 || bodyH <= 2) {
      // Too small for an inside (or the border is the body): all border.
      ctx.fillStyle = border
      ctx.fillRect(bx, top, bodyW, bodyH)
    } else {
      // The border's four edges and the body inside them, side by side: laid
      // over one another, a see-through candle would show its edges twice.
      ctx.fillStyle = border
      ctx.fillRect(bx, top, bodyW, 1)
      ctx.fillRect(bx, top + bodyH - 1, bodyW, 1)
      ctx.fillRect(bx, top + 1, 1, bodyH - 2)
      ctx.fillRect(bx + bodyW - 1, top + 1, 1, bodyH - 2)
      ctx.fillStyle = body
      ctx.fillRect(bx + 1, top + 1, bodyW - 2, bodyH - 2)
    }
  }
  ctx.restore()
}

/** A seeded pseudo-random sequence in [-1, 1] (mulberry32): the same seed, the same numbers, every frame. */
export function seededNoise(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1
  }
}

/** A string's 32-bit hash (FNV-1a): a drawing's id as a noise seed. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}
