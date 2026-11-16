import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer, type DrawingPaneRegion } from './drawing-layer'
import { DRAWING_TOOLS } from './tools'
import { candles, frame, HOUR, recordingContext, T0 } from './tools/test-support'
import type { RenderContext } from './tools/types'
import type { Drawing, NoteDrawing, TrendLineDrawing } from './types'

// What is under the pointer is found once as the pointer moves, in its own
// pane's rows; painting only compares ids. What was painted for picking is
// kept until something it shows changes.

/** An indicator's pane under a price chart of rows 0–400: rows 400–600, 100 at its top. */
const PANE: DrawingPaneRegion = {
  id: 'pane-a',
  top: 400,
  bottom: 600,
  scale: { priceToY: (value) => 600 - value * 2, yToPrice: (y) => (600 - y) / 2 },
}

function chart(): SurfaceFrame {
  return { ...frame(), plotHeight: 400, contentHeight: 600 }
}

function open(regions: DrawingPaneRegion[] = [PANE]): DrawingLayer {
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR, paneRegions: () => regions })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = chart()
  layer.setMagnet(false)
  return layer
}

function place(layer: DrawingLayer, kind: 'note' | 'trend-line', from: [number, number], to?: [number, number]): Drawing {
  layer.setTool(kind)
  layer.pointerDown(...from)
  if (to) layer.pointerDown(...to)
  const placed = layer.getSelected() as Drawing
  layer.select(null)
  return placed
}

/** Renders the layer, returning what each drawing's paint was told about being hovered. */
function hoveredWhilePainting(layer: DrawingLayer, kind: 'note' | 'trend-line'): Map<string, boolean> {
  const seen = new Map<string, boolean>()
  const tool = DRAWING_TOOLS[kind] as unknown as { render(ctx: unknown, frame: unknown, drawing: Drawing, context: RenderContext): void }
  const spy = vi.spyOn(tool, 'render').mockImplementation((_ctx, _frame, drawing, context) => {
    seen.set(drawing.id, context.isHovered())
  })
  layer.render(recordingContext([]), chart())
  spy.mockRestore()
  return seen
}

afterEach(() => vi.restoreAllMocks())

describe('the drawing under the pointer', () => {
  it('is found as the pointer moves and forgotten when it leaves', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300]) as TrendLineDrawing
    expect(layer.hoveredId).toBeNull()
    layer.hover(300, 300)
    expect(layer.hoveredId).toBe(line.id)
    layer.hover(300, 100)
    expect(layer.hoveredId).toBeNull()
    layer.hover(300, 300)
    layer.leave()
    expect(layer.hoveredId).toBeNull()
    layer.destroy()
  })

  it('is forgotten when the tool changes', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300])
    layer.hover(300, 300)
    expect(layer.hoveredId).toBe(line.id)
    layer.setTool('arrow')
    expect(layer.hoveredId).toBeNull()
    layer.destroy()
  })

  it('is found in the rows of the pane it is on', () => {
    const layer = open()
    // A note on the indicator's pane: canvas row 500 is the pane's row 99.
    const note = place(layer, 'note', [300, 500]) as NoteDrawing
    expect(note.pane).toBe('pane-a')
    layer.hover(300, 500)
    expect(layer.hoveredId).toBe(note.id)
    expect(hoveredWhilePainting(layer, 'note').get(note.id)).toBe(true)
    // The same row of the price chart is not the note.
    layer.hover(300, 99)
    expect(layer.hoveredId).toBeNull()
    expect(hoveredWhilePainting(layer, 'note').get(note.id)).toBe(false)
    layer.destroy()
  })

  it('painting asks nothing of the hit test, however many drawings read it', () => {
    const layer = open([])
    const notes = Array.from({ length: 30 }, (_, index) => place(layer, 'note', [100 + index * 25, 200]))
    layer.hover(100, 200)
    const hits = vi.spyOn(layer, 'hitDrawing')
    const seen = hoveredWhilePainting(layer, 'note')
    expect(hits).not.toHaveBeenCalled()
    expect(seen.size).toBe(30)
    expect([...seen].filter(([, hovered]) => hovered).map(([id]) => id)).toEqual([layer.hoveredId])
    expect(notes.map((note) => note.id)).toContain(layer.hoveredId)
    layer.destroy()
  })

  it('follows the drawing being dragged', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300])
    layer.setTool('arrow')
    layer.pointerDown(300, 300)
    layer.pointerMove(300, 200)
    expect(layer.hoveredId).toBe(line.id)
    layer.pointerUp(300, 200)
    layer.destroy()
  })
})

describe('what was painted for picking', () => {
  function key(layer: DrawingLayer, readsCandles: boolean): string {
    layer.enterMain()
    const surface = (layer as unknown as { frame: SurfaceFrame }).frame
    return layer.pickKey(surface, layer.paneDrawings(undefined), readsCandles)
  }

  it('is named without writing the drawings out', () => {
    const layer = open([])
    place(layer, 'trend-line', [200, 300], [400, 300])
    const stringify = vi.spyOn(JSON, 'stringify')
    const first = key(layer, false)
    const written = stringify.mock.calls.map(([value]) => value)
    stringify.mockRestore()
    // The view's few numbers are written out; no drawing is.
    for (const value of written) expect(JSON.stringify(value)).not.toContain('trend-line')
    expect(key(layer, false)).toBe(first)
    layer.destroy()
  })

  it('goes out of date with every change to a drawing', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300])
    const placed = key(layer, false)
    layer.selectIds([line.id])
    const selected = key(layer, false)
    expect(selected).not.toBe(placed)
    layer.updateSelected({ lineColor: '#ff0000' })
    const restyled = key(layer, false)
    expect(restyled).not.toBe(selected)
    // A drag moves it before anything is saved.
    layer.setTool('arrow')
    layer.pointerDown(300, 300)
    layer.pointerMove(300, 250)
    const dragged = key(layer, false)
    expect(dragged).not.toBe(restyled)
    layer.pointerCancel()
    expect(key(layer, false)).not.toBe(dragged)
    layer.undo()
    expect(key(layer, false)).not.toBe(restyled)
    layer.destroy()
  })

  it('outlasts a tick unless a drawing on the pane reads the candles', () => {
    const live = candles.map((candle) => ({ ...candle }))
    const layer = new DrawingLayer({ getCandles: () => live, intervalMs: HOUR })
    ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = chart()
    const plain = key(layer, false)
    const reading = key(layer, true)
    live[live.length - 1] = { ...live[live.length - 1], close: live[live.length - 1].close + 1 }
    expect(key(layer, false)).toBe(plain)
    expect(key(layer, true)).not.toBe(reading)
    live.push({ time: T0 + live.length * HOUR, open: 1, high: 2, low: 0, close: 1, volume: 1 })
    expect(key(layer, false)).toBe(plain)
    layer.destroy()
  })

  it('a drawing painted for picking says whether it read the candles', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300])
    const surface = chart()
    layer.pickReadCandles = false
    layer.drawDrawing(recordingContext([]), surface, line, true)
    expect(layer.pickReadCandles).toBe(false)
    const tool = DRAWING_TOOLS['trend-line'] as unknown as { render(ctx: unknown, frame: unknown, drawing: Drawing, context: RenderContext): void }
    vi.spyOn(tool, 'render').mockImplementation((_ctx, _frame, _drawing, context) => void context.candles.length)
    layer.drawDrawing(recordingContext([]), surface, line, true)
    expect(layer.pickReadCandles).toBe(true)
    layer.destroy()
  })
})

describe('finding a drawing by its id', () => {
  it('keeps up with the list being reordered, replaced and emptied', () => {
    const layer = open([])
    const a = place(layer, 'trend-line', [100, 300], [200, 300])
    const b = place(layer, 'trend-line', [300, 300], [400, 300])
    const c = place(layer, 'trend-line', [500, 300], [600, 300])
    expect(layer.findDrawing(b.id)?.id).toBe(b.id)
    expect(layer.hasDrawing('nobody')).toBe(false)
    expect(layer.drawingIds()).toEqual([a.id, b.id, c.id])
    layer.selectIds([a.id])
    layer.bringSelectionToFront()
    expect(layer.drawingIds()).toEqual([b.id, c.id, a.id])
    expect(layer.findDrawing(a.id)).toBe(layer.drawings[2])
    layer.removeDrawings([b.id])
    expect(layer.findDrawing(b.id)).toBeNull()
    expect(layer.findDrawing(c.id)).toBe(layer.drawings[0])
    layer.undo()
    expect(layer.findDrawing(b.id)).toBe(layer.drawings[0])
    layer.clearAll()
    expect(layer.findDrawing(a.id)).toBeNull()
    layer.destroy()
  })
})

describe('drawings scrolled out of sight', () => {
  it('are not painted when their tool says where all its paint lies', () => {
    const layer = open([])
    const line = place(layer, 'trend-line', [200, 300], [400, 300]) as TrendLineDrawing
    const tool = DRAWING_TOOLS['trend-line'] as unknown as { render(...args: unknown[]): void }
    const paints = vi.spyOn(tool, 'render').mockImplementation(() => undefined)
    layer.render(recordingContext([]), chart())
    expect(paints).toHaveBeenCalledTimes(1)
    // Far to the left of the view: both ends are thousands of px off the plot.
    line.a.time -= 1000 * HOUR
    line.b.time -= 1000 * HOUR
    layer.touch()
    paints.mockClear()
    layer.render(recordingContext([]), chart())
    expect(paints).not.toHaveBeenCalled()
    // Extended, it can reach the plot from anywhere: painted again.
    line.extendRight = true
    layer.touch()
    layer.render(recordingContext([]), chart())
    expect(paints).toHaveBeenCalledTimes(1)
    // One end still on screen: painted.
    line.extendRight = false
    line.b.time += 1000 * HOUR
    layer.touch()
    paints.mockClear()
    layer.render(recordingContext([]), chart())
    expect(paints).toHaveBeenCalledTimes(1)
    layer.destroy()
  })
})
