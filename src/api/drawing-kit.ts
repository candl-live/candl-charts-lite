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

/**
 * A drawing's settings by row id, as its settings dialog shows them; with `points` (its points'
 * time and price, the Coordinates tab) and `visibility` (the intervals it shows on, the Visibility tab).
 */
function styleOf(layer: DrawingLayer | null, id: string): Record<string, unknown> | null {
  const drawing = layer?.findDrawing(id)
  if (!drawing) return null
  const settings = settingsFor(drawing)
  const style: Record<string, unknown> = Object.fromEntries(valueRows(settings).map((row) => [row.id, structuredClone(readRow(drawing, row))]))
  const points = coordinatesFor(settings, drawing)
  if (points) style.points = points.get(drawing)
  style.visibility = structuredClone(drawing.resolutionVisibility ?? everyInterval())
  return style
}

type Point = { time?: number; price?: number }
const BANDS = ['seconds', 'minutes', 'hours', 'days', 'weeks', 'months'] as const
const BAND_MAX = { seconds: 59, minutes: 59, hours: 24, days: 366, weeks: 52, months: 12 }
/** Every interval, as a drawing without its own visibility shows on. */
const everyInterval = () => ({ ticks: true, ranges: true, ...Object.fromEntries(BANDS.map((band) => [band, { on: true, min: 1, max: BAND_MAX[band] }])) })
/** Intervals as the Visibility tab keeps them: ticks and ranges on or off, each kind of interval on or off with a count from min to max. */
function isVisibility(value: unknown): boolean {
  const v = value as Record<string, { on?: unknown; min?: unknown; max?: unknown }> | null
  return !!v && typeof v === 'object' && typeof v.ticks === 'boolean' && typeof v.ranges === 'boolean'
    && BANDS.every((band) => typeof v[band]?.on === 'boolean' && Number.isFinite(v[band].min) && Number.isFinite(v[band].max) && (v[band].min as number) <= (v[band].max as number))
}
const finite = (value: unknown): boolean => value === undefined || (typeof value === 'number' && Number.isFinite(value))

/** Some of a drawing's settings, by row id, as one step undo takes back; false when the drawing or a value isn't taken. */
function setStyle(layer: DrawingLayer | null, id: string, style: Record<string, unknown>): boolean {
  const drawing = layer?.findDrawing(id)
  if (!layer || !drawing || typeof style !== 'object' || style === null) return false
  const settings = settingsFor(drawing)
  const rows = valueRows(settings)
  const values: Array<[(typeof rows)[number], unknown]> = []
  const coordinates = coordinatesFor(settings, drawing)
  const { points, visibility, ...rest } = style as { points?: unknown; visibility?: unknown }
  const pointsOk = points === undefined || (!!coordinates && Array.isArray(points)
    && points.every((point: Point) => typeof point === 'object' && point !== null && finite(point.time) && finite(point.price)))
  if (!pointsOk || (visibility !== undefined && !isVisibility(visibility))) {
    console.warn(`[candl-charts] setDrawingStyle: a ${drawing.kind} drawing doesn't take those ${pointsOk ? 'visibility' : 'points'}`)
    return false
  }
  for (const [key, raw] of Object.entries(rest)) {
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
    if (Array.isArray(points)) (points as Point[]).forEach((point, index) => coordinates?.set(target, index, { ...point }))
    if (visibility) target.resolutionVisibility = structuredClone(visibility as typeof target.resolutionVisibility)
  })
  return true
}

export const drawingKit = {
  styleOf, setStyle, settingsFor, readRow, writeRow, valueRows, toolbarSpec, coordinatesFor, accessibleName,
  PALETTE, LINE_WIDTHS, LINE_STYLE_OPTIONS, LINE_END_OPTIONS, FONT_SIZE_OPTIONS, TEXT_H_OPTIONS, TEXT_V_OPTIONS,
}
export type DrawingKit = typeof drawingKit
