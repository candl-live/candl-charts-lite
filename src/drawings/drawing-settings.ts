import { DEFAULT_DRAWING_STYLE } from './defaults'
import { toolFor, toolForDrawing } from './tools'
import { fallbackSettings } from './tools/settings-kit'
import type { ToolSettings } from './tools/types'
import type { Drawing, DrawingKind } from './types'

// Which settings a drawing has: its tool's declared ones, or the stand-in
// built from its fields (see fallbackSettings). Kept apart from settings-kit
// because it reads the tool registry, which the tool modules themselves feed.

/** The settings spec for `drawing`. */
export function settingsFor(drawing: Drawing): ToolSettings<Drawing> {
  const tool = toolForDrawing(drawing)
  return tool.settings ?? fallbackSettings(drawing, tool.text !== undefined)
}

/** Whether `drawing`'s tool declares its own settings (not the stand-in). */
export function hasDeclaredSettings(drawing: Drawing): boolean {
  return toolForDrawing(drawing).settings !== undefined
}

/**
 * A drawing of `kind` as a fresh placement makes it (default style, at time
 * and price 0): what "Apply defaults" restores, and what a kind's settings are
 * read against when there's no drawing at hand. Null if the tool can't make
 * one without a chart.
 */
export function newDrawingOf(kind: DrawingKind): Drawing | null {
  try {
    const base = { id: 'default', ...DEFAULT_DRAWING_STYLE }
    return toolFor(kind).create(base, { time: 0, price: 0 }, { intervalMs: 60_000, frame: null, x: 0 }) as Drawing
  } catch {
    return null
  }
}

/** The settings spec for drawings of `kind`. */
export function settingsForKind(kind: DrawingKind): ToolSettings<Drawing> | null {
  const drawing = newDrawingOf(kind)
  return drawing ? settingsFor(drawing) : null
}
