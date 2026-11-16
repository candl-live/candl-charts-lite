import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DrawingLayer, listWorkspaceDrawings, removeScopeDrawings, flushDrawingWrites } from './drawing-layer'
import { newLayer } from './tools/test-support'
import type { Drawing, DrawingKind, TrendLineDrawing } from './types'

// a drawing is named after its tool and a number on its chart when it's
// made, copied or (for drawings made before) first read; a name given by hand
// stays. Manage layout drawings lists and clears the drawings by market.

const place = (layer: DrawingLayer, tool: DrawingKind, steps: Array<['down' | 'move' | 'up', number, number]>): void => {
  layer.setTool(tool)
  for (const [kind, x, y] of steps) {
    if (kind === 'down') layer.pointerDown(x, y)
    else if (kind === 'move') {
      layer.hover(x, y)
      layer.pointerMove(x, y)
    } else layer.pointerUp(x, y)
  }
}
const trend = (layer: DrawingLayer, at = 0): void => place(layer, 'trend-line', [['down', 207 + at, 300], ['move', 300 + at, 250], ['up', 407 + at, 200]])
const horizontal = (layer: DrawingLayer, y = 150): void => place(layer, 'horizontal-line', [['down', 307, y], ['up', 307, y]])
const names = (layer: DrawingLayer): Array<string | undefined> => layer.listDrawings().map((drawing) => drawing.name)

describe('numbered drawing names', () => {
  it('a new drawing is named after its tool and a number on that chart', () => {
    const { layer } = newLayer()
    trend(layer)
    trend(layer, 10)
    trend(layer, 20)
    horizontal(layer)
    expect(names(layer)).toEqual(['Trend Line 1', 'Trend Line 2', 'Trend Line 3', 'Horizontal Line 1'])
  })

  it('a drawing renamed by hand keeps its name; the numbers go on from the highest, never reusing one in use', () => {
    const { layer } = newLayer()
    trend(layer)
    trend(layer, 10)
    trend(layer, 20)
    layer.renameDrawing(layer.listDrawings()[1].id, 'Support')
    trend(layer, 30)
    expect(names(layer)).toEqual(['Trend Line 1', 'Support', 'Trend Line 3', 'Trend Line 4'])
    // The highest one goes: the next takes that number again, as it isn't on the chart.
    layer.removeDrawings([layer.listDrawings()[3].id])
    trend(layer, 40)
    expect(names(layer)).toEqual(['Trend Line 1', 'Support', 'Trend Line 3', 'Trend Line 4'])
    // A blank name goes back to a numbered one when the drawing is next named: it's just unnamed until then.
    layer.renameDrawing(layer.listDrawings()[1].id, '   ')
    expect(names(layer)[1]).toBeUndefined()
  })

  it('a clone or a copy takes the next number, and keeps a name given by hand', () => {
    const { layer } = newLayer()
    trend(layer)
    trend(layer, 10)
    const [first, second] = layer.listDrawings()
    layer.renameDrawing(second.id, 'Resistance')
    layer.cloneDrawings([first.id])
    expect(names(layer)).toEqual(['Trend Line 1', 'Resistance', 'Trend Line 2'])
    layer.cloneDrawings([second.id])
    expect(names(layer)).toEqual(['Trend Line 1', 'Resistance', 'Trend Line 2', 'Resistance'])
    // Several at once are numbered one after another.
    layer.selectIds([first.id, layer.listDrawings()[2].id])
    layer.duplicateSelected()
    expect(names(layer).slice(4)).toEqual(['Trend Line 3', 'Trend Line 4'])
    // Copy and paste likewise.
    layer.selectIds([first.id])
    layer.copySelection()
    layer.pasteClipboard()
    expect(names(layer).at(-1)).toBe('Trend Line 5')
  })
})

/** A trend line as an older version stored it: no name. */
function stored(id: string, kind: DrawingKind = 'trend-line', extra: Partial<TrendLineDrawing> = {}): Drawing {
  const shape = kind === 'horizontal-line' ? { price: 100 } : { a: { time: 0, price: 100 }, b: { time: 60_000, price: 110 } }
  return {
    id, kind, ...shape,
    lineColor: 'hsl(220 95% 52%)', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false, ...extra,
  } as unknown as Drawing
}

describe('drawings made before names were numbered, and the market list', () => {
  let storage: Map<string, string>
  let layers: DrawingLayer[]
  const keyOf = (scope: string): string => `candl-charts-drawings:${encodeURIComponent(scope.toLocaleLowerCase())}`

  beforeEach(() => {
    storage = new Map()
    layers = []
    vi.stubGlobal('localStorage', {
      get length() { return storage.size },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })
  })
  afterEach(() => {
    for (const layer of layers) layer.destroy()
    vi.unstubAllGlobals()
  })
  const open = (scope: string): DrawingLayer => {
    const layer = new DrawingLayer({ getCandles: () => [], intervalMs: 60_000, storageScope: scope })
    layers.push(layer)
    return layer
  }

  it('are numbered in the order they were made, once, and kept', () => {
    storage.set(keyOf('Example Futures:BTCUSDT'), JSON.stringify([stored('a'), stored('b', 'horizontal-line'), stored('c'), stored('d', 'trend-line', { name: 'Mine' }), stored('e')]))
    const layer = open('Example Futures:BTCUSDT')
    expect(names(layer)).toEqual(['Trend Line 1', 'Horizontal Line 1', 'Trend Line 2', 'Mine', 'Trend Line 3'])
    // Written back, so they read the same everywhere and they're saved.
    expect((JSON.parse(storage.get(keyOf('Example Futures:BTCUSDT')) ?? '[]') as Drawing[]).map((drawing) => drawing.name)).toEqual(['Trend Line 1', 'Horizontal Line 1', 'Trend Line 2', 'Mine', 'Trend Line 3'])
    // A copy goes on from there.
    layer.selectIds(['a'])
    layer.duplicateSelected()
    expect(names(layer).at(-1)).toBe('Trend Line 4')
  })

  it('each market numbers on its own', () => {
    storage.set(keyOf('Example Futures:BTCUSDT'), JSON.stringify([stored('a'), stored('b')]))
    storage.set(keyOf('Example Futures:ETHUSDT'), JSON.stringify([stored('c')]))
    expect(names(open('Example Futures:BTCUSDT'))).toEqual(['Trend Line 1', 'Trend Line 2'])
    expect(names(open('Example Futures:ETHUSDT'))).toEqual(['Trend Line 1'])
  })

  it('lists every market that has drawings, the most first (then by name); a market open in a chart is read from it', () => {
    storage.set(keyOf('Example Futures:BTCUSDT'), JSON.stringify([stored('a'), stored('b')]))
    storage.set(keyOf('Example Futures:ETHUSDT'), JSON.stringify([stored('c'), stored('d'), stored('e')]))
    storage.set(keyOf('Example Spot:SOLUSDT'), JSON.stringify([stored('f')]))
    storage.set(keyOf('Example Spot:EMPTY'), '[]')
    storage.set('candl.other.v1', '"x"')
    const live = open('Example Futures:BTCUSDT')
    // One more, made in the chart: the list reads the chart's copy.
    live.selectIds(['a'])
    live.duplicateSelected()
    const markets = listWorkspaceDrawings()
    expect(markets.map((market) => [market.scope, market.drawings.length])).toEqual([
      ['example futures:btcusdt', 3],
      ['example futures:ethusdt', 3],
      ['example spot:solusdt', 1],
    ])
  })

  it('removes a market’s drawings: from storage when no chart has it, through the chart (one undo step) when one does', () => {
    storage.set(keyOf('Example Futures:BTCUSDT'), JSON.stringify([stored('a'), stored('b')]))
    storage.set(keyOf('Example Futures:ETHUSDT'), JSON.stringify([stored('c')]))
    const live = open('Example Futures:BTCUSDT')
    removeScopeDrawings('example futures:ethusdt')
    expect(storage.get(keyOf('Example Futures:ETHUSDT'))).toBe('[]')
    expect(listWorkspaceDrawings().map((market) => market.scope)).toEqual(['example futures:btcusdt'])
    removeScopeDrawings('example futures:btcusdt')
    expect(live.listDrawings()).toEqual([])
    flushDrawingWrites()
    expect(storage.get(keyOf('Example Futures:BTCUSDT'))).toBe('[]')
    expect(live.undo()).toBe(true)
    expect(live.listDrawings()).toHaveLength(2)
  })
})
