import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceFrame } from '../../surface/types'
import { DrawingLayer, isPersistedDrawing, normalizeDrawing, STROKE_MIN_STEP, flushDrawingWrites } from '../drawing-layer'
import { TOOLBAR_GROUPS } from '../toolbar-groups'
import type { BrushDrawing, DrawingKind, PolylineDrawing, RectangleDrawing } from '../types'
import { isFilledDrawing } from '../types'
import { POLYLINE_CLOSE_RADIUS } from './polyline'
import { candles, frame, HOUR, newLayer, times } from './test-support'

// The shapes through the layer: placing each, the brush's held stroke, the
// polyline's open-ended placement, and fills persisting.

type Step = ['down' | 'move' | 'up', number, number] | ['finish']

const press = (x: number, y: number): Step[] => [['down', x, y], ['up', x, y]]
const drag = (x0: number, y0: number, x1: number, y1: number): Step[] => [['down', x0, y0], ['move', (x0 + x1) / 2, (y0 + y1) / 2], ['up', x1, y1]]
const threePoint: Step[] = [...drag(210, 400, 410, 400), ['move', 310, 250], ...press(310, 250)]

const PLACEMENTS: Record<string, Step[]> = {
  rectangle: drag(210, 400, 410, 200),
  'rotated-rectangle': threePoint,
  ellipse: drag(210, 400, 410, 300),
  circle: drag(410, 300, 440, 340),
  triangle: threePoint,
  arc: threePoint,
  curve: threePoint,
  polyline: [...press(210, 400), ...press(310, 300), ...press(410, 400), ['finish']],
  'arrow-line': drag(210, 400, 410, 200),
  brush: [['down', 210, 400], ['move', 260, 350], ['move', 310, 330], ['up', 360, 300]],
}

function run(layer: DrawingLayer, steps: Step[]): void {
  for (const step of steps) {
    if (step[0] === 'finish') layer.finishDraft()
    else if (step[0] === 'down') layer.pointerDown(step[1], step[2])
    else if (step[0] === 'move') {
      layer.hover(step[1], step[2])
      layer.pointerMove(step[1], step[2])
    } else layer.pointerUp(step[1], step[2])
  }
}

const SHAPES = TOOLBAR_GROUPS.find((group) => group.id === 'shapes')?.tools ?? []

describe('shape tools on the layer', () => {
  it('sit in the shapes group, brush first', () => {
    expect(SHAPES).toEqual(['brush', 'rectangle', 'rotated-rectangle', 'ellipse', 'circle', 'triangle', 'arc', 'curve', 'polyline', 'arrow-line'])
    expect(Object.keys(PLACEMENTS).sort()).toEqual([...SHAPES].sort())
  })

  for (const [tool, steps] of Object.entries(PLACEMENTS)) {
    it(`places a ${tool}, selected, and goes back to the crosshair`, () => {
      const { layer } = newLayer()
      layer.setTool(tool as DrawingKind)
      run(layer, steps)
      const drawing = layer.getSelected()
      expect(drawing?.kind).toBe(tool)
      expect(layer.isDrafting()).toBe(false)
      expect(layer.getTool()).toBe('crosshair')
      expect(layer.getDrawingCount()).toBe(1)
      expect(isPersistedDrawing(JSON.parse(JSON.stringify(drawing)))).toBe(true)
      expect(isFilledDrawing(drawing as never)).toBe(tool !== 'arrow-line')
    })
  }
})

describe('brush: a stroke while held', () => {
  function brush(): DrawingLayer {
    const { layer } = newLayer()
    layer.setMagnet(true, 3)
    layer.setTool('brush')
    return layer
  }

  it('keeps a point per STROKE_MIN_STEP px of travel, and the release', () => {
    const layer = brush()
    layer.pointerDown(200, 300)
    for (let x = 201; x <= 230; x += 1) layer.pointerMove(x, 300)
    expect(layer.isDrafting()).toBe(true)
    layer.pointerUp(231, 300)
    const drawing = layer.getSelected() as BrushDrawing
    const surface = frame()
    const xs = drawing.points.map((point) => Math.round(surface.timeToX(point.time) * 1e3) / 1e3)
    const kept = Array.from({ length: 1 + Math.floor(30 / STROKE_MIN_STEP) }, (_, index) => 200 + index * STROKE_MIN_STEP)
    expect(xs).toEqual([...kept, 231])
    expect(drawing.points.every((point) => point.price === 300)).toBe(true)
  })

  it('follows the pointer exactly: no candle times, no magnet', () => {
    const layer = brush()
    layer.pointerDown(203, 297)
    layer.pointerMove(247, 251)
    layer.pointerUp(247, 251)
    const drawing = layer.getSelected() as BrushDrawing
    expect(drawing.points.map((point) => times.includes(point.time))).toEqual([false, false])
    const surface = frame()
    expect(drawing.points.map((point) => [Math.round(surface.timeToX(point.time) * 1e3) / 1e3, point.price])).toEqual([[203, 303], [247, 349]])
    // Nowhere near a candle price: the magnet (at its strongest) left it alone.
    expect(candles.some((candle) => [candle.open, candle.high, candle.low, candle.close].includes(349))).toBe(false)
  })

  it('drops a click with no travel, and keeps the brush', () => {
    const layer = brush()
    layer.pointerDown(200, 300)
    layer.pointerMove(201, 300)
    layer.pointerUp(202, 300)
    expect(layer.getDrawingCount()).toBe(0)
    expect(layer.isDrafting()).toBe(false)
    expect(layer.getTool()).toBe('brush')
  })

  it("isn't moved by hovering, and a cancel mid-stroke drops it", () => {
    const layer = brush()
    layer.pointerDown(200, 300)
    layer.pointerMove(240, 300)
    layer.hover(400, 100)
    layer.pointerCancel()
    expect(layer.isDrafting()).toBe(false)
    expect(layer.getDrawingCount()).toBe(0)
    // And the next stroke starts afresh.
    layer.pointerDown(300, 300)
    layer.hover(500, 100)
    layer.pointerMove(320, 300)
    layer.pointerUp(320, 300)
    expect((layer.getSelected() as BrushDrawing).points).toHaveLength(2)
  })
})

describe('polyline: open-ended placement', () => {
  function polyline(): DrawingLayer {
    const { layer } = newLayer()
    layer.setTool('polyline')
    run(layer, [...press(210, 400), ...press(310, 300), ['move', 410, 400], ...press(410, 400)])
    return layer
  }

  it('finishes on a double-click: both presses, then the dblclick', () => {
    const layer = polyline()
    // The dblclick's second press lands on the vertex its first placed.
    run(layer, press(410, 400))
    expect(layer.isDrafting()).toBe(true)
    expect(layer.finishDraft()).toBe(true)
    const drawing = layer.getSelected() as PolylineDrawing
    expect(drawing.points).toHaveLength(3)
    expect(drawing.closed).toBe(false)
    expect(layer.getTool()).toBe('crosshair')
  })

  it('finishes on Enter as it stands, dropping the point at the pointer', () => {
    const layer = polyline()
    layer.hover(600, 100)
    expect(layer.finishDraft()).toBe(true)
    expect((layer.getSelected() as PolylineDrawing).points).toHaveLength(3)
  })

  it('closes and places on a press at its first point', () => {
    const layer = polyline()
    run(layer, [['move', 212, 402], ...press(210 + POLYLINE_CLOSE_RADIUS / 2, 402)])
    const drawing = layer.getSelected() as PolylineDrawing
    expect(drawing.closed).toBe(true)
    expect(drawing.points).toHaveLength(3)
    expect(layer.isDrafting()).toBe(false)
  })

  it('is dropped by Escape', () => {
    const layer = polyline()
    layer.cancelDraft()
    expect(layer.isDrafting()).toBe(false)
    expect(layer.getDrawingCount()).toBe(0)
  })

  it('is dropped when finished on its first point alone', () => {
    const { layer } = newLayer()
    layer.setTool('polyline')
    run(layer, press(210, 400))
    expect(layer.finishDraft()).toBe(true)
    expect(layer.isDrafting()).toBe(false)
    expect(layer.getDrawingCount()).toBe(0)
  })

  it("leaves double-clicks and Enter alone when there's nothing open-ended to finish", () => {
    const { layer } = newLayer()
    expect(layer.finishDraft()).toBe(false)
    layer.setTool('trend-line')
    run(layer, press(210, 400))
    expect(layer.finishDraft()).toBe(false)
    expect(layer.isDrafting()).toBe(true)
  })
})

describe('shape fills', () => {
  const SCOPE = 'Test:SHAPES'
  let storage: Map<string, string>

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function openLayer(): { layer: DrawingLayer; surface: SurfaceFrame } {
    const surface = frame()
    const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR, storageScope: SCOPE })
    ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = surface
    layer.setMagnet(false)
    layer.setCrosshairSuppressed(true)
    return { layer, surface }
  }

  it('patch, undo, persist and round-trip', () => {
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })
    const { layer } = openLayer()
    layer.setTool('rectangle')
    run(layer, drag(210, 400, 410, 200))
    layer.updateSelected({ fillColor: '#00ff00', fillOpacity: 0.4, background: false })
    expect(layer.getSelected()).toMatchObject({ fillColor: '#00ff00', fillOpacity: 0.4, background: false })
    layer.undo()
    expect(layer.getSelected()).toMatchObject({ background: true })
    layer.redo()
    const placed = layer.getSelected() as RectangleDrawing
    flushDrawingWrites()
    // The drawings' own entry (the tool's style is kept beside it).
    const saved = JSON.parse([...storage].find(([key]) => key.startsWith('candl-charts-drawings:'))![1]) as unknown[]
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ kind: 'rectangle', fillColor: '#00ff00', fillOpacity: 0.4, background: false })
    expect(isPersistedDrawing(saved[0])).toBe(true)
    expect(normalizeDrawing(saved[0] as RectangleDrawing)).toEqual(saved[0])
    layer.destroy()
    // A new window on the instrument reads the same fill back.
    const { layer: reopened } = openLayer()
    expect(reopened.exportDrawings()).toEqual([JSON.parse(JSON.stringify(placed))])
    reopened.destroy()
  })

  it('drops a stored shape with a broken fill', () => {
    const { layer } = newLayer()
    layer.setTool('ellipse')
    run(layer, drag(210, 400, 410, 300))
    const stored = JSON.parse(JSON.stringify(layer.getSelected())) as Record<string, unknown>
    expect(isPersistedDrawing(stored)).toBe(true)
    expect(isPersistedDrawing({ ...stored, background: 'yes' })).toBe(false)
    const { background: _background, ...withoutBackground } = stored
    expect(isPersistedDrawing(withoutBackground)).toBe(false)
  })
})
