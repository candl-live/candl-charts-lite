import { expect } from 'vitest'
import type { SurfaceFrame } from '../../surface/types'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import type { Drawing, DrawingKind, DrawingPoint } from '../types'
import { HOUR, newBase, newLayer, recordingContext, renderContext, T0, type Trace } from './test-support'
import type { DrawingToolModule, RenderContext, ToolHandle } from './types'

// Test helpers for the ported line, channel, pitchfork and Gann tools, on
// test-support's fixed viewport: bar i's centre is at x = 20i + 10 and a
// price p sits at y = 600 - p.

/** The point at bar `index`'s open time and `price` (on screen: 20i + 10, 600 - price). */
export function bar(index: number, price: number): DrawingPoint {
  return { time: T0 + index * HOUR, price }
}

/** Renders `drawing` to a recording context and returns the calls. */
export function renderTrace<D extends Drawing>(
  tool: DrawingToolModule<D>,
  surface: SurfaceFrame,
  drawing: D,
  context: Partial<RenderContext> = {},
): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), surface, drawing, renderContext(context))
  return trace
}

type Segment = [number, number, number, number]

/** Every straight moveTo→lineTo pair the trace strokes, rounded to 0.01px. */
export function strokedSegments(trace: Trace): Segment[] {
  const segments: Segment[] = []
  let path: number[][] = []
  for (const [call, ...args] of trace) {
    if (call === 'beginPath') path = []
    else if (call === 'moveTo' || call === 'lineTo') path.push(args as number[])
    else if (call === 'stroke' && path.length === 2) {
      segments.push([...path[0], ...path[1]].map((value) => Math.round(value * 100) / 100) as Segment)
    }
  }
  return segments
}

/** The text each fillText call prints. */
export function printed(trace: Trace): string[] {
  return trace.filter(([call]) => call === 'fillText').map(([, text]) => text as string)
}

export function fills(trace: Trace): number {
  return trace.filter(([call]) => call === 'fill' || call === 'fillRect').length
}

export function rolesOf(handles: ToolHandle[]): string[] {
  return handles.map((handle) => handle.role)
}

export function handleAt(handles: ToolHandle[], role: string): { x: number; y: number } {
  const handle = handles.find((entry) => entry.role === role)
  if (!handle) throw new Error(`no ${role} handle`)
  return { x: Math.round(handle.x * 100) / 100, y: Math.round(handle.y * 100) / 100 }
}

/**
 * `valid` (a whole stored record) passes `isPersisted` and the layer's own
 * check; with each of `required` missing, or a string, both reject it.
 */
export function expectPersistence<D extends Drawing>(tool: DrawingToolModule<D>, valid: D, required: readonly string[]): void {
  const stored = JSON.parse(JSON.stringify(valid)) as Record<string, unknown>
  expect(tool.isPersisted(stored)).toBe(true)
  expect(isPersistedDrawing(stored)).toBe(true)
  for (const key of required) {
    const without = { ...stored }
    delete without[key]
    expect(tool.isPersisted(without), `without ${key}`).toBe(false)
    expect(isPersistedDrawing(without), `without ${key}`).toBe(false)
    expect(tool.isPersisted({ ...stored, [key]: 'x' }), `${key} as text`).toBe(false)
  }
}

/** A drawing of `tool` as `create` makes it at `point`, with later points set by `patch`. */
export function made<D extends Drawing>(tool: DrawingToolModule<D>, surface: SurfaceFrame, point: DrawingPoint, patch: Partial<D> = {}): D {
  return { ...tool.create(newBase(), point, { intervalMs: HOUR, frame: surface, x: surface.timeToX(point.time) }), ...patch }
}

type Step = ['down' | 'move' | 'up', number, number]

/** Presses (down + up) at each canvas point. */
export function presses(...points: Array<[number, number]>): Step[] {
  return points.flatMap(([x, y]): Step[] => [['down', x, y], ['up', x, y]])
}

/** A drag from one canvas point to another. */
export function drag(from: [number, number], to: [number, number]): Step[] {
  return [['down', ...from], ['move', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2], ['move', ...to], ['up', ...to]]
}

/**
 * Picks `kind` on a fresh layer and plays `steps`; expects exactly one drawing
 * of that kind, committed, selected and storable, and returns it.
 */
export function placeThroughLayer(kind: DrawingKind, steps: Step[]): Drawing {
  const { layer } = newLayer()
  layer.setTool(kind)
  for (const [action, x, y] of steps) {
    if (action === 'down') layer.pointerDown(x, y)
    else if (action === 'move') {
      layer.hover(x, y)
      layer.pointerMove(x, y)
    } else layer.pointerUp(x, y)
  }
  expect(layer.isDrafting()).toBe(false)
  const drawings = layer.listDrawings()
  expect(drawings).toHaveLength(1)
  const drawing = drawings[0]
  expect(drawing.kind).toBe(kind)
  expect(layer.getSelected()?.id).toBe(drawing.id)
  const stored = JSON.parse(JSON.stringify(drawing)) as unknown
  expect(isPersistedDrawing(stored)).toBe(true)
  expect(normalizeDrawing(stored as Drawing)).toEqual(stored)
  return drawing
}
