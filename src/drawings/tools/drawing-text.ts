import type { DrawingTextFields, TextHAlign, TextVAlign } from '../types'
import { annotationFont, lineHeightFor } from './annotation-shared'
import { DEFAULT_TEXT_SIZE } from './settings-kit'

// The text a line or shape carries (DrawingTextFields, its settings dialog's
// Text tab): along a line, or inside a box. Nothing is drawn until it has
// text, so a drawing that never had any renders as it always did.

/** Gap between text and the line or box edge, px. */
const TEXT_GAP = 4

interface TextOwner extends DrawingTextFields {
  lineColor: string
}

function linesOf(drawing: TextOwner): string[] | null {
  const text = typeof drawing.text === 'string' ? drawing.text : ''
  return text.trim() === '' ? null : text.split('\n')
}

function fontOf(drawing: TextOwner): { font: string; lineHeight: number } {
  const fontSize = typeof drawing.fontSize === 'number' && Number.isFinite(drawing.fontSize) ? drawing.fontSize : DEFAULT_TEXT_SIZE
  return {
    font: annotationFont({ fontSize, bold: drawing.bold === true, italic: drawing.italic === true }),
    lineHeight: lineHeightFor(fontSize),
  }
}

/**
 * Text along the segment (x1, y1)–(x2, y2), turned to read along it: at its
 * left end, middle or right end, and above it, on it or below it.
 */
export function drawLineText(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, x2: number, y2: number,
  drawing: TextOwner,
  defaults: { vertical: TextVAlign; horizontal: TextHAlign } = { vertical: 'top', horizontal: 'center' },
): void {
  const lines = linesOf(drawing)
  if (!lines) return
  // Read left to right whichever way the line was drawn.
  if (x2 < x1) [x1, y1, x2, y2] = [x2, y2, x1, y1]
  const horizontal = drawing.textAlignH ?? defaults.horizontal
  const vertical = drawing.textAlignV ?? defaults.vertical
  const length = Math.hypot(x2 - x1, y2 - y1)
  const { font, lineHeight } = fontOf(drawing)
  ctx.save()
  ctx.translate(x1, y1)
  ctx.rotate(Math.atan2(y2 - y1, x2 - x1))
  ctx.font = font
  ctx.fillStyle = drawing.textColor ?? drawing.lineColor
  ctx.textAlign = horizontal
  ctx.textBaseline = 'middle'
  const x = horizontal === 'left' ? TEXT_GAP : horizontal === 'right' ? length - TEXT_GAP : length / 2
  const height = lines.length * lineHeight
  const top = vertical === 'top' ? -TEXT_GAP - height : vertical === 'bottom' ? TEXT_GAP : -height / 2
  lines.forEach((line, index) => ctx.fillText(line, x, top + lineHeight * (index + 0.5)))
  ctx.restore()
}

/** Text inside the box at (x, y) of `width` × `height`, aligned within it. */
export function drawBoxText(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  drawing: TextOwner,
  defaults: { vertical: TextVAlign; horizontal: TextHAlign } = { vertical: 'middle', horizontal: 'center' },
): void {
  const lines = linesOf(drawing)
  if (!lines) return
  const horizontal = drawing.textAlignH ?? defaults.horizontal
  const vertical = drawing.textAlignV ?? defaults.vertical
  const { font, lineHeight } = fontOf(drawing)
  ctx.save()
  ctx.font = font
  ctx.fillStyle = drawing.textColor ?? drawing.lineColor
  ctx.textAlign = horizontal
  ctx.textBaseline = 'middle'
  const x = horizontal === 'left' ? box.x + TEXT_GAP : horizontal === 'right' ? box.x + box.width - TEXT_GAP : box.x + box.width / 2
  const height = lines.length * lineHeight
  const top = vertical === 'top' ? box.y + TEXT_GAP : vertical === 'bottom' ? box.y + box.height - TEXT_GAP - height : box.y + (box.height - height) / 2
  lines.forEach((line, index) => ctx.fillText(line, x, top + lineHeight * (index + 0.5)))
  ctx.restore()
}
