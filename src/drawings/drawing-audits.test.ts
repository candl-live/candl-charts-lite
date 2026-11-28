import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PriceScale, TimeScale } from '../chart/scales'
import { workspaceStorage } from '../core/storage'
import type { SurfaceFrame } from '../surface/types'
import { parseDrawingsJson } from '../api/drawings'
import { normalizeDrawing, isPersistedDrawing, readDrawings, type DrawingLayer } from './drawing-layer'
import { LEGACY_STORAGE_KEY } from './drawing-layer/model'
import { DRAWING_TOOLS } from './tools/index'
import type { ToolHandle } from './tools/types'
import { candles, frame as testFrame, newLayer, T0 } from './tools/test-support'
import { changeEverything, turnEverythingOff, turnEverythingOn } from './tools/drawing-states-test-support'
import type { Drawing, DrawingKind } from './types'

// Every drawing tool, placed through the drawing layer as a user places it (a press, a
// stroke, or a zig-zag of presses until the tool is done), then:
// - its handles: a drag takes each to the pointer, undo puts the drawing back exactly and redo
//   does the drag again; dragging the body moves every handle by the drag; on a linear and a
//   log price scale;
// - drawn on other views (a log scale, zoomed far in and out, tiny and huge prices, scrolled
//   far off, a daily interval, below a log scale's prices), as placed and with everything on,
//   plain and selected, it draws without throwing and without a NaN or an infinite number
//   reaching the canvas;
// - saved and loaded again (as exportDrawings and importDrawings do), as placed, with every
//   value changed and with every switch off, it comes back the same; a copy pasted is the same
//   drawing, moved.

type Frame = SurfaceFrame
type Point = [number, number]

const KINDS = Object.keys(DRAWING_TOOLS) as DrawingKind[]
const PLOT_W = 1000
const PLOT_H = 600
const DAY = 86_400_000

/** A zig-zag across the candles (they span x 10–790), pressed in turn until the tool is done. */
const ZIGZAG: Point[] = [[150, 420], [260, 230], [360, 380], [460, 200], [560, 360], [640, 240], [700, 330], [750, 260], [780, 320]]

const layers: DrawingLayer[] = []

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
})

afterEach(() => {
  for (const layer of layers.splice(0)) {
    clear(layer)
    layer.destroy()
  }
  vi.unstubAllGlobals()
})

/** Removes every drawing, locked ones too (clearAll spares those). */
function clear(layer: DrawingLayer): void {
  layer.setDrawingsLocked(layer.exportDrawings().map((drawing) => drawing.id), false)
  layer.clearAll()
}

/** A fresh layer holding one drawing of `kind`, placed as a user places it, on `view` when given. */
function place(kind: DrawingKind, view?: Frame): { layer: DrawingLayer; frame: Frame } {
  const made = newLayer()
  const layer = made.layer
  layers.push(layer)
  const frame = view ?? made.frame
  ;(layer as unknown as { baseFrame: Frame }).baseFrame = frame
  clear(layer)
  const tool = DRAWING_TOOLS[kind]
  layer.setTool(kind)
  if (tool.placement === 'press') {
    layer.hover(400, 300)
    layer.pointerDown(400, 300)
    layer.pointerUp(400, 300)
  } else if (tool.placement === 'stroke') {
    layer.pointerDown(200, 300)
    for (let x = 210; x <= 620; x += 10) layer.pointerMove(x, 300 - Math.sin((x - 200) / 60) * 80)
    layer.pointerUp(620, 300 - Math.sin(420 / 60) * 80)
  } else {
    const [first, second] = ZIGZAG
    layer.hover(...first)
    layer.pointerDown(...first)
    layer.hover(...second)
    layer.pointerMove(...second)
    layer.pointerUp(...second)
    for (let index = 2; index < ZIGZAG.length && layer.isDrafting(); index += 1) {
      const point = ZIGZAG[index]
      layer.hover(...point)
      layer.pointerMove(...point)
      layer.pointerDown(...point)
      layer.pointerUp(...point)
    }
    if (layer.isDrafting()) layer.finishDraft()
  }
  layer.setTool('arrow')
  return { layer, frame }
}

/** The test frame (1000×600 plot, prices 0–600 over 50 bar slots) with other prices, bars or times. */
function frameWith(options: { scale?: PriceScale; view?: { start: number; end: number }; times?: number[] }): Frame {
  const frame = testFrame()
  if (options.times) {
    const ts = new TimeScale()
    ts.setTimes(options.times)
    ts.plotWidth = frame.plotWidth
    ts.view = { ...frame.ts.view }
    frame.ts = ts
    frame.timeToX = (time) => ts.timeToX(time)
    frame.xToTime = (x) => ts.xToTime(x)
  }
  if (options.view) (frame.ts as { view: { start: number; end: number } }).view = options.view
  const scale = options.scale
  if (scale) {
    frame.priceToY = (price) => scale.priceToY(price)
    frame.yToPrice = (y) => scale.yToPrice(y)
    frame.priceScale = scale
  }
  return frame
}

const LOG = (): Frame => frameWith({ scale: new PriceScale(0, 600, 10, 1000, true) })

// ----- handles --------------------------------------------------------------

/** A drag: two bar slots right (20px each, so time lands on a slot), 30px up. */
const DX = 40
const DY = -30
/** A handle this close to the pointer got there. */
const ON = 3

interface HandleFinding {
  stuck: string[]
  missed: string[]
  constrained: string[]
  undoDiffers: string[]
  redoDiffers: string[]
  body: string
  error?: string
}

const json = (drawing: Drawing | undefined): string => JSON.stringify(drawing ?? null)

function handlesOf(drawing: Drawing, frame: Frame): ToolHandle[] {
  return (DRAWING_TOOLS[drawing.kind] as unknown as { handles(d: Drawing, f: Frame, data: unknown): ToolHandle[] }).handles(drawing, frame, { candles })
}

const inPlot = (x: number, y: number): boolean => x >= 4 && x <= PLOT_W - 4 && y >= 4 && y <= PLOT_H - 4

function drag(layer: DrawingLayer, id: string, from: Point, to: Point): void {
  layer.selectIds([id])
  layer.hover(...from)
  layer.pointerDown(...from)
  layer.pointerMove((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
  layer.pointerMove(...to)
  layer.pointerUp(...to)
}

function auditHandles(kind: DrawingKind, view?: Frame): HandleFinding {
  const finding: HandleFinding = { stuck: [], missed: [], constrained: [], undoDiffers: [], redoDiffers: [], body: '' }
  const { layer, frame } = place(kind, view)
  try {
    const placed = layer.exportDrawings()[0]
    if (!placed) return { ...finding, error: 'not placed' }
    layer.selectIds([])
    const handles = handlesOf(placed, frame)
    for (const handle of handles) {
      const name = handle.role
      const sign = inPlot(handle.x + DX, handle.y + DY) ? 1 : -1
      const target: Point = [handle.x + DX * sign, handle.y + DY * sign]
      if (!inPlot(handle.x, handle.y) || !inPlot(...target)) continue
      drag(layer, placed.id, [handle.x, handle.y], target)
      const after = layer.exportDrawings()[0]
      if (json(after) === json(placed)) {
        finding.stuck.push(name)
        continue
      }
      const moved = handlesOf(after, frame).find((other) => other.role === name)
      if (moved) {
        const reached = Math.hypot(moved.x - target[0], moved.y - target[1]) <= ON
        const vertical = Math.abs(moved.x - handle.x) <= 1 && Math.abs(moved.y - target[1]) <= ON
        const horizontal = Math.abs(moved.y - handle.y) <= 1 && Math.abs(moved.x - target[0]) <= ON
        if (!reached && (vertical || horizontal)) finding.constrained.push(`${name} (${vertical ? 'up/down' : 'left/right'})`)
        else if (!reached) finding.missed.push(`${name} → off by ${Math.round(moved.x - target[0])},${Math.round(moved.y - target[1])}`)
      }
      layer.undo()
      layer.selectIds([])
      if (json(layer.exportDrawings()[0]) !== json(placed)) finding.undoDiffers.push(name)
      layer.redo()
      if (json(layer.exportDrawings()[0]) !== json(after)) finding.redoDiffers.push(name)
      layer.undo()
      layer.selectIds([])
    }
    // The body: the first spot (2px grid) that picks it, clear of every handle.
    let grab: Point | null = null
    for (let y = 8; y < PLOT_H - 8 && !grab; y += 2) {
      for (let x = 8; x < PLOT_W - 8 && !grab; x += 2) {
        if (handles.some((handle) => Math.hypot(handle.x - x, handle.y - y) < 20)) continue
        if (inPlot(x + DX, y + DY) && layer.drawingAt(x, y) === placed.id) grab = [x, y]
      }
    }
    if (!grab) finding.body = 'nowhere to grab it'
    else {
      drag(layer, placed.id, grab, [grab[0] + DX, grab[1] + DY])
      const after = layer.exportDrawings()[0]
      if (json(after) === json(placed)) finding.body = 'did not move'
      else {
        const shifted = handlesOf(after, frame)
        const off = handles.filter((handle, index) => {
          const moved = shifted[index]
          return !moved || Math.hypot(moved.x - handle.x - DX, moved.y - handle.y - DY) > 1
        }).map((handle) => handle.role)
        if (off.length > 0) finding.body = `handles not moved with it: ${off.join(', ')}`
      }
      layer.undo()
      layer.selectIds([])
      if (json(layer.exportDrawings()[0]) !== json(placed)) finding.body += `${finding.body ? '; ' : ''}undo left it changed`
    }
    return finding
  } catch (error) {
    return { ...finding, error: String(error) }
  }
}

function summary(finding: HandleFinding): string {
  const parts: string[] = []
  for (const key of ['stuck', 'missed', 'undoDiffers', 'redoDiffers'] as const) {
    if (finding[key].length > 0) parts.push(`${key}: ${finding[key].join('; ')}`)
  }
  if (finding.body) parts.push(`body: ${finding.body}`)
  if (finding.error) parts.push(`error: ${finding.error}`)
  return parts.join(' | ')
}

// What differs on purpose: a vertical line's handle sits at a fixed height, not at a price; a
// horizontal line's at a fixed x; VWAP's handle is the VWAP at its anchor, a regression
// channel's ends are the regression's; a rotated rectangle's width handle moves square to its
// length, and the turn handle turns it.
const BY_DESIGN: Record<string, string> = {
  'vertical-line': 'body: handles not moved with it: vertical',
  'horizontal-line': 'body: handles not moved with it: horizontal',
  'anchored-vwap': 'body: handles not moved with it: a',
  'regression-channel': 'missed: a → off by 0,37; b → off by 0,34 | body: handles not moved with it: a, b',
  'rotated-rectangle': 'missed: c → off by -24,40; rotate → off by -34,34',
}

// On a log scale, as on a linear one. Open: a channel keeps its width as one price offset,
// found along its base in price, so on a log scale its second line misses the press that
// placed it and isn't parallel on screen.
const BY_DESIGN_LOG: Record<string, string> = {
  'vertical-line': 'body: handles not moved with it: vertical',
  'horizontal-line': 'body: handles not moved with it: horizontal',
  'anchored-vwap': 'body: handles not moved with it: a',
  'regression-channel': 'missed: a → off by 0,33; b → off by 0,32 | body: handles not moved with it: a, b',
  'rotated-rectangle': 'missed: c → off by -24,40; rotate → off by -34,34',
  'parallel-channel': 'missed: top-mid → off by -40,-6 | body: handles not moved with it: bottom-start, bottom-mid, bottom-end',
  'fibonacci-channel': 'body: handles not moved with it: c',
}

describe('every drawing’s handles', () => {
  it('drag to the pointer, undo and redo cleanly, and move with the body', () => {
    const differences = Object.fromEntries(KINDS.map((kind) => [kind, summary(auditHandles(kind))] as const).filter(([, text]) => text !== ''))
    expect(differences).toEqual(BY_DESIGN)
  })

  it('do the same on a log price scale', () => {
    const differences = Object.fromEntries(KINDS.map((kind) => [kind, summary(auditHandles(kind, LOG()))] as const).filter(([, text]) => text !== ''))
    expect(differences).toEqual(BY_DESIGN_LOG)
  })
})

// ----- drawing on other views ------------------------------------------------

/** A 2D context that notes every call or setting given a NaN or infinite number. */
function checkedContext(bad: Set<string>): CanvasRenderingContext2D {
  const isBad = (value: unknown): boolean => typeof value === 'number' && !Number.isFinite(value)
  const state: Record<string | symbol, unknown> = {
    globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', strokeStyle: '#000', fillStyle: '#000',
    textAlign: 'start', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', lineDashOffset: 0,
  }
  const gradient = { addColorStop: () => undefined }
  return new Proxy({}, {
    get(_target, prop) {
      if (prop in state) return state[prop]
      return (...args: unknown[]) => {
        if (args.some(isBad)) bad.add(String(prop))
        if (prop === 'measureText') return { width: String(args[0]).length * 7, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }
        if (prop === 'getLineDash') return []
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return gradient
        if (prop === 'getTransform') return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
        return undefined
      }
    },
    set(_target, prop, value) {
      if (isBad(value)) bad.add(`${String(prop)} =`)
      state[prop] = value
      return true
    },
  }) as CanvasRenderingContext2D
}

function drawOn(layer: DrawingLayer, view: Frame, id: string): string[] {
  const problems: string[] = []
  for (const selected of [false, true]) {
    const bad = new Set<string>()
    layer.selectIds(selected ? [id] : [])
    try {
      layer.render(checkedContext(bad), view)
    } catch (error) {
      problems.push(`${selected ? 'selected: ' : ''}throws ${error instanceof Error ? error.message : String(error)}`)
    }
    if (bad.size > 0) problems.push(`${selected ? 'selected: ' : ''}NaN or ∞ in ${[...bad].sort().join(', ')}`)
  }
  layer.selectIds([])
  return problems
}

const PLACED_ON: Record<string, () => Frame> = {
  'log scale': LOG,
  'zoomed in (5 bars)': () => frameWith({ view: { start: 22, end: 27 } }),
  'zoomed out (2,000 bars)': () => frameWith({ view: { start: -1950, end: 50 } }),
  'tiny prices': () => frameWith({ scale: new PriceScale(0, 600, 0.00001, 0.00007) }),
  'huge prices': () => frameWith({ scale: new PriceScale(0, 600, 10_000_000, 70_000_000) }),
}

const DRAWN_ON: Record<string, () => Frame> = {
  'scrolled far off': () => frameWith({ view: { start: 400, end: 450 } }),
  'a daily interval': () => frameWith({ times: Array.from({ length: 40 }, (_, index) => T0 + index * DAY) }),
}

function viewProblems(kind: DrawingKind): string[] {
  const problems: string[] = []
  const note = (view: string, found: string[]): void => {
    for (const problem of found) problems.push(`${view}: ${problem}`)
  }
  for (const everything of [false, true]) {
    const suffix = everything ? ', everything on' : ''
    for (const [name, makeView] of Object.entries(PLACED_ON)) {
      const { layer, frame } = place(kind, makeView())
      const drawing = layer.exportDrawings()[0]
      if (!drawing) {
        note(name + suffix, ['not placed'])
        continue
      }
      if (everything) {
        layer.selectIds([drawing.id])
        turnEverythingOn(layer)
      }
      note(name + suffix, drawOn(layer, frame, drawing.id))
    }
    const { layer } = place(kind)
    const drawing = layer.exportDrawings()[0]
    if (!drawing) continue
    if (everything) {
      layer.selectIds([drawing.id])
      turnEverythingOn(layer)
    }
    for (const [name, makeView] of Object.entries(DRAWN_ON)) note(name + suffix, drawOn(layer, makeView(), drawing.id))
    // Below a log scale's prices: dragged under 0 on a linear one, then the scale turned log.
    layer.selectIds([drawing.id])
    const tool = DRAWING_TOOLS[kind] as unknown as { move(drawing: Drawing, original: Drawing, dt: number, dp: number): void }
    layer.updateSelectedWith((selected) => tool.move(selected, JSON.parse(JSON.stringify(selected)) as Drawing, 0, -800))
    note(`log scale, prices below 0${suffix}`, drawOn(layer, LOG(), drawing.id))
  }
  return problems
}

describe('every drawing on the edges of the view', () => {
  it('draws without throwing and without a NaN or an infinite number reaching the canvas', () => {
    const problems = Object.fromEntries(KINDS.map((kind) => [kind, viewProblems(kind)] as const).filter(([, list]) => list.length > 0))
    expect(problems).toEqual({})
  })
})

// ----- saved and loaded again -------------------------------------------------

/** The top-level fields two drawings differ in. */
function fieldsDiffering(a: Drawing, b: Drawing): string[] {
  const canonical = (value: unknown): string => JSON.stringify(value, (_key, inner: unknown) => (inner && typeof inner === 'object' && !Array.isArray(inner)
    ? Object.fromEntries(Object.keys(inner).sort().map((key) => [key, (inner as Record<string, unknown>)[key]]))
    : inner))
  const left = a as unknown as Record<string, unknown>
  const right = b as unknown as Record<string, unknown>
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].filter((key) => canonical(left[key]) !== canonical(right[key])).sort()
}

/** `drawing` through exportDrawings' JSON into a new layer, as importDrawings puts it there. */
function reloaded(drawing: Drawing): Drawing | string {
  const parsed = parseDrawingsJson(JSON.stringify([drawing]))
  workspaceStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(parsed))
  const { layer } = newLayer()
  layers.push(layer)
  layer.reloadFromStorage()
  return layer.exportDrawings()[0] ?? 'not loaded'
}

function roundTrip(kind: DrawingKind): string[] {
  const differs: string[] = []
  for (const [state, edit] of [['as placed', null], ['every value changed', changeEverything], ['every switch off', turnEverythingOff]] as const) {
    const { layer } = place(kind)
    const placed = layer.exportDrawings()[0]
    if (!placed) return ['not placed']
    if (edit) {
      layer.selectIds([placed.id])
      edit(layer)
    }
    const drawing = layer.exportDrawings()[0]
    if (!isPersistedDrawing(drawing)) differs.push(`${state}: not a saved drawing`)
    if (fieldsDiffering(drawing, normalizeDrawing(JSON.parse(JSON.stringify(drawing)) as Drawing)).length > 0) differs.push(`${state}: changed by normalizing`)
    if (readDrawings(JSON.parse(JSON.stringify([drawing]))).length !== 1) differs.push(`${state}: refused when read`)
    // The layer it came from closes first: layers on one store share their drawings.
    clear(layer)
    layer.destroy()
    layers.splice(layers.indexOf(layer), 1)
    const back = reloaded(drawing)
    if (typeof back === 'string') differs.push(`${state} › reload: ${back}`)
    else {
      const fields = fieldsDiffering(drawing, back)
      if (fields.length > 0) differs.push(`${state} › reload: ${fields.join(', ')}`)
    }
    for (const open of layers.splice(0)) {
      clear(open)
      open.destroy()
    }
  }
  // Copy and paste: the same drawing, a new id, moved.
  const { layer } = place(kind)
  const original = layer.exportDrawings()[0]
  layer.selectIds([original.id])
  if (!layer.copySelection()) differs.push('copy: nothing copied')
  else {
    layer.pasteClipboard()
    const copy = layer.exportDrawings().find((drawing) => drawing.id !== original.id)
    if (!copy) differs.push('paste: nothing pasted')
    else {
      if (copy.kind !== original.kind) differs.push('paste: another kind')
      const fields = fieldsDiffering(original, copy).filter((field) => !['id', 'name'].includes(field))
      const geometry = Object.keys(original).filter((key) => {
        const value = (original as unknown as Record<string, unknown>)[key]
        return key === 'time' || key === 'price' || (!!value && typeof value === 'object' && 'time' in (value as object)) || (Array.isArray(value) && value.some((entry) => entry && typeof entry === 'object' && 'time' in entry))
      })
      const style = fields.filter((field) => !geometry.includes(field) && field !== 'group')
      if (style.length > 0) differs.push(`paste: ${style.join(', ')} not the original's`)
    }
  }
  return differs
}

describe('every drawing saved and loaded again', () => {
  it('comes back the same as placed, with every value changed and with every switch off; a pasted copy is the same drawing', () => {
    const differences = Object.fromEntries(KINDS.map((kind) => [kind, roundTrip(kind)] as const).filter(([, list]) => list.length > 0))
    expect(differences).toEqual({})
  })
})
