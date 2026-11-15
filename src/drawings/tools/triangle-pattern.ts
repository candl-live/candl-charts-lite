import type { ChartPatternDrawing } from '../types'
import { drawSegment } from './shared'
import { createPatternTool, drawVertexLabels, fillPolygon, patternLabelStyle, type Pt } from './patterns-shared'

// The chart-pattern triangle (not the Elliott one): points 0 and 2 make one
// trendline, 1 and 3 the other, placed alternately as price swings between them.

/** Where lines p→q and r→s meet, as fractions along each; null when parallel. */
function intersection(p: Pt, q: Pt, r: Pt, s: Pt): { point: Pt; t: number; u: number } | null {
  const d1 = { x: q.x - p.x, y: q.y - p.y }
  const d2 = { x: s.x - r.x, y: s.y - r.y }
  const denominator = d1.x * d2.y - d1.y * d2.x
  if (Math.abs(denominator) < 1e-9) return null
  const t = ((r.x - p.x) * d2.y - (r.y - p.y) * d2.x) / denominator
  const u = ((r.x - p.x) * d1.y - (r.y - p.y) * d1.x) / denominator
  return { point: { x: p.x + d1.x * t, y: p.y + d1.y * t }, t, u }
}

/**
 * The two trendlines. Converging lines run on to their apex; lines that
 * meet behind the pattern (or never) end at their last points.
 */
export function triangleLines(pts: readonly Pt[]): [Pt, Pt][] {
  // While placing: the swings so far, and the first trendline once it has both ends.
  if (pts.length < 2) return []
  if (pts.length === 2) return [[pts[0], pts[1]]]
  if (pts.length === 3) return [[pts[0], pts[2]], [pts[0], pts[1]], [pts[1], pts[2]]]
  const apex = intersection(pts[0], pts[2], pts[1], pts[3])
  const ahead = apex !== null && apex.t >= 1 && apex.u >= 1
  return [
    [pts[0], ahead ? apex.point : pts[2]],
    [pts[1], ahead ? apex.point : pts[3]],
  ]
}

function fillBody(ctx: CanvasRenderingContext2D, drawing: ChartPatternDrawing, lines: [Pt, Pt][]): void {
  if (lines.length < 2 || drawing.points.length < 4) return
  const [upper, lower] = lines
  fillPolygon(ctx, [upper[0], upper[1], lower[1], lower[0]], drawing)
}

export const trianglePatternTool = createPatternTool({
  kind: 'triangle-pattern',
  label: 'Triangle Pattern',
  icon: '<g opacity="0.6"><path d="M5 6.5L8 17.5 11.5 8.5 14.5 15 17.5 10.5"/></g><path d="M3.5 5.5L20.5 10.5M3.5 19.5L20.5 13.5"/>',
  render(ctx, _frame, drawing, pts) {
    const lines = triangleLines(pts)
    fillBody(ctx, drawing, lines)
    for (const [from, to] of lines) drawSegment(ctx, from.x, from.y, to.x, to.y)
    drawVertexLabels(ctx, pts, ['A', 'B', 'C', 'D'], patternLabelStyle(drawing))
  },
  segments: triangleLines,
})
