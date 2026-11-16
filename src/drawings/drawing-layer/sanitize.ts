// Reading a saved set of drawings: what is kept of it, and its limits. A set
// can come from anywhere (a host's import, another tab, an older build), so
// each entry is checked on its own and a bad one costs only itself.
import type { Drawing } from '../types'
import { MAX_DRAWINGS, MAX_DRAWINGS_JSON } from './model'
import { cloneDrawing, normalizeDrawing, isPersistedDrawing } from './drawing-utils'

/** The widest line a saved drawing is read with (the controls offer 1 to 4). */
export const MAX_LINE_WIDTH = 10

const warned = new Set<string>()

/** Says `message` once a page, however often its cause comes up. */
export function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return
  warned.add(key)
  if (typeof console !== 'undefined') console.warn(message)
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** One stored entry as a drawing, or null when it isn't one (or its tool can't read it). */
function readDrawing(value: unknown): Drawing | null {
  try {
    if (!isPersistedDrawing(value)) return null
    const drawing = normalizeDrawing(cloneDrawing(value))
    drawing.lineWidth = clamp(drawing.lineWidth, 0, MAX_LINE_WIDTH)
    drawing.lineOpacity = clamp(drawing.lineOpacity, 0, 1)
    return drawing
  } catch {
    // A tool that throws on it can't draw it either.
    return null
  }
}

/**
 * The drawings in a parsed saved set: every entry that is a whole drawing,
 * each id once (the first to carry it), up to MAX_DRAWINGS. Anything else is
 * left out; a set that isn't a list is none.
 */
export function readDrawings(value: unknown): Drawing[] {
  if (!Array.isArray(value)) return []
  const drawings: Drawing[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (drawings.length >= MAX_DRAWINGS) {
      warnOnce('drawing-count', `Only the first ${MAX_DRAWINGS} saved drawings were read.`)
      break
    }
    const drawing = readDrawing(entry)
    if (!drawing || seen.has(drawing.id)) continue
    seen.add(drawing.id)
    drawings.push(drawing)
  }
  return drawings
}

/** The drawings in a saved set's JSON (null, unreadable or too long: none). */
export function parseDrawings(serialized: string | null): Drawing[] {
  if (serialized === null) return []
  if (serialized.length > MAX_DRAWINGS_JSON) {
    warnOnce('drawing-size', 'A saved set of drawings was too large to read.')
    return []
  }
  try {
    return readDrawings(JSON.parse(serialized))
  } catch {
    return []
  }
}
