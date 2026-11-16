import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DrawingLayer, flushDrawingWrites } from './drawing-layer'
import type { TrendLineDrawing } from './types'

// Chart windows on the same instrument share one set of drawings: an edit in
// any of them must show up in the others at once, not after a page reload.

const SCOPE = 'Example Futures:BTCUSDT'
const KEY = `candl-charts-drawings:${encodeURIComponent(SCOPE.toLocaleLowerCase())}`

function line(id: string): TrendLineDrawing {
  return {
    id,
    kind: 'trend-line',
    a: { time: 0, price: 100 },
    b: { time: 60_000, price: 110 },
    lineColor: 'hsl(220 95% 52%)',
    lineOpacity: 1,
    lineWidth: 1,
    lineStyle: 'solid',
    locked: false,
  }
}

let storage: Map<string, string>
let windows: DrawingLayer[]

beforeEach(() => {
  storage = new Map([[KEY, JSON.stringify([line('keep'), line('gone')])]])
  windows = []
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
})

afterEach(() => {
  for (const layer of windows) layer.destroy()
  vi.unstubAllGlobals()
})

function openWindow(scope = SCOPE): DrawingLayer {
  const layer = new DrawingLayer({ getCandles: () => [], intervalMs: 60_000, storageScope: scope })
  windows.push(layer)
  return layer
}

function select(layer: DrawingLayer, id: string): void {
  ;(layer as unknown as { selectedId: string }).selectedId = id
}

function ids(layer: DrawingLayer): string[] {
  return layer.exportDrawings().map((drawing) => drawing.id)
}

function saved(): string[] {
  // A change is written a moment after it's made: what's waiting is written now.
  flushDrawingWrites()
  return (JSON.parse(storage.get(KEY) ?? '[]') as { id: string }[]).map((drawing) => drawing.id)
}

describe('drawings shared by windows on one instrument', () => {
  it('a delete in one window removes the drawing from the others at once', () => {
    const left = openWindow()
    const right = openWindow()
    select(right, 'gone')
    select(left, 'gone')
    left.deleteSelected()
    expect(ids(right)).toEqual(['keep'])
    expect(right.getSelectionCount()).toBe(0)
    expect(saved()).toEqual(['keep'])
  })

  it("another window's next save doesn't write the deleted drawing back", () => {
    const left = openWindow()
    const right = openWindow()
    select(left, 'gone')
    left.deleteSelected()
    select(right, 'keep')
    right.duplicateSelected()
    expect(saved()).toHaveLength(2)
    expect(saved()).not.toContain('gone')
  })

  it('undo in either window restores the drawing in both', () => {
    const left = openWindow()
    const right = openWindow()
    select(left, 'gone')
    left.deleteSelected()
    expect(right.undo()).toBe(true)
    expect(ids(left)).toEqual(['keep', 'gone'])
    expect(ids(right)).toEqual(['keep', 'gone'])
  })

  it('closing one window leaves the drawings with the windows still open', () => {
    const left = openWindow()
    const right = openWindow()
    left.destroy()
    expect(ids(right)).toEqual(['keep', 'gone'])
    select(right, 'gone')
    right.deleteSelected()
    expect(saved()).toEqual(['keep'])
  })

  it('windows on different instruments keep separate drawings', () => {
    const btc = openWindow()
    const eth = openWindow('Example Futures:ETHUSDT')
    select(btc, 'gone')
    btc.deleteSelected()
    expect(ids(btc)).toEqual(['keep'])
    expect(ids(eth)).toEqual([])
  })
})
