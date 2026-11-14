// The chart grid: rows of fine dots rather than solid lines, a quiet guide
// behind the candles. The price chart (ChartSurface) and indicator panes both
// draw it through here, so they always match.

/** Each dot's size and the step from one dot to the next (CSS px). A dot is
 *  one CSS pixel on whole pixels, so it's crisp: a single pixel at 1×, an
 *  exact 2×2 block on a Retina screen. */
export const GRID_DOT = 1
export const GRID_STEP = 6

/** A grid's lines: dots ('dotted', the default), or solid or dashed lines (chart settings). */
export type GridStyle = 'solid' | 'dashed' | 'dotted'

/** Horizontal grid lines at each y, from left to right. */
export function drawGridRows(ctx: CanvasRenderingContext2D, color: string, ys: Iterable<number>, left: number, right: number, style: GridStyle = 'dotted'): void {
  if (style !== 'dotted') {
    lines(ctx, color, style, (line) => {
      for (const y of ys) line(left, Math.round(y) + 0.5, right, Math.round(y) + 0.5)
    })
    return
  }
  dots(ctx, color, (dot) => {
    for (const y of ys) {
      for (let x = left + GRID_STEP / 2; x < right; x += GRID_STEP) dot(x, y)
    }
  })
}

/** Vertical grid lines at each x, from top to bottom. */
export function drawGridColumns(ctx: CanvasRenderingContext2D, color: string, xs: Iterable<number>, top: number, bottom: number, style: GridStyle = 'dotted'): void {
  if (style !== 'dotted') {
    lines(ctx, color, style, (line) => {
      for (const x of xs) line(Math.round(x) + 0.5, top, Math.round(x) + 0.5, bottom)
    })
    return
  }
  dots(ctx, color, (dot) => {
    for (const x of xs) {
      for (let y = top + GRID_STEP / 2; y < bottom; y += GRID_STEP) dot(x, y)
    }
  })
}

/** 1px lines, solid or dashed, stroked in one go. */
function lines(ctx: CanvasRenderingContext2D, color: string, style: 'solid' | 'dashed', place: (line: (x1: number, y1: number, x2: number, y2: number) => void) => void): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.setLineDash(style === 'dashed' ? [4, 4] : [])
  ctx.beginPath()
  place((x1, y1, x2, y2) => {
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
  })
  ctx.stroke()
  ctx.restore()
}

/** Fills the dots `place` asks for in one go, each snapped to whole pixels.
 *  Every line's first dot sits half a step in, so the dots of every row share
 *  columns (and those of every column share rows). */
function dots(ctx: CanvasRenderingContext2D, color: string, place: (dot: (x: number, y: number) => void) => void): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  place((x, y) => ctx.rect(Math.round(x), Math.round(y), GRID_DOT, GRID_DOT))
  ctx.fill()
  ctx.restore()
}
