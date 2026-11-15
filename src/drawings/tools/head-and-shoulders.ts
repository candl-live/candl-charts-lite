import type { SurfaceFrame } from '../../surface/types'
import { drawSegment, extendedSegment } from './shared'
import { createPatternTool, drawTag, fillPolygon, patternLabelStyle, polylineSegments, strokePolyline, type Pt } from './patterns-shared'

// Seven points: the left shoulder's start, the left shoulder, the first
// neckline trough, the head, the second trough, the right shoulder and its end.

/** The neckline through the two troughs (points 2 and 4), out to both plot edges. */
export function necklineSegment(pts: readonly Pt[], frame: SurfaceFrame): [Pt, Pt] | null {
  if (pts.length < 5) return null
  const seg = extendedSegment(pts[2].x, pts[2].y, pts[4].x, pts[4].y, true, true, frame.plotWidth)
  return [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }]
}

/** Peaks label above an ordinary pattern, below an inverse one (head under the neckline). */
function peakLabelOffset(pts: readonly Pt[]): number {
  const inverse = pts.length >= 5 && pts[3].y > (pts[2].y + pts[4].y) / 2
  return inverse ? 16 : -16
}

export const headAndShouldersTool = createPatternTool({
  kind: 'head-and-shoulders',
  label: 'Head and Shoulders',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M3.5 15.5H20.5"/></g><path d="M3.5 18.5L6.5 11 9 15.5 12 4.5 15 15.5 17.5 11 20.5 18.5"/>',
  render(ctx, frame, drawing, pts) {
    // Background: the shoulders and head, closed from the last point back to the first.
    fillPolygon(ctx, pts, drawing)
    strokePolyline(ctx, pts)
    const neckline = necklineSegment(pts, frame)
    if (neckline) {
      ctx.save()
      ctx.setLineDash([6, 5])
      drawSegment(ctx, neckline[0].x, neckline[0].y, neckline[1].x, neckline[1].y)
      ctx.restore()
    }
    const offset = peakLabelOffset(pts)
    for (const [index, label] of [[1, 'LS'], [3, 'H'], [5, 'RS']] as const) {
      if (pts[index]) drawTag(ctx, label, pts[index].x, pts[index].y + offset, patternLabelStyle(drawing))
    }
  },
  segments(pts, frame) {
    const neckline = necklineSegment(pts, frame)
    return neckline ? [...polylineSegments(pts), neckline] : polylineSegments(pts)
  },
})
