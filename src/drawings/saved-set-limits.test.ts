import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceFrame } from '../surface/types'
import { validateDrawingPayload } from '../templates/drawing-template'
import { DrawingLayer, isPersistedDrawing, MAX_DRAWINGS, MAX_DRAWINGS_JSON, MAX_LINE_WIDTH, parseDrawings, readDrawings } from './drawing-layer'
import { MAX_FIBONACCI_LEVELS } from './fibonacci'
import { scopedStorageKey } from './storage-key'
import { DRAWING_TOOLS } from './tools'
import { wrapText } from './tools/annotation-shared'
import { BRUSH_MAX_POINTS } from './tools/brush'
import { MAX_PATH_POINTS } from './tools/shapes-shared'
import { candles, frame, HOUR, recordingContext, T0, type Trace } from './tools/test-support'
import type { Drawing } from './types'

// A saved set can come from anywhere (a host's import, another tab, a
// hand-edited file). Each entry is checked on its own, sizes are capped, and
// one drawing that can't be read or drawn costs only itself.

const SCOPE = 'Example:LIMITS'
const KEY = scopedStorageKey(SCOPE)
const base = (id: string): Record<string, unknown> => ({ id, lineColor: '#ff0000', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false })
const at = (index: number, price: number): { time: number; price: number } => ({ time: T0 + index * HOUR, price })
const line = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ ...base(id), kind: 'trend-line', a: at(5, 300), b: at(15, 320), ...extra })

let storage: Map<string, string>
let layers: DrawingLayer[]

beforeEach(() => {
  storage = new Map()
  layers = []
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  for (const layer of layers) layer.destroy()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A chart opened on a store holding `saved`, as an import leaves it. */
function openOn(saved: unknown): DrawingLayer {
  storage.set(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved))
  const layer = new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR, storageScope: SCOPE })
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame()
  layers.push(layer)
  return layer
}

describe('a wave with a degree that is not one', () => {
  const wave = (degree: unknown): Record<string, unknown> => ({
    ...base('e1'), kind: 'elliott-corrective', degree, points: [at(5, 300), at(10, 340), at(15, 310), at(20, 360)],
  })

  it('is not read from a saved set', () => {
    expect(isPersistedDrawing(wave('minor'))).toBe(true)
    expect(isPersistedDrawing(wave('x'))).toBe(false)
    expect(isPersistedDrawing(wave('constructor'))).toBe(false)
    expect(isPersistedDrawing(wave('__proto__'))).toBe(false)
    expect(isPersistedDrawing(wave(7))).toBe(false)
    const layer = openOn([wave('x'), line('keep')])
    expect(layer.drawingIds()).toEqual(['keep'])
  })

  it('still draws, in the default degree, when it is set on a live drawing', () => {
    const layer = openOn([wave('minor')])
    ;(layer.drawings[0] as unknown as { degree: string }).degree = 'x'
    layer.touch()
    const trace: Trace = []
    expect(() => layer.render(recordingContext(trace), frame())).not.toThrow()
    expect(trace.some(([call]) => call === 'fillText')).toBe(true)
  })

  it('is not taken from a template either', () => {
    const template = (degree: string): unknown => ({
      family: 'elliott',
      settings: { lineColor: '#ff0000', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', degree, linesHidden: false, intervalVisibility: 'all' },
    })
    expect(validateDrawingPayload(template('minor')).ok).toBe(true)
    expect(validateDrawingPayload(template('constructor')).ok).toBe(false)
    expect(validateDrawingPayload(template('toString')).ok).toBe(false)
    const visibility = { family: 'elliott', settings: { lineColor: '#ff0000', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', degree: 'minor', linesHidden: false, intervalVisibility: 'constructor' } }
    expect(validateDrawingPayload(visibility).ok).toBe(false)
  })
})

describe('one bad drawing in a saved set', () => {
  it('with a field named like a built-in costs that field, not the set', () => {
    const forecast = JSON.parse(`{"id":"f1","kind":"forecast","lineColor":"#ff0000","lineOpacity":1,"lineWidth":1,"lineStyle":"dashed","locked":false,"a":{"time":${T0},"price":300},"b":{"time":${T0 + 10 * HOUR},"price":320},"source":{"__proto__":1}}`) as Record<string, unknown>
    expect(Object.keys(forecast.source as object)).toEqual(['__proto__'])
    const layer = openOn([line('before'), forecast, line('after')])
    expect(layer.drawingIds()).toEqual(['before', 'f1', 'after'])
    expect(Object.hasOwn(layer.findDrawing('f1') as object, 'source')).toBe(false)
  })

  it('whose tool throws reading it is left out alone', () => {
    const tool = DRAWING_TOOLS.rectangle as unknown as { isPersisted(value: unknown): boolean }
    vi.spyOn(tool, 'isPersisted').mockImplementation(() => {
      throw new Error('unreadable')
    })
    const rectangle = { ...base('r1'), kind: 'rectangle', a: at(5, 300), b: at(15, 320), fillColor: '#ff0000', fillOpacity: 0.2, background: true }
    expect(readDrawings([line('a'), rectangle, line('b')]).map((drawing) => drawing.id)).toEqual(['a', 'b'])
  })

  it('whose paint throws is left out of the frame, reported once, and the rest drawn', () => {
    const layer = openOn([line('good'), { ...line('bad'), kind: 'ray' }, line('also-good')])
    const ray = DRAWING_TOOLS.ray as unknown as { render(...args: unknown[]): void }
    const broken = vi.spyOn(ray, 'render').mockImplementation(() => {
      throw new Error('cannot draw')
    })
    const trend = DRAWING_TOOLS['trend-line'] as unknown as { render(...args: unknown[]): void }
    const drawn = vi.spyOn(trend, 'render')
    const trace: Trace = []
    const ctx = recordingContext(trace)
    expect(() => layer.render(ctx, frame())).not.toThrow()
    expect(drawn).toHaveBeenCalledTimes(2)
    // Every save is matched by a restore: the canvas is left as it was found.
    const count = (name: string): number => trace.filter(([call]) => call === name).length
    expect(count('save')).toBe(count('restore'))
    expect(console.warn).toHaveBeenCalledTimes(1)
    // It isn't tried again until something changes…
    layer.render(ctx, frame())
    layer.render(ctx, frame())
    expect(broken).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledTimes(1)
    // …and then it is, in case the change mended it.
    layer.selectIds(['bad'])
    layer.updateSelected({ lineColor: '#00ff00' })
    broken.mockImplementation(() => undefined)
    layer.render(ctx, frame())
    expect(broken).toHaveBeenCalledTimes(2)
  })
})

describe('sizes a saved set is read within', () => {
  const level = (index: number): Record<string, unknown> => ({ id: `l${index}`, value: index, color: '#ff0000', fillOpacity: 0.1, visible: true })
  const zones = (count: number): Record<string, unknown> => ({
    ...base('z1'), kind: 'fibonacci-time-zones', a: at(5, 300), b: at(6, 301), levels: Array.from({ length: count }, (_, index) => level(index)),
  })

  it('a level table past its limit is not a drawing', () => {
    expect(isPersistedDrawing(zones(5))).toBe(true)
    expect(isPersistedDrawing(zones(MAX_FIBONACCI_LEVELS))).toBe(true)
    expect(isPersistedDrawing(zones(MAX_FIBONACCI_LEVELS + 1))).toBe(false)
    expect(isPersistedDrawing(zones(20000))).toBe(false)
    const retracement = { ...base('r1'), kind: 'fibonacci-retracement', a: at(5, 300), b: at(15, 340), levels: Array.from({ length: 20000 }, (_, index) => level(index)) }
    expect(isPersistedDrawing(retracement)).toBe(false)
  })

  it('a path past its limit is not a drawing', () => {
    const path = (kind: string, count: number): Record<string, unknown> => ({
      ...base('p1'), kind, points: Array.from({ length: count }, (_, index) => at(index % 30, 300 + (index % 7))), fillColor: '#ff0000', fillOpacity: 0.2, background: false,
      ...(kind === 'polyline' ? { closed: false } : {}),
    })
    expect(isPersistedDrawing(path('brush', BRUSH_MAX_POINTS))).toBe(true)
    expect(isPersistedDrawing(path('brush', BRUSH_MAX_POINTS + 1))).toBe(false)
    expect(isPersistedDrawing(path('polyline', MAX_PATH_POINTS))).toBe(true)
    expect(isPersistedDrawing(path('polyline', MAX_PATH_POINTS + 1))).toBe(false)
  })

  it('keeps the first of each id, and no more drawings than the limit', () => {
    expect(readDrawings([line('a'), line('b', { lineColor: '#00ff00' }), line('a', { lineColor: '#0000ff' })]).map((drawing) => [drawing.id, drawing.lineColor]))
      .toEqual([['a', '#ff0000'], ['b', '#00ff00']])
    const many = Array.from({ length: MAX_DRAWINGS + 25 }, (_, index) => line(`d${index}`))
    const read = readDrawings(many)
    expect(read).toHaveLength(MAX_DRAWINGS)
    expect(read.at(-1)?.id).toBe(`d${MAX_DRAWINGS - 1}`)
  })

  it('brings a line’s width and opacity within what can be drawn', () => {
    const [wide, thin, faint] = readDrawings([line('wide', { lineWidth: 1e9, lineOpacity: 40 }), line('thin', { lineWidth: -3 }), line('faint', { lineOpacity: -1 })])
    expect(wide.lineWidth).toBe(MAX_LINE_WIDTH)
    expect(wide.lineOpacity).toBe(1)
    expect(thin.lineWidth).toBe(0)
    expect(faint.lineOpacity).toBe(0)
  })

  it('reads nothing from text that is too long, is not JSON, or is not a list', () => {
    expect(parseDrawings(null)).toEqual([])
    expect(parseDrawings('{not json')).toEqual([])
    expect(parseDrawings('{"id":"a"}')).toEqual([])
    expect(parseDrawings(JSON.stringify([line('a')]))).toHaveLength(1)
    const padded = `[${JSON.stringify(line('a'))}${' '.repeat(MAX_DRAWINGS_JSON)}]`
    expect(JSON.parse(padded)).toHaveLength(1)
    expect(parseDrawings(padded)).toEqual([])
  })

  it('leaves only what it read in the store', () => {
    const junk = [line('keep'), { id: 'nothing' }, 'text', null, { ...line('odd'), kind: 'toString' }, line('keep', { lineColor: '#00ff00' }), line('wide', { lineWidth: 5000 })]
    const layer = openOn(junk)
    expect(layer.drawingIds()).toEqual(['keep', 'wide'])
    const stored = JSON.parse(storage.get(KEY) as string) as Drawing[]
    expect(stored.map((drawing) => drawing.id)).toEqual(['keep', 'wide'])
    expect(stored[1].lineWidth).toBe(MAX_LINE_WIDTH)
    expect(stored).toEqual(layer.exportDrawings())
  })

  it('leaves a set too long to read where it is', () => {
    const padded = `[${JSON.stringify(line('a'))}${' '.repeat(MAX_DRAWINGS_JSON)}]`
    const layer = openOn(padded)
    expect(layer.getDrawingCount()).toBe(0)
    expect(storage.get(KEY)).toBe(padded)
  })
})

describe('long text', () => {
  /** The wrapping as it was first written: a letter at a time, every line laid out. */
  function wrapSlowly(text: string, maxWidth: number, measure: (value: string) => number, maxLines: number): string[] {
    const lines: string[] = []
    for (const paragraph of text.split('\n')) {
      let line = ''
      for (const raw of paragraph.split(/ +/)) {
        let word = raw
        const joined = line === '' ? word : `${line} ${word}`
        if (measure(joined) <= maxWidth) {
          line = joined
          continue
        }
        if (line !== '') lines.push(line)
        line = ''
        while (word.length > 1 && measure(word) > maxWidth) {
          let cut = word.length - 1
          while (cut > 1 && measure(word.slice(0, cut)) > maxWidth) cut -= 1
          lines.push(word.slice(0, cut))
          word = word.slice(cut)
        }
        line = word
      }
      lines.push(line)
    }
    if (lines.length <= maxLines) return lines
    const kept = lines.slice(0, maxLines)
    let last = kept[maxLines - 1]
    while (last.length > 0 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1)
    kept[maxLines - 1] = `${last}…`
    return kept
  }

  it('wraps to the same lines as before', () => {
    const measure = (value: string): number => [...value].reduce((sum, letter) => sum + (letter === 'i' ? 3 : letter === 'W' ? 11 : letter === ' ' ? 4 : 7), 0)
    const texts = [
      '', 'a', 'one two three four five six seven eight nine ten', 'W'.repeat(200), `${'i'.repeat(90)} ${'W'.repeat(33)} end`,
      'first line\nsecond line that is rather longer than the first\n\nfourth', 'a  b   c', `tail ${'x'.repeat(61)}`, ' leading and trailing ',
    ]
    for (const text of texts) {
      for (const width of [1, 7, 40, 73, 200, 2000]) {
        for (const lines of [1, 2, 6, 40]) {
          expect(wrapText(text, width, measure, lines), `${JSON.stringify(text.slice(0, 20))} at ${width}px, ${lines} lines`).toEqual(wrapSlowly(text, width, measure, lines))
        }
      }
    }
  })

  it('measures an unbroken word a few times a line, not once a letter', () => {
    let measured = 0
    const measure = (value: string): number => {
      measured += 1
      return value.length * 43
    }
    // 2,000 letters at 72px in a 40px box: nearly every letter is a line.
    const lines = wrapText('W'.repeat(2000), 40, measure, 60)
    expect(lines).toHaveLength(60)
    expect(measured).toBeLessThan(1500)
    // Letter by letter it took over a hundred thousand.
    let slow = 0
    wrapSlowly('W'.repeat(2000), 40, (value) => {
      slow += 1
      return value.length * 43
    }, 60)
    expect(slow).toBeGreaterThan(100 * measured)
  })
})
