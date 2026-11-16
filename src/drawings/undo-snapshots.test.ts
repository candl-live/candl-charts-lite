import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer } from './drawing-layer'
import type { DrawingBook } from './drawing-layer/model'
import { newLayer } from './tools/test-support'
import type { Drawing, FibonacciDrawing, TrendLineDrawing } from './types'

// Undo keeps what changed, not a copy of every drawing per step; a press that
// changes nothing costs nothing; a run of merged edits is snapshotted once.

function line(layer: DrawingLayer, y: number): TrendLineDrawing {
  layer.setTool('trend-line')
  layer.pointerDown(200, y)
  layer.pointerDown(400, y)
  // A copy: the drawing itself goes on changing.
  const placed = JSON.parse(JSON.stringify(layer.getSelected())) as TrendLineDrawing
  layer.select(null)
  return placed
}

const bookOf = (layer: DrawingLayer): DrawingBook => layer.book

afterEach(() => vi.restoreAllMocks())

describe('undo snapshots', () => {
  it('share the copy of every drawing an edit left alone', () => {
    const { layer } = newLayer()
    const a = line(layer, 100)
    const b = line(layer, 200)
    const c = line(layer, 300)
    layer.selectIds([b.id])
    layer.updateSelected({ lineColor: '#ff0000' })
    layer.updateSelected({ lineColor: '#00ff00' })
    const stack = bookOf(layer).undoStack
    const [older, newer] = stack.slice(-2)
    const at = (state: { drawings: Drawing[] }, id: string): Drawing => state.drawings.find((drawing) => drawing.id === id) as Drawing
    // The two lines not restyled are one object in both steps; the restyled one is a copy per step.
    expect(at(newer, a.id)).toBe(at(older, a.id))
    expect(at(newer, c.id)).toBe(at(older, c.id))
    expect(at(newer, b.id)).not.toBe(at(older, b.id))
    expect(at(older, b.id).lineColor).not.toBe('#ff0000')
    expect(at(newer, b.id).lineColor).toBe('#ff0000')
    // A snapshot's copies are never the live drawings.
    for (const drawing of newer.drawings) expect(layer.drawings).not.toContain(drawing)
    layer.destroy()
  })

  it('still put everything back exactly, step by step', () => {
    const { layer } = newLayer()
    const a = line(layer, 100)
    const b = line(layer, 200)
    const placed = JSON.stringify(layer.exportDrawings())
    layer.selectIds([a.id])
    layer.updateSelected({ lineColor: '#ff0000' })
    const red = JSON.stringify(layer.exportDrawings())
    layer.selectIds([b.id])
    layer.updateSelected({ lineWidth: 3 })
    const wide = JSON.stringify(layer.exportDrawings())
    layer.removeDrawings([a.id])
    expect(layer.undo()).toBe(true)
    expect(JSON.stringify(layer.exportDrawings())).toBe(wide)
    expect(layer.undo()).toBe(true)
    expect(JSON.stringify(layer.exportDrawings())).toBe(red)
    expect(layer.undo()).toBe(true)
    expect(JSON.stringify(layer.exportDrawings())).toBe(placed)
    expect(layer.redo()).toBe(true)
    expect(layer.redo()).toBe(true)
    expect(JSON.stringify(layer.exportDrawings())).toBe(wide)
    // Changing what undo put back does not reach into the steps still kept.
    layer.selectIds([b.id])
    layer.updateSelected({ lineColor: '#123456' })
    layer.undo()
    layer.undo()
    expect(JSON.stringify(layer.exportDrawings())).toBe(red)
    layer.destroy()
  })

  it('a click on a drawing takes none, saves nothing and tells of no change', () => {
    const { layer } = newLayer()
    const placed = line(layer, 300)
    layer.setTool('arrow')
    const snapshots = vi.spyOn(layer, 'historySnapshot')
    const saves = vi.spyOn(layer, 'persist')
    const changes = vi.fn()
    layer.onChange(changes)
    const steps = bookOf(layer).undoStack.length
    layer.pointerDown(300, 300)
    layer.pointerUp(300, 300)
    expect(layer.getSelected()?.id).toBe(placed.id)
    expect(snapshots).not.toHaveBeenCalled()
    expect(saves).not.toHaveBeenCalled()
    expect(changes).not.toHaveBeenCalled()
    expect(bookOf(layer).undoStack.length).toBe(steps)
    layer.destroy()
  })

  it('a drag is one step that puts the drawing back where it was pressed', () => {
    const { layer } = newLayer()
    const placed = line(layer, 300)
    const before = JSON.stringify(layer.exportDrawings())
    layer.setTool('arrow')
    const snapshots = vi.spyOn(layer, 'historySnapshot')
    const steps = bookOf(layer).undoStack.length
    layer.pointerDown(300, 300)
    layer.pointerMove(300, 250)
    layer.pointerMove(320, 200)
    // Nothing is copied while it moves.
    expect(snapshots).not.toHaveBeenCalled()
    layer.pointerUp(320, 200)
    expect(snapshots).toHaveBeenCalledTimes(1)
    expect(bookOf(layer).undoStack.length).toBe(steps + 1)
    expect((layer.getSelected() as TrendLineDrawing).a.price).not.toBe(placed.a.price)
    layer.undo()
    expect(JSON.stringify(layer.exportDrawings())).toBe(before)
    layer.redo()
    expect((layer.exportDrawings()[0] as TrendLineDrawing).a.price).not.toBe(placed.a.price)
    layer.destroy()
  })

  it('dragging several at once is one step for all of them', () => {
    const { layer } = newLayer()
    const a = line(layer, 100)
    const b = line(layer, 200)
    const c = line(layer, 300)
    const before = JSON.stringify(layer.exportDrawings())
    layer.setTool('arrow')
    layer.selectIds([a.id, b.id])
    layer.pointerDown(300, 100)
    layer.pointerMove(300, 150)
    layer.pointerUp(300, 150)
    const [movedA, movedB, stayed] = layer.exportDrawings() as TrendLineDrawing[]
    expect(movedA.a.price).toBe(a.a.price - 50)
    expect(movedB.a.price).toBe(b.a.price - 50)
    expect(stayed).toEqual(c)
    layer.undo()
    expect(JSON.stringify(layer.exportDrawings())).toBe(before)
    // Esc mid-drag puts both back and leaves no step.
    const steps = bookOf(layer).undoStack.length
    layer.selectIds([a.id, b.id])
    layer.pointerDown(300, 100)
    layer.pointerMove(300, 180)
    layer.pointerCancel()
    expect(JSON.stringify(layer.exportDrawings())).toBe(before)
    expect(bookOf(layer).undoStack.length).toBe(steps)
    layer.destroy()
  })

  it('a held slider is snapshotted once, and undone in one step', () => {
    const { layer } = newLayer()
    const placed = line(layer, 300)
    layer.selectIds([placed.id])
    const steps = bookOf(layer).undoStack.length
    const snapshots = vi.spyOn(layer, 'historySnapshot')
    for (const opacity of [0.9, 0.8, 0.7, 0.6, 0.5]) layer.updateSelected({ lineOpacity: opacity })
    expect(snapshots).toHaveBeenCalledTimes(1)
    expect(bookOf(layer).undoStack.length).toBe(steps + 1)
    expect(layer.getSelected()?.lineOpacity).toBe(0.5)
    layer.undo()
    expect(layer.exportDrawings()[0].lineOpacity).toBe(1)
    layer.destroy()
  })

  it('held arrow keys are snapshotted once too', () => {
    const { layer } = newLayer()
    const placed = line(layer, 300)
    layer.selectIds([placed.id])
    const snapshots = vi.spyOn(layer, 'historySnapshot')
    for (let step = 0; step < 6; step += 1) layer.nudgeSelected(1, 0)
    expect(snapshots).toHaveBeenCalledTimes(1)
    layer.undo()
    expect(layer.exportDrawings()[0]).toEqual(placed)
    layer.destroy()
  })

  it('an edit after the merge window is a step of its own', () => {
    vi.useFakeTimers()
    try {
      const { layer } = newLayer()
      const placed = line(layer, 300)
      layer.selectIds([placed.id])
      const steps = bookOf(layer).undoStack.length
      layer.updateSelected({ lineOpacity: 0.8 })
      vi.advanceTimersByTime(1000)
      layer.updateSelected({ lineOpacity: 0.6 })
      expect(bookOf(layer).undoStack.length).toBe(steps + 2)
      layer.undo()
      expect(layer.exportDrawings()[0].lineOpacity).toBe(0.8)
      layer.destroy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a level table’s earlier levels go into its own step only', () => {
    const { layer, frame } = newLayer()
    void (frame as SurfaceFrame)
    layer.setTool('fibonacci-retracement')
    layer.pointerDown(200, 400)
    layer.pointerDown(400, 200)
    const fib = layer.getSelected() as FibonacciDrawing
    layer.updateSelected({ lineWidth: 2 })
    const earlier = bookOf(layer).undoStack.at(-1) as { drawings: Drawing[] }
    const earlierJson = JSON.stringify(earlier.drawings)
    const levels = (fib.levels ?? []).map((level) => ({ ...level }))
    const previous = levels.map((level, index) => (index === 0 ? { ...level, color: '#010203' } : level))
    const next = levels.map((level, index) => (index === 0 ? { ...level, color: '#040506' } : level))
    layer.updateSelectedFibonacciLevels(next, previous)
    // The step just recorded carries the levels as they were before the preview…
    const recorded = bookOf(layer).undoStack.at(-1) as { drawings: Drawing[] }
    expect(JSON.stringify(recorded.drawings)).toContain('#010203')
    // …and the step before it, which shared that drawing's copy, is as it was.
    expect(JSON.stringify(earlier.drawings)).toBe(earlierJson)
    expect(earlierJson).not.toContain('#010203')
    layer.destroy()
  })
})
