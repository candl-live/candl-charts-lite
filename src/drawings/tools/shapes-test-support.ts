import { expect } from 'vitest'
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing, DrawingPoint } from '../types'
import { LINE_HIT_RADIUS } from './shared'
import { newBase, recordingContext, renderContext, type Trace } from './test-support'
import type { DrawingToolModule } from './types'

// What the shape tools' tests share on top of test-support.ts.

/** Twice the hit radius: a press this far off a line must miss it. */
export const MISS = LINE_HIT_RADIUS * 2

/** A new drawing of `tool` at `point`, as the layer would make it. */
export function created<D extends Drawing>(tool: DrawingToolModule<D>, surface: SurfaceFrame, point: DrawingPoint): D {
  return tool.create(newBase(), point, { intervalMs: 3_600_000, frame: surface, x: surface.timeToX(point.time) })
}

/** The calls (not property writes) a render makes, by name. */
export function renderCalls<D extends Drawing>(tool: DrawingToolModule<D>, surface: SurfaceFrame, drawing: D): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), surface, drawing, renderContext())
  return trace.filter((entry) => entry[0] !== '=')
}

export function callNames(trace: Trace): string[] {
  return trace.map((entry) => String(entry[0]))
}

/**
 * isPersisted accepts `drawing` as stored, and rejects it with each of
 * `fields` missing or holding the wrong type.
 */
export function expectPersistence<D extends Drawing>(tool: DrawingToolModule<D>, drawing: D, fields: readonly string[]): void {
  const stored = JSON.parse(JSON.stringify(drawing)) as Record<string, unknown>
  expect(tool.isPersisted(stored)).toBe(true)
  for (const field of fields) {
    const without = { ...stored }
    delete without[field]
    expect(tool.isPersisted(without), `without ${field}`).toBe(false)
    // The wrong type: text, or a number where text belongs.
    const wrong = typeof stored[field] === 'string' ? 42 : 'x'
    expect(tool.isPersisted({ ...stored, [field]: wrong }), `${field} as ${typeof wrong}`).toBe(false)
  }
}

/** The fill fields every filled shape stores. */
export const FILL_FIELDS = ['fillColor', 'fillOpacity', 'background'] as const

/** applyStylePatch sets the fill colour, clamps its opacity and toggles the background. */
export function expectFillPatch<D extends Drawing & { fillColor: string; fillOpacity: number; background: boolean }>(
  tool: DrawingToolModule<D>,
  drawing: D,
): void {
  const before = drawing.background
  tool.applyStylePatch?.(drawing, { fillColor: '#00ff00', fillOpacity: 1.7, background: !before })
  expect(drawing.fillColor).toBe('#00ff00')
  expect(drawing.fillOpacity).toBe(1)
  expect(drawing.background).toBe(!before)
  tool.applyStylePatch?.(drawing, { lineColor: '#ff0000' })
  expect(drawing.background).toBe(!before)
}

/** The roles of `tool`'s handles on `drawing`. */
export function roles<D extends Drawing>(tool: DrawingToolModule<D>, surface: SurfaceFrame, drawing: D): string[] {
  return tool.handles(drawing, surface).map((handle) => handle.role)
}

/** The screen position of `point`, rounded to 1e-6 px. */
export function xy(surface: SurfaceFrame, point: DrawingPoint): { x: number; y: number } {
  const round = (value: number) => Math.round(value * 1e6) / 1e6
  return { x: round(surface.timeToX(point.time)), y: round(surface.priceToY(point.price)) }
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
