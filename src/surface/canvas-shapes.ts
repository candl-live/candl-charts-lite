import type { SurfaceFrame } from './types'

// Small canvas and slot helpers the core layers and the drawing tools both use.

/** A rectangle with rounded corners, as a path (filled or stroked by the caller). */
export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

const DAY_MS = 86_400_000

/**
 * The candle slot under `x`, the same one the OHLC legend reads: its open time
 * and the x of its centre. Past either end of the data the slots go on at the
 * bar interval, and on a monthly chart by whole calendar months, since monthly
 * candles open on the 1st.
 */
export function slotAt(frame: SurfaceFrame, x: number): { time: number; x: number } {
  const ts = frame.ts
  const index = Math.round(ts.xToIndex(x) - 0.5)
  const last = ts.count - 1
  let time = ts.indexToTime(index)
  if (ts.count > 0 && (index < 0 || index > last)) {
    const edge = new Date(ts.indexToTime(index < 0 ? 0 : last))
    const monthly = ts.intervalMs >= 27 * DAY_MS && edge.getUTCDate() === 1
      && edge.getUTCHours() === 0 && edge.getUTCMinutes() === 0
    if (monthly) time = Date.UTC(edge.getUTCFullYear(), edge.getUTCMonth() + (index < 0 ? index : index - last), 1)
  }
  return { time, x: ts.centerX(index) }
}
