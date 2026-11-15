import { drawHarmonic } from './harmonic-shared'
import { createPatternTool, legRatio } from './patterns-shared'

/** X-A-B-C-D harmonic: each leg as a ratio of the one before (AB/XA, BC/AB, CD/BC). */
export const xabcdPatternTool = createPatternTool({
  kind: 'xabcd-pattern',
  label: 'XABCD Pattern',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="3.5,19.5 8,5.5 12,13.5"/><polygon points="12,13.5 16,7.5 20.5,19.5"/></g><g opacity="0.6"><path d="M3.5 19.5L12 13.5M12 13.5L20.5 19.5"/></g><path d="M3.5 19.5L8 5.5 12 13.5 16 7.5 20.5 19.5"/>',
  render(ctx, _frame, drawing, pts) {
    drawHarmonic(ctx, drawing, pts, [
      legRatio(drawing.points, [1, 2], [0, 1]),
      legRatio(drawing.points, [2, 3], [1, 2]),
      legRatio(drawing.points, [3, 4], [2, 3]),
    ])
  },
})
