import { blend, ensureContrast } from '../chart/contrast'
import type { ChartColors } from '../chart/themes'
import { TEXT_PX, textFont } from './text-size'
import type { IndicatorTable, IndicatorTableCell } from './types'

/** Space between a table and the edge of its pane, and inside a cell around its text. */
const MARGIN = 8
const PAD_X = 6
const PAD_Y = 4
/** The CandL logo's place at the price chart's bottom left (its 36px and the 10px it is lifted by): a table there sits above it. */
const LOGO_SPACE = 46

interface Area {
  left: number
  top: number
  width: number
  height: number
  /** The price chart: its bottom left is the CandL logo's, which no table covers. */
  logo?: boolean
}

/**
 * Draws a script's tables (table()) in screen space: each is pinned to its
 * place on the pane and stays there while the chart scrolls and zooms.
 */
export function drawTables(ctx: CanvasRenderingContext2D, tables: readonly IndicatorTable[], area: Area, colors: ChartColors): void {
  if (area.width < 1 || area.height < 1) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(area.left, area.top, area.width, area.height)
  ctx.clip()
  for (const table of tables) drawTable(ctx, table, area, colors)
  ctx.restore()
}

/** Column widths for a table's rows: the widest one-column cell, then wider where a spanning cell needs it. */
export function columnWidths(rows: readonly IndicatorTableCell[][], measure: (text: string) => number): number[] {
  const count = Math.max(0, ...rows.map((row) => row.reduce((sum, cell) => sum + cell.span, 0)))
  const widths = new Array<number>(count).fill(0)
  const spans: Array<{ from: number; span: number; width: number }> = []
  for (const row of rows) {
    let column = 0
    for (const cell of row) {
      const width = measure(cell.text) + PAD_X * 2
      if (cell.span === 1) widths[column] = Math.max(widths[column], width)
      else spans.push({ from: column, span: cell.span, width })
      column += cell.span
    }
  }
  for (const { from, span, width } of spans) {
    const have = widths.slice(from, from + span).reduce((sum, w) => sum + w, 0)
    if (have < width) widths[from + span - 1] += width - have
  }
  return widths
}

/** Where a table of this size sits in the pane for its position. */
export function tableOrigin(position: IndicatorTable['position'], width: number, height: number, area: Area): { x: number; y: number } {
  const [vertical, horizontal] = position.split('_')
  const x = horizontal === 'left' ? area.left + MARGIN
    : horizontal === 'center' ? area.left + (area.width - width) / 2
      : area.left + area.width - width - MARGIN
  const y = vertical === 'top' ? area.top + MARGIN
    : vertical === 'middle' ? area.top + (area.height - height) / 2
      : area.top + area.height - height - MARGIN - (area.logo && horizontal === 'left' ? LOGO_SPACE : 0)
  return { x: Math.round(x), y: Math.round(y) }
}

function drawTable(ctx: CanvasRenderingContext2D, table: IndicatorTable, area: Area, colors: ChartColors): void {
  ctx.font = textFont(table.textSize)
  const widths = columnWidths(table.rows, (text) => ctx.measureText(text).width)
  const rowHeight = TEXT_PX[table.textSize] + PAD_Y * 2
  const width = widths.reduce((sum, w) => sum + w, 0)
  const height = table.rows.length * rowHeight
  const { x, y } = tableOrigin(table.position, width, height, area)
  const tableBg = table.bg ?? colors.overlayTag
  const border = table.border ?? colors.separator
  const columnLeft = (column: number): number => x + widths.slice(0, column).reduce((sum, w) => sum + w, 0)

  ctx.textBaseline = 'middle'
  table.rows.forEach((row, r) => {
    const top = y + r * rowHeight
    let column = 0
    for (const cell of row) {
      const left = columnLeft(column)
      // A row with fewer cells than the table: its last cell takes the rest.
      const last = cell === row[row.length - 1]
      const right = last ? x + width : columnLeft(Math.min(widths.length, column + cell.span))
      const bg = cell.bg ?? tableBg
      ctx.fillStyle = bg
      ctx.fillRect(left, top, right - left, rowHeight)
      if (cell.text) {
        // Colours are the script's choice: shade the text until it reads on its cell.
        ctx.fillStyle = ensureContrast(cell.textColor ?? table.textColor ?? colors.overlayText, blend(bg, colors.bg, 1))
        ctx.textAlign = cell.align
        const tx = cell.align === 'left' ? left + PAD_X : cell.align === 'right' ? right - PAD_X : (left + right) / 2
        ctx.fillText(cell.text, tx, top + rowHeight / 2)
      }
      column += cell.span
    }
  })

  ctx.strokeStyle = border
  ctx.lineWidth = 1
  ctx.setLineDash([])
  ctx.beginPath()
  for (let r = 1; r < table.rows.length; r++) {
    const ry = Math.round(y + r * rowHeight) + 0.5
    ctx.moveTo(x, ry)
    ctx.lineTo(x + width, ry)
  }
  table.rows.forEach((row, r) => {
    let column = 0
    for (let k = 0; k < row.length - 1; k++) {
      column += row[k].span
      const cx = Math.round(columnLeft(column)) + 0.5
      ctx.moveTo(cx, y + r * rowHeight)
      ctx.lineTo(cx, y + (r + 1) * rowHeight)
    }
  })
  ctx.stroke()
  ctx.strokeRect(x + 0.5, y + 0.5, Math.round(width) - 1, Math.round(height) - 1)
}
