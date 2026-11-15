import { createPatternTool, drawLegRatio, drawVertexLabels, legRatio, patternLabelStyle, strokePolyline } from './patterns-shared'

// Seven points: the origin, drive 1, retracement A, drive 2, retracement B,
// drive 3, and the reversal after it.

/**
 * Each retracement as a ratio of the drive before it (A: 0.618 ideally), and
 * each later drive as a ratio of the retracement before it (1.272–1.618).
 */
export const threeDrivesTool = createPatternTool({
  kind: 'three-drives',
  label: 'Three Drives Pattern',
  icon: '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M7.5 13.5L19.5 4.5"/></g><path d="M4.5 19.5L7.5 13.5 10 16.5 13.5 9 16 12 19.5 4.5"/>',
  render(ctx, _frame, drawing, pts) {
    strokePolyline(ctx, pts)
    const label = patternLabelStyle(drawing)
    drawVertexLabels(ctx, pts, ['', '1', 'A', '2', 'B', '3', ''], label)
    for (let leg = 1; leg <= 4; leg += 1) {
      drawLegRatio(ctx, pts, leg, leg + 1, legRatio(drawing.points, [leg, leg + 1], [leg - 1, leg]), label)
    }
  },
})
