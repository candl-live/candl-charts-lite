import { drawHarmonic } from './harmonic-shared'
import { createPatternTool, legRatio } from './patterns-shared'

/**
 * The Cypher harmonic: B retraces XA (AB/XA, ideally 0.382–0.618), C extends
 * past A (XC/XA, 1.272–1.414) and D retraces XC (CD/XC, 0.786). The ratios
 * sit on the A-B, B-C and C-D legs.
 */
export const cypherPatternTool = createPatternTool({
  kind: 'cypher-pattern',
  label: 'Cypher Pattern',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="3.5,19.5 8,10.5 12,15.5"/><polygon points="12,15.5 16,4.5 20.5,14.5"/></g><g opacity="0.6"><path d="M3.5 19.5L12 15.5M12 15.5L20.5 14.5"/></g><path d="M3.5 19.5L8 10.5 12 15.5 16 4.5 20.5 14.5"/>',
  render(ctx, _frame, drawing, pts) {
    drawHarmonic(ctx, drawing, pts, [
      legRatio(drawing.points, [1, 2], [0, 1]),
      legRatio(drawing.points, [0, 3], [0, 1]),
      legRatio(drawing.points, [3, 4], [0, 3]),
    ])
  },
})
