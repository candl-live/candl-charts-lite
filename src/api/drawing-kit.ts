// What the bar over a selected drawing and the drawing settings dialog need from the drawing
// tools: each tool's settings (rows by id) and how to read and write them. It comes with the
// drawing tools' chunk; those parts get it from the chart once the tools have loaded.
import type { DrawingLayer } from '../drawings/drawing-layer'
import { accessibleName } from '../drawings/drawing-names'
import { settingsFor } from '../drawings/drawing-settings'
import { PALETTE } from '../drawings/palette'
import {
  coordinatesFor, FONT_SIZE_OPTIONS, LINE_END_OPTIONS, LINE_STYLE_OPTIONS, LINE_WIDTHS, readRow, TEXT_H_OPTIONS, TEXT_V_OPTIONS, toolbarSpec,
  validateRowValue, valueRows, writeRow,
} from '../drawings/tools/settings-kit'

/** A drawing's settings by row id, as its settings dialog shows them. */
function styleOf(layer: DrawingLayer | null, id: string): Record<string, unknown> | null {
  const drawing = layer?.findDrawing(id)
  if (!drawing) return null
  return Object.fromEntries(valueRows(settingsFor(drawing)).map((row) => [row.id, structuredClone(readRow(drawing, row))]))
}

/** Some of a drawing's settings, by row id, as one step undo takes back; false when the drawing or a value isn't taken. */
function setStyle(layer: DrawingLayer | null, id: string, style: Record<string, unknown>): boolean {
  const drawing = layer?.findDrawing(id)
  if (!layer || !drawing || typeof style !== 'object' || style === null) return false
  const rows = valueRows(settingsFor(drawing))
  const values: Array<[(typeof rows)[number], unknown]> = []
  for (const [key, raw] of Object.entries(style)) {
    const row = rows.find((candidate) => candidate.id === key)
    const value = row ? validateRowValue(row, raw) : undefined
    if (!row || value === undefined) {
      console.warn(`[candl-charts] setDrawingStyle: a ${drawing.kind} drawing has no setting "${key}" that takes that value`)
      return false
    }
    values.push([row, value])
  }
  layer.patchDrawings([id], (target) => {
    for (const [row, value] of values) writeRow(target, row, value)
  })
  return true
}

export const drawingKit = {
  styleOf, setStyle, settingsFor, readRow, writeRow, valueRows, toolbarSpec, coordinatesFor, accessibleName,
  PALETTE, LINE_WIDTHS, LINE_STYLE_OPTIONS, LINE_END_OPTIONS, FONT_SIZE_OPTIONS, TEXT_H_OPTIONS, TEXT_V_OPTIONS,
}
export type DrawingKit = typeof drawingKit
