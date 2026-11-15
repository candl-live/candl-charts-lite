import type { ChartPatternDrawing } from '../types'
import { drawLegRatio, drawVertexLabels, fillTriangle, patternLabelStyle, strokePolyline, type Pt } from './patterns-shared'

/**
 * The five-point harmonics (XABCD, Cypher): the X-A-B and B-C-D triangles
 * shaded, the legs drawn, X/A/B/C/D labelled, and one ratio on each of the
 * A-B, B-C and C-D legs (`ratios`, in that order; null leaves a leg bare).
 */
export function drawHarmonic(
  ctx: CanvasRenderingContext2D,
  drawing: ChartPatternDrawing,
  pts: readonly Pt[],
  ratios: readonly [number | null, number | null, number | null],
): void {
  fillTriangle(ctx, pts, [0, 1, 2], drawing)
  fillTriangle(ctx, pts, [2, 3, 4], drawing)
  strokePolyline(ctx, pts)
  const label = patternLabelStyle(drawing)
  drawVertexLabels(ctx, pts, ['X', 'A', 'B', 'C', 'D'], label)
  ratios.forEach((ratio, index) => drawLegRatio(ctx, pts, index + 1, index + 2, ratio, label))
}
