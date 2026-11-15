import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultTemplatePayload, extractDrawingSettings } from '../templates/drawing-template'
import { DEFAULT_DRAWING_STYLE } from './defaults'
import type { DrawingLayer } from './drawing-layer'
import { jsonBytes, loadToolDefaults, MAX_DEFAULTS_BYTES, MAX_TOOL_DEFAULT_BYTES, rememberToolStyle, sanitizeToolDefaults, styleOf, styledWithToolDefault, TOOL_DEFAULTS_KEY, toolDefaultFor } from './tool-defaults'
import { newDrawingOf } from './drawing-settings'
import { newLayer } from './tools/test-support'
import type { Drawing, DrawingKind, FibonacciLevel, TrendLineDrawing } from './types'

// a tool starts a new drawing in the style it was last given.

let storage: Map<string, string>

beforeEach(() => {
  storage = new Map()
  vi.stubGlobal('localStorage', {
    get length() { return storage.size },
    key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

const place = (layer: DrawingLayer, tool: DrawingKind, steps: Array<['down' | 'move' | 'up', number, number]>): Drawing => {
  layer.setTool(tool)
  for (const [kind, x, y] of steps) {
    if (kind === 'down') layer.pointerDown(x, y)
    else if (kind === 'move') {
      layer.hover(x, y)
      layer.pointerMove(x, y)
    } else layer.pointerUp(x, y)
  }
  return layer.getSelected()!
}
const trend = (layer: DrawingLayer, at = 0): TrendLineDrawing => place(layer, 'trend-line', [['down', 207 + at, 300], ['move', 300 + at, 250], ['up', 407 + at, 200]]) as TrendLineDrawing
const rectangle = (layer: DrawingLayer): Drawing => place(layer, 'rectangle', [['down', 207, 300], ['move', 300, 250], ['up', 407, 200]])
const stored = (): Record<string, unknown> => JSON.parse(storage.get(TOOL_DEFAULTS_KEY) ?? '{}') as Record<string, unknown>

describe('what a new drawing starts in', () => {
  it('the tool’s built-in style when nothing was remembered', () => {
    const { layer } = newLayer()
    const first = trend(layer)
    expect(first).toMatchObject({ lineColor: DEFAULT_DRAWING_STYLE.lineColor, lineWidth: 1, lineStyle: 'solid' })
    expect(toolDefaultFor('trend-line')).toBeNull()
  })

  it('the style it was last given: its colour and width on the next one', () => {
    const { layer } = newLayer()
    trend(layer)
    layer.updateSelected({ lineColor: '#e53935', lineWidth: 2 })
    const next = trend(layer, 20)
    expect(next).toMatchObject({ lineColor: '#e53935', lineWidth: 2 })
    // The one made before keeps what it has, and the next-but-one follows the latest change.
    layer.updateSelected({ lineColor: '#43a047', lineStyle: 'dashed' })
    expect(trend(layer, 40)).toMatchObject({ lineColor: '#43a047', lineWidth: 2, lineStyle: 'dashed' })
  })

  it('stays after a reload: a new layer reads it from the store', () => {
    const first = newLayer()
    trend(first.layer)
    first.layer.updateSelected({ lineColor: '#e53935', lineWidth: 3 })
    first.layer.destroy()
    const second = newLayer()
    expect(trend(second.layer)).toMatchObject({ lineColor: '#e53935', lineWidth: 3 })
  })

  it('each tool has its own', () => {
    const { layer } = newLayer()
    trend(layer)
    layer.updateSelected({ lineColor: '#e53935', lineWidth: 4 })
    const box = rectangle(layer)
    expect(box).toMatchObject({ lineColor: DEFAULT_DRAWING_STYLE.lineColor, lineWidth: 1 })
    layer.updateSelected({ lineColor: '#8e24aa' })
    expect(trend(layer, 20)).toMatchObject({ lineColor: '#e53935', lineWidth: 4 })
    expect(rectangle(layer)).toMatchObject({ lineColor: '#8e24aa' })
  })

  it('a lock, a rename or a move is no restyle: the style stays as it was last given', () => {
    const { layer } = newLayer()
    const old = trend(layer)
    layer.updateSelected({ lineColor: '#e53935' })
    trend(layer, 20)
    layer.updateSelected({ lineColor: '#43a047' })
    // Back to the first (red) one: locking and renaming it must not make red the style again.
    layer.selectIds([old.id])
    layer.updateSelected({ locked: true })
    layer.renameDrawing(old.id, 'Support')
    layer.nudgeSelected(1, 0)
    expect(trend(layer, 40)).toMatchObject({ lineColor: '#43a047' })
  })

  it('copies and pasted drawings keep their own style and leave the tool’s alone', () => {
    const { layer } = newLayer()
    const first = trend(layer)
    layer.updateSelected({ lineColor: '#e53935' })
    layer.cloneDrawings([first.id])
    layer.updateSelected({ lineColor: '#fb8c00' })
    expect(trend(layer, 20)).toMatchObject({ lineColor: '#fb8c00' })
    layer.selectIds([first.id])
    layer.copySelection()
    layer.pasteClipboard()
    expect(layer.getSelected()).toMatchObject({ lineColor: '#e53935' })
    expect(trend(layer, 40)).toMatchObject({ lineColor: '#fb8c00' })
  })
})

describe('a settings dialog: Cancel puts the style back, Ok keeps it', () => {
  it('Cancel leaves the tool’s style as it was; Ok makes what was edited the style', () => {
    const { layer } = newLayer()
    trend(layer)
    layer.updateSelected({ lineColor: '#e53935' })
    // Edits apply live while the dialog is open, but they're no style until Ok.
    const cancelled = layer.beginSettingsSession()!
    layer.updateSelectedWith((drawing) => { drawing.lineColor = '#43a047' })
    layer.updateSelected({ lineWidth: 4 })
    expect(toolDefaultFor('trend-line')).toMatchObject({ settings: { line: { color: '#e53935' } } })
    layer.cancelSettingsSession(cancelled)
    expect(trend(layer, 20)).toMatchObject({ lineColor: '#e53935', lineWidth: 1 })
    const kept = layer.beginSettingsSession()!
    layer.updateSelectedWith((drawing) => { drawing.lineColor = '#43a047' })
    layer.updateSelected({ lineWidth: 4 })
    layer.commitSettingsSession(kept)
    expect(trend(layer, 40)).toMatchObject({ lineColor: '#43a047', lineWidth: 4 })
  })
})

describe('a dialog that edits live without a settings session (the Fibonacci and Elliott ones)', () => {
  it('holds the style back until it’s kept: Done remembers what it did, Cancel leaves the tool’s style as it was', () => {
    const { layer } = newLayer()
    trend(layer)
    layer.updateSelected({ lineColor: '#e53935' })
    const cancelled = layer.holdStyle()!
    layer.updateSelected({ lineColor: '#43a047', lineWidth: 4 })
    expect(toolDefaultFor('trend-line')).toMatchObject({ settings: { line: { color: '#e53935' } } })
    // Cancel puts the drawing back, then lets go of the hold without keeping anything.
    layer.updateSelected({ lineColor: '#e53935', lineWidth: 1 })
    cancelled(false)
    expect(trend(layer, 20)).toMatchObject({ lineColor: '#e53935', lineWidth: 1 })
    const kept = layer.holdStyle()!
    layer.updateSelected({ lineColor: '#43a047', lineWidth: 4 })
    kept(true)
    expect(trend(layer, 40)).toMatchObject({ lineColor: '#43a047', lineWidth: 4 })
  })

  it('has nothing to hold when nothing is picked', () => {
    const { layer } = newLayer()
    expect(layer.holdStyle()).toBeNull()
  })
})

describe('templates and Apply defaults', () => {
  it('a template applied to a drawing is its tool’s style from then on; the built-in style forgets it', () => {
    const { layer } = newLayer()
    const first = trend(layer)
    const red = { ...first, lineColor: '#e53935', lineWidth: 3 } as Drawing
    layer.applySelectedTemplate(extractDrawingSettings(red)!)
    expect(trend(layer, 20)).toMatchObject({ lineColor: '#e53935', lineWidth: 3 })
    expect(Object.keys(stored())).toEqual(['trend-line'])
    // Apply defaults on a drawing: it's built-in again, and so is what new ones start in.
    layer.selectIds([first.id])
    layer.applySelectedTemplate(defaultTemplatePayload('trend-line')!)
    expect(stored()).toEqual({})
    expect(trend(layer, 40)).toMatchObject({ lineColor: DEFAULT_DRAWING_STYLE.lineColor, lineWidth: 1 })
  })
})

describe('what is kept', () => {
  it('never what belongs to one drawing: its points, a position’s prices, its text, its name', () => {
    const position = newDrawingOf('long-position') as Drawing & { a: { time: number; price: number }; target: number; stop: number; name?: string }
    position.a = { time: 1_700_000_000_000, price: 12345.678 }
    position.target = 13579.246
    position.stop = 11111.222
    position.name = 'Secret position'
    position.lineColor = '#e53935'
    expect(rememberToolStyle(position)).toBe(true)
    const text = JSON.stringify(stored())
    for (const own of ['12345.678', '13579.246', '11111.222', '1700000000000', 'Secret position']) expect(text).not.toContain(own)
    // A new one has its own prices, in the style.
    const fresh = newDrawingOf('long-position') as typeof position
    const styled = styledWithToolDefault(fresh) as typeof position
    expect(styled.lineColor).toBe('#e53935')
    expect([styled.a, styled.target, styled.stop]).toEqual([fresh.a, fresh.target, fresh.stop])
  })

  it('a text drawing keeps its style, not its text', () => {
    const note = newDrawingOf('text') as Drawing & { text: string; bold: boolean }
    note.text = 'Meet at the open'
    note.bold = true
    expect(rememberToolStyle(note)).toBe(true)
    expect(JSON.stringify(stored())).not.toContain('Meet at the open')
    const fresh = styledWithToolDefault(newDrawingOf('text') as Drawing & { text: string; bold: boolean })
    expect(fresh.bold).toBe(true)
    expect(fresh.text).toBe((newDrawingOf('text') as Drawing & { text: string }).text)
  })

  it('only a style that differs from the built-in one, and nothing again when it hasn’t changed', () => {
    const line = newDrawingOf('trend-line')!
    expect(rememberToolStyle(line)).toBe(false)
    expect(storage.has(TOOL_DEFAULTS_KEY)).toBe(false)
    line.lineColor = '#e53935'
    expect(rememberToolStyle(line)).toBe(true)
    expect(rememberToolStyle(line)).toBe(false)
    line.lineColor = DEFAULT_DRAWING_STYLE.lineColor
    expect(rememberToolStyle(line)).toBe(true)
    expect(stored()).toEqual({})
  })

  it('a Fibonacci tool’s levels', () => {
    const { layer } = newLayer()
    const fib = place(layer, 'fibonacci-retracement', [['down', 207, 400], ['move', 400, 300], ['up', 607, 200]]) as Drawing & { levels: FibonacciLevel[] }
    const custom = fib.levels.map((level, index) => ({ ...level, visible: index % 2 === 0, color: index === 1 ? '#e53935' : level.color }))
    custom.push({ ...fib.levels[0], id: 'extra', value: 1.5 })
    layer.updateSelectedFibonacciLevels(custom)
    // As the levels are kept (in order of value).
    const kept = (layer.getSelected() as typeof fib).levels.map((level) => [level.value, level.visible, level.color])
    expect(kept).toHaveLength(custom.length)
    expect(kept.some(([value, visible]) => value === 1.5 && visible === true)).toBe(true)
    const next = place(layer, 'fibonacci-retracement', [['down', 207, 450], ['move', 400, 350], ['up', 607, 250]]) as typeof fib
    expect(next.levels.map((level) => [level.value, level.visible, level.color])).toEqual(kept)
    expect(styleOf(next)).not.toBe('')
  })
})

describe('the size of what is kept (the stored size limits)', () => {
  /** An older Fibonacci tool's drawing with `count` levels, each with `color`. */
  const fibWith = (kind: 'fibonacci-retracement' | 'fibonacci-extension' | 'fibonacci-time-zones', count: number, color = '#e53935') => {
    const fib = newDrawingOf(kind) as Drawing & { levels: FibonacciLevel[] }
    fib.levels = Array.from({ length: count }, (_, index) => ({ id: `l${index}`, value: index / 100, color, fillOpacity: 0.12, visible: true }))
    return fib
  }
  const bytes = (text: string) => new TextEncoder().encode(text).length

  it('a tool’s style past 32 kB isn’t kept, and what was kept stays: the older Fibonacci tools past some 250 levels', () => {
    const line = newDrawingOf('trend-line')!
    line.lineColor = '#e53935'
    expect(rememberToolStyle(line)).toBe(true)
    // The most levels whose style fits, found with the real payload.
    let most = 1
    while (jsonBytes(extractDrawingSettings(fibWith('fibonacci-retracement', most + 1))) <= MAX_TOOL_DEFAULT_BYTES) most += 1
    expect(most).toBeGreaterThan(200)
    expect(rememberToolStyle(fibWith('fibonacci-retracement', most))).toBe(true)
    const fitting = storage.get(TOOL_DEFAULTS_KEY)!
    expect((JSON.parse(fitting) as Record<string, { settings: { levels: unknown[] } }>)['fibonacci-retracement'].settings.levels).toHaveLength(most)
    // One level more: not kept; new ones go on starting in the style kept before.
    expect(rememberToolStyle(fibWith('fibonacci-retracement', most + 1))).toBe(false)
    expect(rememberToolStyle(fibWith('fibonacci-retracement', 4000))).toBe(false)
    expect(storage.get(TOOL_DEFAULTS_KEY)).toBe(fitting)
  })

  it('counts bytes as a store does, not characters', () => {
    // 150 levels whose id is two-byte text: under 32 K characters, over 32 kB.
    // (A colour can't carry it any more: only a colour is a colour,.)
    const fib = fibWith('fibonacci-extension', 150)
    fib.levels = fib.levels.map((level, index) => ({ ...level, id: `l${index}${'ü'.repeat(100)}` }))
    const text = JSON.stringify(extractDrawingSettings(fib))
    expect(text.length).toBeLessThan(MAX_TOOL_DEFAULT_BYTES)
    expect(bytes(text)).toBeGreaterThan(MAX_TOOL_DEFAULT_BYTES)
    expect(rememberToolStyle(fib)).toBe(false)
    expect(storage.has(TOOL_DEFAULTS_KEY)).toBe(false)
  })

  it('stops short of the 64 kB limit for the whole document: a style that wouldn’t fit isn’t kept, and what was kept stays', () => {
    expect(rememberToolStyle(fibWith('fibonacci-retracement', 200))).toBe(true)
    expect(rememberToolStyle(fibWith('fibonacci-extension', 200))).toBe(true)
    const before = storage.get(TOOL_DEFAULTS_KEY)!
    expect(rememberToolStyle(fibWith('fibonacci-time-zones', 200))).toBe(false)
    expect(storage.get(TOOL_DEFAULTS_KEY)).toBe(before)
    expect(bytes(before)).toBeLessThanOrEqual(MAX_DEFAULTS_BYTES)
  })
})

describe('the stored document', () => {
  it('drops what isn’t a known tool’s payload, and a payload that belongs to another tool', () => {
    const trendPayload = extractDrawingSettings({ ...newDrawingOf('trend-line')!, lineColor: '#e53935' } as Drawing)!
    const rectPayload = extractDrawingSettings({ ...newDrawingOf('rectangle')!, lineColor: '#43a047' } as Drawing)!
    expect(sanitizeToolDefaults({ 'trend-line': trendPayload, rectangle: rectPayload })).toEqual({ 'trend-line': trendPayload, rectangle: rectPayload })
    expect(sanitizeToolDefaults({ 'trend-line': rectPayload, nonsense: trendPayload, rectangle: 5 })).toEqual({})
    expect(sanitizeToolDefaults(null)).toEqual({})
    expect(sanitizeToolDefaults([trendPayload])).toEqual({})
    expect(sanitizeToolDefaults('x')).toEqual({})
  })

  it('reads a damaged one as nothing, and reads again when what’s stored changes', () => {
    storage.set(TOOL_DEFAULTS_KEY, '{not json')
    expect(loadToolDefaults()).toEqual({})
    const payload = extractDrawingSettings({ ...newDrawingOf('trend-line')!, lineColor: '#e53935' } as Drawing)!
    storage.set(TOOL_DEFAULTS_KEY, JSON.stringify({ 'trend-line': payload }))
    expect(loadToolDefaults()['trend-line']).toEqual(payload)
    storage.set(TOOL_DEFAULTS_KEY, '{}')
    expect(loadToolDefaults()).toEqual({})
  })
})
