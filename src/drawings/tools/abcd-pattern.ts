import { createPatternTool, drawLegRatio, drawVertexLabels, legRatio, patternLabelStyle, strokePolyline } from './patterns-shared'

/** A-B-C-D: BC as a retracement of AB, and CD against AB (AB = CD at 1.000). */
export const abcdPatternTool = createPatternTool({
  kind: 'abcd-pattern',
  label: 'ABCD Pattern',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M5.5 18.5L13.5 14.5M10.5 8.5L18.5 5.5"/></g><path d="M5.5 18.5L10.5 8.5 13.5 14.5 18.5 5.5"/><circle cx="5.5" cy="18.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="13.5" cy="14.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="18.5" cy="5.5" r="1.2" fill="currentColor" stroke="none"/>',
  render(ctx, _frame, drawing, pts) {
    strokePolyline(ctx, pts)
    const label = patternLabelStyle(drawing)
    drawVertexLabels(ctx, pts, ['A', 'B', 'C', 'D'], label)
    drawLegRatio(ctx, pts, 1, 2, legRatio(drawing.points, [1, 2], [0, 1]), label)
    drawLegRatio(ctx, pts, 2, 3, legRatio(drawing.points, [2, 3], [0, 1]), label)
  },
})
