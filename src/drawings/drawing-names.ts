/**
 * Drawing names: a drawing is named after its tool and a number on its
 * chart ("Trend Line 12", "Horizontal Line 3"), so a list of them can be told
 * apart. The name is stored with the drawing (the same field Rename sets), so it
 * reads the same everywhere and is saved with it.
 *
 * A "chart" here is one market's set of drawings. A number is one past the
 * highest in use for that tool, so it's never one that's on the chart now; a
 * drawing renamed by hand keeps its name (and a copy of it too).
 */
import { DRAWING_TOOLS } from './tools'
import type { Drawing, DrawingKind } from './types'

/** A tool's own name ("Trend Line"). */
export function toolLabel(kind: DrawingKind): string {
  return DRAWING_TOOLS[kind]?.label ?? kind
}

/** The number in `name` when it's `kind`'s name and a number ("Trend Line 12" → 12), else null: a name of your own. */
export function autoNumber(name: string | undefined, kind: DrawingKind): number | null {
  if (!name) return null
  const prefix = `${toolLabel(kind)} `
  if (!name.startsWith(prefix)) return null
  const rest = name.slice(prefix.length)
  return /^[1-9]\d*$/.test(rest) ? Number(rest) : null
}

/** Whether `name` is one of the numbered names a tool gives (any tool's). */
export function isAutoName(drawing: Pick<Drawing, 'kind' | 'name'>): boolean {
  return autoNumber(drawing.name, drawing.kind) !== null
}

/** The name a new drawing of `kind` gets among `drawings`: one past the highest number its tool has there. */
export function nextDrawingName(drawings: readonly Pick<Drawing, 'kind' | 'name'>[], kind: DrawingKind): string {
  let highest = 0
  for (const drawing of drawings) {
    if (drawing.kind !== kind) continue
    const number = autoNumber(drawing.name, kind)
    if (number !== null && number > highest) highest = number
  }
  return `${toolLabel(kind)} ${highest + 1}`
}

/**
 * Names the drawings that have none, in the order they were made (the list's,
 * oldest first), each after the highest number its tool already has. Returns
 * whether any was named. Drawings with a name keep it.
 */
export function numberDrawings(drawings: Drawing[]): boolean {
  const highest = new Map<DrawingKind, number>()
  for (const drawing of drawings) {
    const number = autoNumber(drawing.name, drawing.kind)
    if (number !== null) highest.set(drawing.kind, Math.max(highest.get(drawing.kind) ?? 0, number))
  }
  let named = false
  for (const drawing of drawings) {
    if (drawing.name !== undefined && drawing.name.trim() !== '') continue
    const next = (highest.get(drawing.kind) ?? 0) + 1
    highest.set(drawing.kind, next)
    drawing.name = `${toolLabel(drawing.kind)} ${next}`
    named = true
  }
  return named
}

/** What a screen reader calls a drawing: its tool's name while it has a numbered name, else the name it was given by hand. */
export function accessibleName(drawing: Pick<Drawing, 'kind' | 'name'>): string {
  const name = drawing.name?.trim()
  return name && !isAutoName(drawing) ? name : toolLabel(drawing.kind)
}

/**
 * The name a copy of `drawing` gets among `drawings` (the chart it lands on): a
 * numbered name takes the next number, a name of the user's own is kept.
 */
export function copyName(drawing: Pick<Drawing, 'kind' | 'name'>, drawings: readonly Pick<Drawing, 'kind' | 'name'>[]): string {
  const own = drawing.name?.trim()
  if (own && !isAutoName(drawing)) return own
  return nextDrawingName(drawings, drawing.kind)
}

/**
 * copyName for many copies landing on `drawings` at once: each tool's highest
 * number there is found once and counted on from, so naming n copies among m
 * drawings reads the m once, not n times.
 */
export function copyNamer(drawings: readonly Pick<Drawing, 'kind' | 'name'>[]): (drawing: Pick<Drawing, 'kind' | 'name'>) => string {
  const highest = new Map<DrawingKind, number>()
  for (const drawing of drawings) {
    const number = autoNumber(drawing.name, drawing.kind)
    if (number !== null && number > (highest.get(drawing.kind) ?? 0)) highest.set(drawing.kind, number)
  }
  return (drawing) => {
    const own = drawing.name?.trim()
    if (own && !isAutoName(drawing)) return own
    const next = (highest.get(drawing.kind) ?? 0) + 1
    highest.set(drawing.kind, next)
    return `${toolLabel(drawing.kind)} ${next}`
  }
}
