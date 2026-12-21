import type { IndicatorBox, IndicatorLabel, IndicatorLine, IndicatorMarker, IndicatorShapes, IndicatorTable, IndicatorTableCell, MarkerShape, TablePosition, TextSize } from '../types'
import { isColor as isStrictColor } from '../../core/color'

/**
 * Caps per script. They're well above 500 lines/labels/boxes because
 * Zig Zag and the pattern engine over 50k bars need that many, and they apply
 * the same to originals, edits and copies.
 */
export const SHAPE_CAPS = { markers: 5000, lines: 2000, labels: 1000, boxes: 500, tables: 9 } as const

/** A table's size: rows, columns and cells. */
export const TABLE_CAPS = { rows: 60, columns: 10, cells: 300 } as const

const TEXT_SIZES: readonly TextSize[] = ['tiny', 'small', 'normal', 'large', 'huge']
const TABLE_POSITIONS: readonly TablePosition[] = [
  'top_left', 'top_center', 'top_right', 'middle_left', 'middle_center', 'middle_right', 'bottom_left', 'bottom_center', 'bottom_right',
]

/** A text size a script named, or nothing (the default). */
function textSize(value: unknown): { textSize?: TextSize } {
  return TEXT_SIZES.includes(value as TextSize) && value !== 'normal' ? { textSize: value as TextSize } : {}
}

const MARKER_SHAPES: readonly MarkerShape[] = ['triangleUp', 'triangleDown', 'arrowUp', 'arrowDown', 'circle', 'cross', 'diamond', 'square', 'labelUp', 'labelDown', 'flag', 'char']
/** Bar indices may run this far past the last candle (projections) or before the first. */
const INDEX_SLACK = 500

type Raw = Record<string, unknown>

/** Validates the shapes a script (or a worker for one) returned. */
export function validateShapes(raw: unknown, length: number): IndicatorShapes | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Raw
  const list = (key: keyof typeof SHAPE_CAPS): Raw[] => {
    const value = record[key]
    if (value === undefined) return []
    if (!Array.isArray(value)) throw new Error(`Shapes "${key}" must be a list.`)
    if (value.length > SHAPE_CAPS[key]) throw new Error(`A script can draw at most ${SHAPE_CAPS[key]} ${key}.`)
    return value.map((entry) => (entry && typeof entry === 'object' ? entry as Raw : {}))
  }
  const index = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= -INDEX_SLACK && value <= length - 1 + INDEX_SLACK ? Math.round(value) : null
  const price = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
  const text = (value: unknown, max = 200): string | undefined => (typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined)

  const markers = list('markers').flatMap((m): IndicatorMarker[] => {
    const i = index(m.index)
    if (i === null) return []
    const position = m.position === 'below' || m.position === 'price' ? m.position : 'above'
    const p = price(m.price)
    if (position === 'price' && p === null) return []
    return [{
      index: i,
      position,
      ...(p !== null ? { price: p } : {}),
      shape: MARKER_SHAPES.includes(m.shape as MarkerShape) ? m.shape as MarkerShape : position === 'below' ? 'triangleUp' : 'triangleDown',
      color: color(m.color, '#2962FF'),
      ...(text(m.text, 40) ? { text: text(m.text, 40) } : {}),
      ...(isColor(m.textColor) ? { textColor: m.textColor } : {}),
      ...(m.tip === true && position === 'price' ? { tip: true } : {}),
      // plotchar's character: one or two of them (an emoji is one).
      ...(m.shape === 'char' ? { char: typeof m.char === 'string' && m.char ? Array.from(m.char).slice(0, 2).join('') : '●' } : {}),
      ...textSize(m.textSize),
    }]
  })
  const lines = list('lines').flatMap((l): IndicatorLine[] => {
    const i1 = index(l.i1), i2 = index(l.i2), p1 = price(l.p1), p2 = price(l.p2)
    if (i1 === null || i2 === null || p1 === null || p2 === null) return []
    return [{
      i1, p1, i2, p2,
      color: color(l.color, '#2962FF'),
      width: clamp(l.width, 0.5, 6, 1),
      dash: l.dash === 'dashed' || l.dash === 'dotted' ? l.dash : 'solid',
      extend: l.extend === 'left' || l.extend === 'right' || l.extend === 'both' ? l.extend : 'none',
    }]
  })
  const labels = list('labels').flatMap((l): IndicatorLabel[] => {
    const i = index(l.index), p = price(l.price), t = text(l.text)
    if (i === null || p === null || t === undefined) return []
    return [{
      index: i, price: p, text: t,
      color: color(l.color, '#2962FF'),
      textColor: color(l.textColor, '#ffffff'),
      anchor: l.anchor === 'below' || l.anchor === 'center' || l.anchor === 'left' || l.anchor === 'right' ? l.anchor : 'above',
      ...textSize(l.textSize),
    }]
  })
  const boxes = list('boxes').flatMap((b): IndicatorBox[] => {
    const i1 = index(b.i1), i2 = index(b.i2), p1 = price(b.p1), p2 = price(b.p2)
    if (i1 === null || i2 === null || p1 === null || p2 === null) return []
    return [{
      i1, p1, i2, p2,
      ...(isColor(b.border) ? { border: b.border } : {}),
      ...(isColor(b.fill) ? { fill: b.fill } : {}),
      fillOpacity: clamp(b.fillOpacity, 0, 1, 0.15),
      ...(text(b.text, 80) ? { text: text(b.text, 80) } : {}),
      ...(isColor(b.textColor) ? { textColor: b.textColor } : {}),
      ...textSize(b.textSize),
      ...(b.textAlign === 'center' || b.textAlign === 'right' ? { textAlign: b.textAlign } : {}),
      ...(b.textValign === 'middle' || b.textValign === 'bottom' ? { textValign: b.textValign } : {}),
    }]
  })
  const tables = list('tables').flatMap((t): IndicatorTable[] => {
    const rows = validateRows(t.rows)
    if (rows.length === 0) return []
    return [{
      position: TABLE_POSITIONS.includes(t.position as TablePosition) ? t.position as TablePosition : 'top_right',
      rows,
      ...(isColor(t.bg) ? { bg: t.bg } : {}),
      ...(isColor(t.border) ? { border: t.border } : {}),
      ...(isColor(t.textColor) ? { textColor: t.textColor } : {}),
      textSize: TEXT_SIZES.includes(t.textSize as TextSize) ? t.textSize as TextSize : 'normal',
    }]
  })
  if (markers.length + lines.length + labels.length + boxes.length + tables.length === 0) return undefined
  return { markers, lines, labels, boxes, ...(tables.length > 0 ? { tables } : {}) }
}

/** A table's rows: each a list of cells, a cell a text or `{ text, textColor, bg, span, align }`. */
function validateRows(value: unknown): IndicatorTableCell[][] {
  if (!Array.isArray(value)) throw new Error('table() needs `rows`: a list of rows, each a list of cells.')
  if (value.length > TABLE_CAPS.rows) throw new Error(`A table can have at most ${TABLE_CAPS.rows} rows.`)
  let cells = 0
  const rows = value.map((row): IndicatorTableCell[] => {
    if (!Array.isArray(row)) throw new Error('Each row of a table must be a list of cells.')
    if (row.length > TABLE_CAPS.columns) throw new Error(`A table row can have at most ${TABLE_CAPS.columns} cells.`)
    cells += row.length
    return row.map((entry): IndicatorTableCell => {
      const cell = (entry && typeof entry === 'object' ? entry : { text: entry }) as Raw
      const span = typeof cell.span === 'number' && Number.isFinite(cell.span) ? Math.round(Math.max(1, Math.min(TABLE_CAPS.columns, cell.span))) : 1
      return {
        text: typeof cell.text === 'string' ? cell.text.slice(0, 80) : typeof cell.text === 'number' && Number.isFinite(cell.text) ? String(cell.text) : '',
        ...(isColor(cell.textColor) ? { textColor: cell.textColor } : {}),
        ...(isColor(cell.bg) ? { bg: cell.bg } : {}),
        span,
        align: cell.align === 'center' || cell.align === 'right' ? cell.align : 'left',
      }
    })
  })
  if (cells > TABLE_CAPS.cells) throw new Error(`A table can have at most ${TABLE_CAPS.cells} cells.`)
  return rows.filter((row) => row.length > 0)
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

/** Same rule as validate.ts: the one colour check (core/color.ts). */
export function isColor(value: unknown): value is string {
  return isStrictColor(value)
}

function color(value: unknown, fallback: string): string {
  return isColor(value) ? value : fallback
}
