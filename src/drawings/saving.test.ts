import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer, flushDrawingWrites, loadScopedDrawings, SAVE_DELAY_MS } from './drawing-layer'
import { scopedStorageKey } from './storage-key'
import { candles, frame, HOUR } from './tools/test-support'
import type { TrendLineDrawing } from './types'

// A change is written to the store a moment after it's made, so a run of
// changes is one write; what's waiting is written when its chart closes, and
// a store that refuses is reported. Changes and selection are told apart.

const SCOPE = 'Example:AAA'
const KEY = scopedStorageKey(SCOPE)

let storage: Map<string, string>
let writes: string[]
let refuse: Error | null
let layers: DrawingLayer[]

beforeEach(() => {
  vi.useFakeTimers()
  storage = new Map()
  writes = []
  refuse = null
  layers = []
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuse && key === KEY) throw refuse
      if (key === KEY) writes.push(value)
      storage.set(key, value)
    },
    removeItem: (key: string) => void storage.delete(key),
  })
})

afterEach(() => {
  for (const layer of layers) layer.destroy()
  flushDrawingWrites()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(options: Partial<ConstructorParameters<typeof DrawingLayer>[0]> = {}): DrawingLayer {
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR, storageScope: SCOPE, ...options })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame()
  layer.setMagnet(false)
  layers.push(layer)
  return layer
}

function line(layer: DrawingLayer, y = 300): TrendLineDrawing {
  layer.setTool('trend-line')
  layer.pointerDown(200, y)
  layer.pointerDown(400, y)
  return layer.getSelected() as TrendLineDrawing
}

const savedIds = (): string[] => (JSON.parse(storage.get(KEY) ?? '[]') as { id: string }[]).map((drawing) => drawing.id)

describe('saving drawings', () => {
  it('writes a run of changes once, a moment later', () => {
    const layer = open()
    const placed = line(layer)
    for (const opacity of [0.9, 0.8, 0.7, 0.6]) layer.updateSelected({ lineOpacity: opacity })
    for (let step = 0; step < 5; step += 1) layer.nudgeSelected(1, 0)
    expect(writes).toHaveLength(0)
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect(writes).toHaveLength(1)
    expect(savedIds()).toEqual([placed.id])
    expect(JSON.parse(writes[0])).toEqual(layer.exportDrawings())
    // Nothing more to write until something changes again.
    vi.advanceTimersByTime(SAVE_DELAY_MS * 4)
    expect(writes).toHaveLength(1)
    layer.updateSelected({ lineColor: '#ff0000' })
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect(writes).toHaveLength(2)
  })

  it('writes what is waiting when the chart closes', () => {
    const layer = open()
    const placed = line(layer)
    expect(writes).toHaveLength(0)
    layer.destroy()
    expect(savedIds()).toEqual([placed.id])
    // And once only: the timer it left has nothing to do.
    vi.advanceTimersByTime(SAVE_DELAY_MS * 2)
    expect(writes).toHaveLength(1)
  })

  it('writes what is waiting when the chart moves to another instrument', () => {
    const layer = open()
    const placed = line(layer)
    layer.setStorageScope('Example:BBB')
    expect(savedIds()).toEqual([placed.id])
    expect(layer.getDrawingCount()).toBe(0)
  })

  it('writes what is waiting when the page is hidden', () => {
    const listeners = new Map<string, () => void>()
    vi.stubGlobal('addEventListener', (type: string, listener: () => void) => void listeners.set(type, listener))
    vi.stubGlobal('removeEventListener', (type: string) => void listeners.delete(type))
    const layer = open()
    const placed = line(layer)
    expect(listeners.has('pagehide')).toBe(true)
    listeners.get('pagehide')?.()
    expect(savedIds()).toEqual([placed.id])
    // Nothing waiting: nothing listening.
    expect(listeners.has('pagehide')).toBe(false)
  })

  it('a reader of the store sees a change still waiting', () => {
    const layer = open()
    const placed = line(layer)
    expect(loadScopedDrawings(SCOPE).map((drawing) => drawing.id)).toEqual([placed.id])
  })

  it('a newer copy in the store wins over a change still waiting', () => {
    const layer = open()
    line(layer)
    const other = { id: 'theirs', kind: 'trend-line', lineColor: '#000000', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false, name: 'Trend Line 9', a: { time: 0, price: 1 }, b: { time: 1, price: 2 } }
    storage.set(KEY, JSON.stringify([other]))
    expect(layer.reloadFromStorage()).toBe(true)
    vi.advanceTimersByTime(SAVE_DELAY_MS * 2)
    expect(savedIds()).toEqual(['theirs'])
    expect(layer.drawingIds()).toEqual(['theirs'])
  })

  it('tells the host when the store refuses, and keeps the drawings on screen', () => {
    const failures: unknown[] = []
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const layer = open({ onStorageFailure: (error) => failures.push(error) })
    refuse = new Error('quota')
    const placed = line(layer)
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect(failures).toEqual([refuse])
    expect(warn).toHaveBeenCalled()
    expect(layer.drawingIds()).toEqual([placed.id])
    // Told each time a write fails; warned once.
    const warned = warn.mock.calls.length
    layer.updateSelected({ lineColor: '#ff0000' })
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect(failures).toHaveLength(2)
    expect(warn.mock.calls.length).toBe(warned)
    refuse = null
  })
})

describe('telling of changes', () => {
  it('a change to the drawings is told as a change, the selection as the selection', () => {
    const layer = open()
    const changes = vi.fn()
    const selections = vi.fn()
    layer.onChange(changes)
    layer.onSelection(selections)
    const placed = line(layer)
    expect(changes).toHaveBeenCalledTimes(1)
    changes.mockClear()
    selections.mockClear()
    // Picking and dropping drawings changes none of them.
    layer.select(null)
    layer.selectIds([placed.id])
    layer.select(null)
    expect(changes).not.toHaveBeenCalled()
    expect(selections).toHaveBeenCalledTimes(3)
    // Every kind of edit is a change: a restyle, a move by the keys, a new order, a removal, an undo.
    layer.selectIds([placed.id])
    layer.updateSelected({ lineColor: '#ff0000' })
    expect(changes).toHaveBeenCalledTimes(1)
    layer.nudgeSelected(1, 0)
    expect(changes).toHaveBeenCalledTimes(2)
    layer.removeDrawings([placed.id])
    expect(changes).toHaveBeenCalledTimes(3)
    layer.undo()
    expect(changes).toHaveBeenCalledTimes(4)
  })

  it('reaches every chart showing the instrument', () => {
    const left = open()
    const right = open()
    const heard = vi.fn()
    right.onChange(heard)
    line(left)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(right.getDrawingCount()).toBe(1)
  })

  it('stops when unsubscribed and when the chart closes', () => {
    const layer = open()
    const changes = vi.fn()
    const selections = vi.fn()
    const stop = layer.onChange(changes)
    layer.onSelection(selections)
    stop()
    const placed = line(layer)
    expect(changes).not.toHaveBeenCalled()
    layer.destroy()
    selections.mockClear()
    layer.selectIds([placed.id])
    expect(selections).not.toHaveBeenCalled()
  })
})
