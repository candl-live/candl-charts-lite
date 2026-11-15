import { ensureContrast } from '../../chart/contrast'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing, DrawingPoint } from '../types'
import { roundedRect } from './shared'

// What the tools that read the candles share: a per-drawing cache for their
// maths (render runs every frame, and a chart can hold 50,000 candles) and
// the one-line tags they print.

/** What the candles look like to a cache: their count and the newest's time and close. */
export function candlesKey(candles: readonly Candle[]): string {
  const last = candles[candles.length - 1]
  return last ? `${candles.length}:${last.time}:${last.close}` : '0'
}

export function pointKey(point: DrawingPoint): string {
  return `${point.time},${point.price}`
}

/** Results kept per drawing: windows on one instrument share its drawings, each with its own candles. */
const ENTRIES_PER_DRAWING = 4

/**
 * Cached results per drawing, recomputed only for a key not seen lately. Keys
 * hold the drawing's points and candlesKey(), so a drag or a new or ticking
 * candle recomputes and nothing else does. A hit returns the very same object.
 */
export class DrawingCache<T> {
  private readonly entries = new WeakMap<Drawing, Array<{ key: string; value: T }>>()

  get(drawing: Drawing, key: string, compute: () => T): T {
    let recent = this.entries.get(drawing)
    if (!recent) {
      recent = []
      this.entries.set(drawing, recent)
    }
    const index = recent.findIndex((entry) => entry.key === key)
    if (index >= 0) {
      const [entry] = recent.splice(index, 1)
      recent.unshift(entry)
      return entry.value
    }
    const value = compute()
    recent.unshift({ key, value })
    recent.length = Math.min(recent.length, ENTRIES_PER_DRAWING)
    return value
  }
}

export type TagAlign = 'left' | 'center' | 'right'

/**
 * A one-line tag in the Measure chip's style (white text on an opaque chip of
 * `color`), its middle at `y`; `x` is its left edge, centre or right edge.
 * Kept inside the plot.
 */
export function drawTag(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  x: number,
  y: number,
  text: string,
  color: string,
  align: TagAlign = 'left',
): void {
  ctx.font = '400 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  const width = Math.ceil(ctx.measureText(text).width) + 12
  const height = 20
  const wanted = align === 'left' ? x : align === 'right' ? x - width : x - width / 2
  const left = Math.max(4, Math.min(wanted, frame.plotWidth - width - 4))
  const top = Math.max(4, Math.min(y - height / 2, frame.plotHeight - height - 4))
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.fillStyle = ensureContrast(color, '#ffffff')
  roundedRect(ctx, left, top, width, height, 4)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + width / 2, top + height / 2)
}
