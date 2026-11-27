import type { DrawingKind } from '../drawings/types'
import { DRAWING_CATALOGUE } from './drawing-catalogue'

/** One drawing tool, as getSupportedDrawingTools() lists it. */
export interface DrawingToolInfo {
  /** What setDrawingTool takes, e.g. 'trend-line'. */
  name: string
  /** Its full name, e.g. 'Trend Line'. */
  title: string
  /** Its group: lines, fibonacci, patterns, forecasting, shapes, measure… */
  group: string
  /** How it's placed: 'press' (one click, or a press and a drag), 'draft' (a click for each point; open-ended ones finish on a double-click or Enter), 'stroke' (drawn freehand). */
  placement: 'press' | 'draft' | 'stroke'
}

/**
 * The tools on offer, from the catalogue (so listing them loads none of them).
 * Tools typed in place (text, notes, callouts…) need a text editor the host
 * provides; they aren't offered until the chart has one.
 */
const SUPPORTED: readonly DrawingToolInfo[] = DRAWING_CATALOGUE

const BY_NAME: ReadonlyMap<string, DrawingToolInfo> = new Map(SUPPORTED.map((tool) => [tool.name, tool]))

/** Every drawing tool the chart offers, in toolbar order within each group. */
export function supportedDrawingTools(): DrawingToolInfo[] {
  return SUPPORTED.map((tool) => ({ ...tool }))
}

/** The tool a name stands for (any case), or null. */
export function resolveDrawingTool(name: string): DrawingKind | null {
  if (typeof name !== 'string') return null
  return (BY_NAME.get(name.trim().toLowerCase())?.name as DrawingKind | undefined) ?? null
}

/** A drawing on the chart, as getDrawings lists it. */
export interface ChartDrawing {
  id: string
  /** The tool it was drawn with, e.g. 'trend-line'. */
  type: string
  name: string
  visible: boolean
  locked: boolean
}

export interface DrawingOptions {
  /** The drawing sidebar down the chart's left edge, as in a full charting app: the tools by group, measure, the magnet, and lock, hide and remove all. Default false. */
  toolbar?: boolean
  /** The light/dark switch at the foot of the sidebar. Default true. */
  themeButton?: boolean
  /** Which tools may be used (names from getSupportedDrawingTools); default all of them. */
  tools?: readonly string[]
  /** Points snap to the nearest open, high, low or close: 'off' (default), 'weak' or 'strong'. */
  magnet?: 'off' | 'weak' | 'strong'
  /** Escape, Delete, Enter and Ctrl/Cmd+Z (undo) and +Shift+Z or +Y (redo) while the chart has focus. Default true. */
  keyboard?: boolean
  /** The tool changed: picked with setDrawingTool, or back to null after a drawing was placed. */
  onToolChange?: (tool: string | null) => void
  /** The drawings changed (added, moved, restyled, removed): a good moment to save exportDrawings(). */
  onChange?: () => void
}

/** The longest JSON importDrawings reads; the drawing tools hold the same limit when they load a saved set. */
const MAX_IMPORT_LENGTH = 16_000_000

/** What importDrawings was given, read: an array, or a TypeError. */
export function parseDrawingsJson(json: string): unknown[] {
  const refused = (): TypeError => new TypeError('importDrawings needs the JSON exportDrawings gave')
  if (typeof json !== 'string' || json.length > MAX_IMPORT_LENGTH) throw refused()
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw refused()
  }
  if (!Array.isArray(parsed)) throw refused()
  return parsed
}

