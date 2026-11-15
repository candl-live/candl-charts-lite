import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyDrawingTemplate, defaultTemplatePayload, extractDrawingSettings, validateDrawingPayload } from '../templates/drawing-template'
import { DrawingLayer } from './drawing-layer'
import { newDrawingOf, settingsFor } from './drawing-settings'
import { DRAWING_TOOLS } from './tools'
import {
  coordinatesFor,
  extendField,
  fallbackSettings,
  readRow,
  toolbarSpec,
  validateRowValue,
  validateTemplateValues,
  writeRow,
  type ValueRow,
} from './tools/settings-kit'
import type { LevelSetting, LevelsRow, TextStyleRow, ToolSettings } from './tools/types'
import type { Drawing, DrawingKind, HorizontalLineDrawing, RectangleDrawing, TrendLineDrawing } from './types'

// The settings plumbing: rows reading and writing a drawing, the settings
// session that makes a dialog's edits one undo step (or none on Cancel),
// per-kind templates, and the Coordinates tab's points.

const BASE = { lineColor: 'hsl(220 95% 52%)', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid' as const, locked: false }

function trend(overrides: Partial<TrendLineDrawing> = {}): TrendLineDrawing {
  // Named as the layer names a drawing made before names were numbered, so reading it back changes nothing.
  return { ...BASE, id: 't1', kind: 'trend-line', name: 'Trend Line 1', a: { time: 0, price: 100 }, b: { time: 60_000, price: 110 }, ...overrides }
}

function rectangle(): RectangleDrawing {
  return { ...BASE, id: 'r1', kind: 'rectangle', a: { time: 0, price: 100 }, b: { time: 60_000, price: 90 }, fillColor: 'red', fillOpacity: 0.2, background: true }
}

function row<D extends Drawing>(settings: ToolSettings<D>, id: string): ValueRow<D> {
  const found = [...settings.style, ...(settings.text ?? [])].find((entry) => entry.type !== 'group' && entry.id === id)
  if (!found || found.type === 'group') throw new Error(`no row ${id}`)
  return found
}

describe('settings rows', () => {
  const spec = DRAWING_TOOLS['trend-line'].settings as ToolSettings<TrendLineDrawing>

  it('reads defaults for fields a drawing lacks', () => {
    const drawing = trend()
    expect(readRow(drawing, row(spec, 'line'))).toEqual({ color: BASE.lineColor, width: 1, style: 'solid', opacity: 1, left: 'normal', right: 'normal' })
    expect(readRow(drawing, row(spec, 'extend'))).toBe('none')
    expect(readRow(drawing, row(spec, 'middle-point'))).toBe(false)
    expect(readRow(drawing, row(spec, 'stats'))).toEqual([])
  })

  it('writes values onto the drawing, clamped, and refuses ones that do not fit', () => {
    const drawing = trend()
    expect(writeRow(drawing, row(spec, 'line'), { color: '#ff0000', width: 9, style: 'dashed', opacity: 3, left: 'arrow', right: 'normal' })).toBe(true)
    expect(drawing).toMatchObject({ lineColor: '#ff0000', lineWidth: 4, lineStyle: 'dashed', lineOpacity: 1, leftEnd: 'arrow', rightEnd: 'normal' })
    expect(writeRow(drawing, row(spec, 'extend'), 'both')).toBe(true)
    expect(drawing).toMatchObject({ extendLeft: true, extendRight: true })
    expect(writeRow(drawing, row(spec, 'extend'), 'sideways')).toBe(false)
    expect(writeRow(drawing, row(spec, 'stats'), ['angle', 'bogus', 'price-range'])).toBe(true)
    // Kept in the options' order, unknown ones dropped.
    expect(drawing.stats).toEqual(['price-range', 'angle'])
    expect(writeRow(drawing, row(spec, 'text-style'), { color: 'red', size: 500, bold: true, italic: false, vertical: 'bottom', horizontal: 'left' })).toBe(true)
    expect(drawing).toMatchObject({ textColor: 'red', fontSize: 72, bold: true, textAlignV: 'bottom', textAlignH: 'left' })
  })

  it('reads a select from two fields through get/set', () => {
    const field = extendField<TrendLineDrawing>()
    expect(typeof field !== 'string' && field.get(trend({ extendRight: true }))).toBe('right')
  })

  it('makes a toolbar from the rows', () => {
    const rectangleSpec = DRAWING_TOOLS.rectangle.settings as ToolSettings<RectangleDrawing>
    const bar = toolbarSpec(rectangleSpec)
    expect(bar.line?.row.label).toBe('Border')
    expect(bar.line?.parts).toEqual(['color', 'width', 'style'])
    expect(bar.fill?.id).toBe('background')
    expect(bar.text?.parts).toEqual(['color'])
    expect(bar.toggles).toEqual([])
  })

  it('stands in for tools without a spec with the controls they always had', () => {
    const shape = DRAWING_TOOLS.ellipse.create({ id: 'e', ...BASE }, { time: 0, price: 0 }, { intervalMs: 60_000, frame: null, x: 0 }) as Drawing
    const shapeBar = toolbarSpec(fallbackSettings(shape, false))
    expect(shapeBar.fill?.id).toBe('background')
    expect(shapeBar.toggles.map((toggle) => toggle.label)).toEqual(['Background'])
    const channel = newDrawingOf('parallel-channel') as Drawing
    expect(toolbarSpec(settingsFor(channel)).toggles.map((toggle) => toggle.label)).toEqual(['Midline'])
  })
})

describe('levels and text-wrap rows', () => {
  type Leveled = TrendLineDrawing & { levels?: LevelSetting[]; wrap?: boolean; wrapWidth?: number }
  const levels: LevelsRow<Leveled> = { type: 'levels', id: 'levels', label: 'Levels', value: 'levels', width: true, style: true }

  it('reads a missing or broken table as empty', () => {
    expect(readRow(trend() as Leveled, levels)).toEqual([])
    expect(readRow({ ...trend(), levels: 'nope' } as unknown as Leveled, levels)).toEqual([])
  })

  it('validates each level, clamping widths and keeping labels', () => {
    expect(validateRowValue(levels, [{ on: true, value: 0.5, color: '' }])).toBeUndefined()
    expect(validateRowValue(levels, Array.from({ length: 49 }, () => ({ on: true, value: 1, color: 'red' })))).toBeUndefined()
    expect(validateRowValue(levels, [{ on: false, value: 1, color: 'red', width: 9, style: 'dotted', label: '1×2' }]))
      .toEqual([{ on: false, value: 1, color: 'red', width: 4, style: 'dotted', label: '1×2' }])
    const drawing = trend() as Leveled
    writeRow(drawing, levels, [{ on: true, value: 0.618, color: 'gold', width: 2, style: 'dashed' }])
    expect(readRow(drawing, levels)).toEqual([{ on: true, value: 0.618, color: 'gold', width: 2, style: 'dashed' }])
  })

  it('reads and writes text wrap when the row binds it', () => {
    const row: TextStyleRow<Leveled> = { type: 'textStyle', id: 'text-style', label: 'Text', wrap: 'wrap', wrapWidth: 'wrapWidth' }
    const drawing = trend() as Leveled
    expect(readRow(drawing, row)).toMatchObject({ wrap: false, wrapWidth: 200 })
    writeRow(drawing, row, { color: 'red', size: 14, bold: false, italic: false, wrap: true, wrapWidth: 5 })
    expect(drawing).toMatchObject({ wrap: true, wrapWidth: 40 })
  })
})

describe('coordinates', () => {
  it('moves the point the row is for, and only the parts typed', () => {
    const drawing = trend()
    const coordinates = coordinatesFor(settingsFor(drawing), drawing)!
    expect(coordinates.get(drawing)).toEqual([{ time: 0, price: 100 }, { time: 60_000, price: 110 }])
    coordinates.set(drawing, 1, { price: 150 })
    expect(drawing.b).toEqual({ time: 60_000, price: 150 })
    expect(drawing.a).toEqual({ time: 0, price: 100 })
    coordinates.set(drawing, 0, { time: 120_000 })
    expect(drawing.a).toEqual({ time: 120_000, price: 100 })
  })

  it('edits a lone price, and a points list', () => {
    const line: HorizontalLineDrawing = { ...BASE, id: 'h', kind: 'horizontal-line', price: 5 }
    const coordinates = coordinatesFor(settingsFor(line), line)!
    expect(coordinates.get(line)).toEqual([{ price: 5 }])
    coordinates.set(line, 0, { price: 7 })
    expect(line.price).toBe(7)
    const wave = newDrawingOf('elliott-impulse') as Drawing & { points: { time: number; price: number }[] }
    wave.points = [{ time: 0, price: 1 }, { time: 1, price: 2 }]
    const waveCoordinates = coordinatesFor(settingsFor(wave), wave)!
    waveCoordinates.set(wave, 1, { price: 9 })
    expect(wave.points).toEqual([{ time: 0, price: 1 }, { time: 1, price: 9 }])
  })
})

describe('templates for any kind', () => {
  it('every kind has a default drawing and a default template', () => {
    for (const kind of Object.keys(DRAWING_TOOLS) as DrawingKind[]) {
      expect(newDrawingOf(kind), kind).not.toBeNull()
      expect(defaultTemplatePayload(kind), kind).not.toBeNull()
    }
  })

  it('round-trips a trend line template, leaving geometry and text alone', () => {
    const source = trend({ lineColor: '#123456', extendRight: true, middlePoint: true, stats: ['bars'], text: 'mine' })
    const payload = extractDrawingSettings(source)!
    expect(payload).toMatchObject({ family: 'tool', drawingKind: 'trend-line' })
    // Through a file: validated, then applied.
    const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
    expect(decoded.ok).toBe(true)
    const target = trend({ id: 't2', a: { time: 5, price: 5 }, text: 'theirs' })
    const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload)!
    expect(applied).toMatchObject({ lineColor: '#123456', extendRight: true, extendLeft: false, middlePoint: true, stats: ['bars'] })
    expect(applied.a).toEqual({ time: 5, price: 5 })
    expect(applied.text).toBe('theirs')
    expect(applied.id).toBe('t2')
  })

  it('fits only its own kind', () => {
    const payload = extractDrawingSettings(trend())!
    expect(applyDrawingTemplate(rectangle(), payload)).toBeNull()
  })

  it('rejects uploads naming an unknown tool or carrying nothing usable, and drops misfits', () => {
    expect(validateDrawingPayload({ family: 'tool', drawingKind: 'teapot', settings: {} }).ok).toBe(false)
    expect(validateDrawingPayload({ family: 'tool', drawingKind: 'trend-line', settings: { line: 'red' } }).ok).toBe(false)
    const spec = DRAWING_TOOLS['trend-line'].settings as ToolSettings<TrendLineDrawing>
    expect(validateTemplateValues(spec, { extend: 'left', 'middle-point': 'yes', __proto__: 1 })).toEqual({ extend: 'left' })
  })
})

describe('settings session', () => {
  let storage: Map<string, string>
  let layers: DrawingLayer[] = []

  beforeEach(() => {
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })
  })

  afterEach(() => {
    // Layers on one key share their history until the last one closes.
    for (const layer of layers) layer.destroy()
    layers = []
    vi.unstubAllGlobals()
  })

  function layerWith(drawing: Drawing): DrawingLayer {
    storage.set('candl-charts-drawings:scope', JSON.stringify([drawing]))
    const layer = new DrawingLayer({ getCandles: () => [], intervalMs: 60_000, storageScope: 'scope' })
    layer.selectIds([drawing.id])
    layers.push(layer)
    return layer
  }

  it('Ok leaves every edit as one undo step', () => {
    const layer = layerWith(trend())
    const session = layer.beginSettingsSession()!
    layer.updateSelected({ lineColor: '#ff0000' })
    layer.updateSelectedWith((drawing) => { (drawing as TrendLineDrawing).middlePoint = true })
    layer.updateSelected({ lineWidth: 3 })
    layer.commitSettingsSession(session)
    expect(layer.getSelected()).toMatchObject({ lineColor: '#ff0000', lineWidth: 3, middlePoint: true })
    expect(layer.undo()).toBe(true)
    expect(layer.getSelected()).toEqual(trend())
    expect(layer.undo()).toBe(false)
    expect(layer.redo()).toBe(true)
    expect(layer.getSelected()).toMatchObject({ lineColor: '#ff0000', lineWidth: 3 })
  })

  it('Cancel puts everything back and leaves no undo step', () => {
    const layer = layerWith(trend())
    layer.updateSelected({ lineWidth: 2 })
    layer.undo()
    layer.selectIds(['t1'])
    const session = layer.beginSettingsSession()!
    layer.updateSelected({ lineColor: '#ff0000' })
    layer.applySelectedTemplate(extractDrawingSettings(trend({ lineStyle: 'dotted' }))!)
    layer.cancelSettingsSession(session)
    expect(layer.getSelected()).toEqual(trend())
    expect(layer.undo()).toBe(false)
    // The redo step from before the dialog is still there.
    expect(layer.redo()).toBe(true)
    expect(layer.getSelected()).toMatchObject({ lineWidth: 2 })
  })

  it('records nothing when the edits cancel out', () => {
    const layer = layerWith(trend())
    const session = layer.beginSettingsSession()!
    layer.updateSelected({ lineColor: '#ff0000' })
    layer.updateSelected({ lineColor: BASE.lineColor })
    layer.commitSettingsSession(session)
    expect(layer.undo()).toBe(false)
  })

  it('keeps the steps before it', () => {
    const layer = layerWith(trend())
    layer.updateSelected({ lineWidth: 2 })
    const session = layer.beginSettingsSession()!
    layer.updateSelected({ lineWidth: 3 })
    layer.updateSelected({ lineWidth: 4 })
    layer.commitSettingsSession(session)
    layer.undo()
    expect(layer.getSelected()?.lineWidth).toBe(2)
    layer.undo()
    expect(layer.getSelected()?.lineWidth).toBe(1)
  })
})

