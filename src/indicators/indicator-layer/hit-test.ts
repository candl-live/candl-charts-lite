import type { PriceScale } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import { isColorsOnly, type IndicatorOutput } from '../types'
import { valid } from './render'

/** Whether `output`'s plot passes within `radius` px of (x, y) around bar `index`. */
export function plotNear(output: IndicatorOutput, index: number, x: number, y: number, frame: SurfaceFrame, scale: PriceScale, radius: number): boolean {
  const style = output.style ?? 'line'
  if (style === 'fill' || isColorsOnly(style)) return false
  const at = (i: number): { x: number; y: number } | null => {
    const value = output.values[i]
    return valid(value) ? { x: frame.ts.centerX(i), y: scale.priceToY(value) } : null
  }
  const here = at(index)
  if (style === 'histogram' || style === 'columns') {
    if (!here) return false
    const zero = scale.priceToY(0)
    const halfWidth = Math.max(2, frame.ts.barSpacing() * 0.4)
    return Math.abs(x - here.x) <= halfWidth && y >= Math.min(zero, here.y) - radius && y <= Math.max(zero, here.y) + radius
  }
  if (!here) return false
  if (Math.hypot(x - here.x, y - here.y) <= radius) return true
  // Along the segments either side, so a steep line is easy to hit too.
  return [at(index - 1), at(index + 1)].some((other) => other !== null && segmentDistance(x, y, here, other) <= radius)
}

export function segmentDistance(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length))
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy))
}
