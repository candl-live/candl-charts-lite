import { expect } from 'vitest'
import type { SurfaceFrame } from '../../surface/types'
import { isPersistedDrawing, type DrawingLayer } from '../drawing-layer'
import type { Drawing, DrawingKind } from '../types'
import { newLayer, recordingContext, renderContext, type Trace } from './test-support'
import type { DrawingToolModule, RenderContext } from './types'

// Helpers for the ported tools' tests (Fibonacci family, patterns,
// projection), on top of the shared fixtures in test-support.

export type Step = ['down' | 'move' | 'up', number, number]

/** A press and release at (x, y). */
export const click = (x: number, y: number): Step[] => [['down', x, y], ['up', x, y]]

/** A press at (x, y), a drag through the middle, and a release at (x2, y2). */
export const drag = (x: number, y: number, x2: number, y2: number): Step[] => [
  ['down', x, y], ['move', (x + x2) / 2, (y + y2) / 2], ['move', x2, y2], ['up', x2, y2],
]

/** Places `tool` through a fresh layer with `steps`; returns the layer and what it selected. */
export function placeThroughLayer(tool: DrawingKind, steps: Step[]): { layer: DrawingLayer; frame: SurfaceFrame; drawing: Drawing | null } {
  const { layer, frame } = newLayer()
  layer.setTool(tool)
  for (const [kind, x, y] of steps) {
    if (kind === 'down') layer.pointerDown(x, y)
    else if (kind === 'up') layer.pointerUp(x, y)
    else {
      layer.hover(x, y)
      layer.pointerMove(x, y)
    }
  }
  return { layer, frame, drawing: layer.getSelected() }
}

/** The placed drawing is the layer's one drawing, of `kind`, and stores and reloads. */
export function expectPlacedAndStored(layer: DrawingLayer, drawing: Drawing | null, kind: DrawingKind): Drawing {
  expect(drawing?.kind).toBe(kind)
  expect(layer.listDrawings().map((entry) => entry.id)).toEqual([drawing!.id])
  const stored = JSON.parse(JSON.stringify(layer.exportDrawings()))
  expect(stored).toHaveLength(1)
  expect(isPersistedDrawing(stored[0])).toBe(true)
  return drawing!
}

/** Every canvas call `tool.render` makes for `drawing`. */
export function renderCalls<D extends Drawing>(
  tool: DrawingToolModule<D>, frame: SurfaceFrame, drawing: D, context: Partial<RenderContext> = {},
): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), frame, drawing, renderContext(context))
  return trace
}

/** The calls named `name`, without their names. */
export function callsOf(trace: Trace, name: string): unknown[][] {
  return trace.filter((call) => call[0] === name).map((call) => call.slice(1))
}

/** The text of every fillText call. */
export function textsOf(trace: Trace): string[] {
  return callsOf(trace, 'fillText').map((call) => String(call[0]))
}

/**
 * isPersisted accepts `valid` (and the layer's whole-drawing check does), and
 * rejects it with each of `wrong`'s fields missing or replaced by its wrong value.
 */
export function expectPersistence<D extends Drawing>(
  tool: DrawingToolModule<D>, valid: D, wrong: Record<string, unknown>, optional: readonly string[] = [],
): void {
  const record = JSON.parse(JSON.stringify(valid)) as Record<string, unknown>
  expect(tool.isPersisted(record)).toBe(true)
  expect(isPersistedDrawing(record)).toBe(true)
  for (const [field, value] of Object.entries(wrong)) {
    if (!optional.includes(field)) {
      const missing = { ...record }
      delete missing[field]
      expect(tool.isPersisted(missing), `${field} missing`).toBe(false)
    }
    expect(tool.isPersisted({ ...record, [field]: value }), `${field} wrong`).toBe(false)
  }
}

/** Rounds every number in a value to `digits` decimals (screen maths in floats). */
export function rounded<T>(value: T, digits = 6): T {
  return JSON.parse(JSON.stringify(value, (_key, entry: unknown) => (
    typeof entry === 'number' ? Number(entry.toFixed(digits)) : entry
  ))) as T
}
