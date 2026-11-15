import { expect, it } from 'vitest'
import type { Drawing, DrawingKind, DrawingPoint } from '../types'
import { LINE_HIT_RADIUS } from './shared'
import { frame, newBase, newLayer, recordingContext, renderContext, times, type Trace } from './test-support'
import type { DrawingToolModule, RenderContext } from './types'

// The checks every tool dragged from a to b shares (the measuring tapes and
// Volume X-Ray): placing, sizing, handles, moving, hit-testing and storing.

export interface BoxDrawing {
  kind: DrawingKind
  a: DrawingPoint
  b: DrawingPoint
}

/** Candle 10 at 290 to candle 20 at 330: x 210 → 410, y 310 → 270. */
export const A: DrawingPoint = { time: times[10], price: 290 }
export const B: DrawingPoint = { time: times[20], price: 330 }

/** The texts a render printed, in order. */
export function textsOf(trace: Trace): string[] {
  return trace.filter((call) => call[0] === 'fillText').map((call) => String(call[1]))
}

export function renderTexts<D extends Drawing>(tool: DrawingToolModule<D>, drawing: D, context: RenderContext = renderContext()): string[] {
  const trace: Trace = []
  tool.render(recordingContext(trace), frame(), drawing, context)
  return textsOf(trace)
}

export function boxDrawing<D extends Drawing & BoxDrawing>(tool: DrawingToolModule<D>, a = A, b = B): D {
  const drawing = tool.create(newBase(), a, { intervalMs: 3_600_000, frame: frame(), x: frame().timeToX(a.time) })
  tool.updateDraft(drawing, b, null)
  return drawing
}

export function boxToolChecks<D extends Drawing & BoxDrawing>(tool: DrawingToolModule<D>): void {
  it('creates a draft at the press and follows the pointer with b', () => {
    const drawing = tool.create(newBase(), A, { intervalMs: 3_600_000, frame: frame(), x: 210 })
    expect(drawing).toMatchObject({ id: 'd1', kind: tool.kind, a: A, b: A, lineColor: '#2962ff', locked: false })
    expect(drawing.b).not.toBe(drawing.a)
    tool.updateDraft(drawing, B, null)
    expect(drawing.a).toEqual(A)
    expect(drawing.b).toEqual(B)
    expect(tool.placement).toBe('draft')
  })

  it('has size from 4px apart', () => {
    expect(tool.hasSize(boxDrawing(tool, A, { time: A.time, price: A.price + 3.9 }), frame())).toBe(false)
    expect(tool.hasSize(boxDrawing(tool, A, { time: A.time, price: A.price + 4 }), frame())).toBe(true)
  })

  it('has a handle on each end, and each drags its own end', () => {
    const drawing = boxDrawing(tool)
    expect(tool.handles(drawing, frame())).toEqual([
      { x: 210, y: 310, role: 'a' },
      { x: 410, y: 270, role: 'b' },
    ])
    const to = { time: times[5], price: 250 }
    const draggedA = boxDrawing(tool)
    tool.dragHandle(draggedA, boxDrawing(tool), 'a', to, A)
    expect([draggedA.a, draggedA.b]).toEqual([to, B])
    const draggedB = boxDrawing(tool)
    tool.dragHandle(draggedB, boxDrawing(tool), 'b', to, B)
    expect([draggedB.a, draggedB.b]).toEqual([A, to])
  })

  it('moves both ends', () => {
    const drawing = boxDrawing(tool)
    tool.move(drawing, boxDrawing(tool), 2 * 3_600_000, -5)
    expect(drawing.a).toEqual({ time: times[12], price: 285 })
    expect(drawing.b).toEqual({ time: times[22], price: 325 })
  })

  it('is hit on its box and not twice the hit radius off it', () => {
    const drawing = boxDrawing(tool)
    const surface = frame()
    expect(tool.hitTest(drawing, surface, 210, 290)).toBe(true)
    expect(tool.hitTest(drawing, surface, 310, 270)).toBe(true)
    expect(tool.hitTest(drawing, surface, 210 - 2 * LINE_HIT_RADIUS, 290)).toBe(false)
    expect(tool.hitTest(drawing, surface, 410 + 2 * LINE_HIT_RADIUS, 290)).toBe(false)
    expect(tool.hitTest(drawing, surface, 310, 270 - 2 * LINE_HIT_RADIUS)).toBe(false)
    expect(tool.hitTest(drawing, surface, 310, 310 + 2 * LINE_HIT_RADIUS)).toBe(false)
  })

  it('stores both ends and rejects a record missing or mistyping either', () => {
    const stored = JSON.parse(JSON.stringify(boxDrawing(tool))) as Record<string, unknown>
    expect(tool.isPersisted(stored)).toBe(true)
    for (const key of ['a', 'b']) {
      const missing = { ...stored }
      delete missing[key]
      expect(tool.isPersisted(missing)).toBe(false)
      expect(tool.isPersisted({ ...stored, [key]: 'x' })).toBe(false)
      expect(tool.isPersisted({ ...stored, [key]: { time: times[1], price: 'x' } })).toBe(false)
    }
    // Normalizing keeps a stored drawing with no settings as it is.
    const fresh = boxDrawing(tool)
    expect(tool.normalize ? tool.normalize(fresh) : fresh).toBe(fresh)
  })

  it('is placed through the layer by a drag', () => {
    const { layer } = newLayer()
    layer.setTool(tool.kind)
    layer.pointerDown(210, 310)
    layer.pointerMove(300, 290)
    layer.pointerUp(410, 270)
    const placed = layer.getSelected() as (Drawing & BoxDrawing) | null
    expect(placed?.kind).toBe(tool.kind)
    expect(placed?.a).toEqual(A)
    expect(placed?.b).toEqual(B)
  })
}
