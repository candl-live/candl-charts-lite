import { TOOLBAR_GROUPS } from '../drawings/toolbar-groups'
import { DRAWING_TOOLS } from '../drawings/tools'
import type { DrawingKind } from '../drawings/types'

/** One drawing tool, as the README lists it. */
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

/** The toolbar group each tool sits in. */
const GROUP_OF: ReadonlyMap<string, string> = new Map(
  TOOLBAR_GROUPS.flatMap((group) => group.tools.map((tool) => [tool, group.id] as const)),
)

/**
 * Tools typed in place (text, notes, callouts…) need a text editor the host
 * provides; they aren't offered until the chart has one.
 */
function typedInPlace(kind: DrawingKind): boolean {
  return DRAWING_TOOLS[kind].text !== undefined
}

const SUPPORTED: readonly DrawingToolInfo[] = (Object.keys(DRAWING_TOOLS) as DrawingKind[])
  .filter((kind) => !typedInPlace(kind))
  .map((kind) => ({
    name: kind,
    title: DRAWING_TOOLS[kind].label,
    group: GROUP_OF.get(kind) ?? 'other',
    placement: DRAWING_TOOLS[kind].placement,
  }))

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
