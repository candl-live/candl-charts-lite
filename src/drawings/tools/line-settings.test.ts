import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import { settingsFor } from '../drawing-settings'
import type {
  CrossLineDrawing,
  DisjointChannelDrawing,
  Drawing,
  DrawingKind,
  DrawingLevel,
  FlatChannelDrawing,
  GannBoxDrawing,
  GannFanDrawing,
  HorizontalRayDrawing,
  InfoLineDrawing,
  ParallelChannelDrawing,
  PitchforkDrawing,
  RegressionChannelDrawing,
  VerticalLineDrawing,
} from '../types'
import { crossLineTool } from './cross-line'
import { disjointChannelTool } from './disjoint-channel'
import { extendedLineTool } from './extended-line'
import { flatChannelTool } from './flat-channel'
import { defaultGannBoxLevels, GANN_BOX_LEVEL_VALUES, gannBoxLevelPositions, gannBoxTool } from './gann-box'
import { defaultGannFanLevels, gannFanLevelRays, gannFanTool } from './gann-fan'
import { horizontalRayTool } from './horizontal-ray'
import { DRAWING_TOOLS } from './index'
import { INFO_LINE_DEFAULT_STATS, infoLineTool } from './info-line'
import { insidePitchforkTool } from './inside-pitchfork'
import { bar, fills, made, printed, renderTrace, strokedSegments } from './line-tools-test-kit'
import { parallelChannelTool } from './parallel-channel'
import { andrewsPitchforkTool } from './pitchfork'
import { defaultPitchforkLevels, forkFor, PITCHFORK_LEVEL_VALUES, pitchforkLevelLines } from './pitchfork-shared'
import { rayTool } from './ray'
import { computeRegression, regressionChannelTool, sourcePrice } from './regression-channel'
import { schiffPitchforkTool } from './schiff-pitchfork'
import { coordinatesFor, readRow, toolbarSpec, valueRows, writeRow, type ValueRow } from './settings-kit'
import { candles, frame, HOUR, T0, type Trace } from './test-support'
import { trendAngleTool } from './trend-angle'
import type { DrawingToolModule, ToolSettings } from './types'
import { verticalLineTool } from './vertical-line'

// The settings dialogs of the line, channel, pitchfork and Gann tools
// (the usual): the rows each
// declares, the toolbar they make, every field read and written through the
// settings kit and kept by a save, what each option draws, and the maths the
// options add (pitchfork levels, Gann angles, regression deviations and r).

const f = frame()

type AnyTool = DrawingToolModule<Drawing>

function spec<D extends Drawing>(tool: DrawingToolModule<D>): ToolSettings<D> {
  if (!tool.settings) throw new Error(`${tool.kind} declares no settings`)
  return tool.settings
}

function rowOf<D extends Drawing>(tool: DrawingToolModule<D>, id: string): ValueRow<D> {
  const found = valueRows(spec(tool)).find((row) => row.id === id)
  if (!found) throw new Error(`${tool.kind} has no row ${id}`)
  return found
}

/** Sets row `id` on `drawing` through the settings kit, and expects it to take. */
function set<D extends Drawing>(tool: DrawingToolModule<D>, drawing: D, id: string, value: unknown): D {
  expect(writeRow(drawing, rowOf(tool, id), value), `${tool.kind}: ${id}`).toBe(true)
  return drawing
}

/** A fresh drawing of each family tool, placed on the fixture viewport. */
const SAMPLES: Record<string, () => Drawing> = {
  ray: () => made(rayTool, f, bar(5, 300), { b: bar(10, 350) }),
  'extended-line': () => made(extendedLineTool, f, bar(5, 300), { b: bar(10, 350) }),
  'info-line': () => made(infoLineTool, f, bar(5, 300), { b: bar(10, 350) }),
  'trend-angle': () => made(trendAngleTool, f, bar(5, 300), { b: bar(10, 350) }),
  'horizontal-ray': () => made(horizontalRayTool, f, bar(5, 300)),
  'cross-line': () => made(crossLineTool, f, bar(5, 300)),
  'vertical-line': () => made(verticalLineTool, f, bar(5, 300)),
  'parallel-channel': () => made(parallelChannelTool, f, bar(5, 300), { b: bar(10, 350), offsetPrice: -60 }),
  'disjoint-channel': () => made(disjointChannelTool, f, bar(5, 300), { b: bar(10, 350), c: bar(5, 250), d: bar(10, 270) }),
  'flat-channel': () => made(flatChannelTool, f, bar(5, 300), { b: bar(10, 350), flatPrice: 200 }),
  'regression-channel': () => made(regressionChannelTool, f, bar(5, 300), { b: bar(15, 280) }),
  pitchfork: () => made(andrewsPitchforkTool, f, bar(5, 300), { b: bar(10, 400), c: bar(10, 200) }),
  'schiff-pitchfork': () => made(schiffPitchforkTool, f, bar(5, 300), { b: bar(10, 400), c: bar(10, 200) }),
  'modified-schiff-pitchfork': () => made(DRAWING_TOOLS['modified-schiff-pitchfork'], f, bar(5, 300), { b: bar(10, 400), c: bar(10, 200) }),
  'inside-pitchfork': () => made(insidePitchforkTool, f, bar(5, 300), { b: bar(10, 400), c: bar(10, 200) }),
  'gann-fan': () => made(gannFanTool, f, bar(5, 300), { b: bar(10, 400) }),
  'gann-box': () => made(gannBoxTool, f, bar(5, 300), { b: bar(25, 500) }),
}
const KINDS = Object.keys(SAMPLES) as DrawingKind[]

function toolOf(kind: DrawingKind): AnyTool {
  return DRAWING_TOOLS[kind] as unknown as AnyTool
}

function trace(drawing: Drawing, selected = false): Trace {
  return renderTrace(toolOf(drawing.kind), f, drawing, { candles, isSelected: () => selected })
}

const LINE_ROWS = ['line', 'extend', 'middle-point', 'price-labels', 'stats', 'stats-position', 'always-show-stats']
const TEXT_ROWS = ['text-style', 'text']
const CHANNEL_ROWS = ['line', 'background', 'extend', 'price-labels', 'stats']
const PITCHFORK_ROWS = ['line', 'levels', 'background', 'transparency', 'variant', 'extend-lines']

/** Each tool's rows (ids, top to bottom) per tab, as the usual dialog has them. */
const ROWS: Record<string, { inputs?: string[]; style: string[]; text?: string[] }> = {
  ray: { style: LINE_ROWS, text: TEXT_ROWS },
  'extended-line': { style: LINE_ROWS, text: TEXT_ROWS },
  'info-line': { style: LINE_ROWS, text: TEXT_ROWS },
  'trend-angle': { style: LINE_ROWS },
  'horizontal-ray': { style: ['line', 'price-label'], text: TEXT_ROWS },
  'cross-line': { style: ['line', 'price-label', 'time-label'] },
  'vertical-line': { style: ['line', 'time-label'], text: TEXT_ROWS },
  'parallel-channel': { style: ['line', 'fill', 'midline', 'midline-style', 'extend', 'price-labels'], text: TEXT_ROWS },
  'disjoint-channel': { style: CHANNEL_ROWS, text: TEXT_ROWS },
  'flat-channel': { style: CHANNEL_ROWS, text: TEXT_ROWS },
  'regression-channel': {
    inputs: ['upper-deviation', 'lower-deviation', 'use-upper-deviation', 'use-lower-deviation', 'source'],
    style: ['line', 'up-line', 'down-line', 'extend-lines', 'pearson-r', 'background'],
  },
  pitchfork: { style: PITCHFORK_ROWS },
  'schiff-pitchfork': { style: PITCHFORK_ROWS },
  'modified-schiff-pitchfork': { style: PITCHFORK_ROWS },
  'inside-pitchfork': { style: PITCHFORK_ROWS },
  'gann-fan': { style: ['line', 'levels', 'background', 'transparency', 'labels'] },
  'gann-box': {
    style: [
      'line', 'price-levels', 'left-labels', 'right-labels', 'price-background', 'price-transparency',
      'time-levels', 'top-labels', 'bottom-labels', 'time-background', 'time-transparency', 'one-color', 'angles', 'reverse',
    ],
  },
}

/**
 * The floating toolbar the usual layout shows for each (,
 * minus templates/settings/add-alert/lock/remove/more, which
 * every tool gets): line colour/width/style, background and text colour.
 */
const TOOLBARS: Record<string, { line: string[]; fill: boolean; text: boolean; toggles?: string[] }> = {
  ray: { line: ['color', 'width', 'style'], fill: false, text: true },
  'extended-line': { line: ['color', 'width', 'style'], fill: false, text: true },
  'info-line': { line: ['color', 'width', 'style'], fill: false, text: true },
  'trend-angle': { line: ['color', 'width', 'style'], fill: false, text: false },
  'horizontal-ray': { line: ['color', 'width', 'style'], fill: false, text: true },
  'cross-line': { line: ['color', 'width', 'style'], fill: false, text: false },
  'vertical-line': { line: ['color', 'width', 'style'], fill: false, text: true },
  // Not in the usual layout: the stand-in's controls (fill, Midline toggle) kept.
  'parallel-channel': { line: ['color', 'width', 'style'], fill: true, text: true, toggles: ['Midline'] },
  'disjoint-channel': { line: ['color', 'width', 'style'], fill: true, text: true },
  'flat-channel': { line: ['color', 'width', 'style'], fill: true, text: true },
  'regression-channel': { line: ['width'], fill: false, text: false },
  pitchfork: { line: ['color', 'width'], fill: false, text: false },
  'schiff-pitchfork': { line: ['color', 'width'], fill: false, text: false },
  'modified-schiff-pitchfork': { line: ['color', 'width'], fill: false, text: false },
  'inside-pitchfork': { line: ['color', 'width'], fill: false, text: false },
  'gann-fan': { line: ['color', 'width'], fill: false, text: false },
  'gann-box': { line: ['color', 'width', 'style'], fill: false, text: false },
}

/** A value of the wrong type or out of range for each new field. */
const GARBAGE: Record<string, unknown> = {
  middlePoint: 'yes', priceLabels: 1, priceLabel: 'on', timeLabel: {}, leftEnd: 'spear', rightEnd: 2, stats: ['nope'],
  statsPosition: 'up', alwaysShowStats: 'always', extendLeft: 'x', extendRight: 0, text: 5, textColor: '', fontSize: 900,
  bold: 'b', italic: 1, textAlignV: 'over', textAlignH: 'mid', background: 'no', fillColor: 7, fillOpacity: 3,
  upperDeviation: -1, lowerDeviation: 'two', useUpperDeviation: 'y', useLowerDeviation: 0, source: 'volume',
  upColor: '', upWidth: 9, upStyle: 'wavy', upOpacity: 2, downColor: 3, downWidth: 0, downStyle: 1, downOpacity: -1,
  pearsonR: 'r', pitchforkLevels: [{ on: true, value: 'x', color: 'red' }], transparency: 300, extendLines: 2,
  gannLevels: 'all', labels: null, priceLevels: [{}], timeLevels: [{ on: 1, value: 0, color: 'red' }],
  leftLabels: 'l', rightLabels: 'r', topLabels: 't', bottomLabels: 'b', priceBackground: 'p', timeBackground: 't',
  priceTransparency: -5, timeTransparency: 101, oneColor: 'y', oneColorValue: '', angles: 'a', reverse: 'y',
  midColor: '', midWidth: 0, midStyle: 'wavy',
}
const LINE_FIELDS = ['middlePoint', 'priceLabels', 'leftEnd', 'rightEnd', 'stats', 'statsPosition', 'alwaysShowStats', 'extendLeft', 'extendRight']
const TEXT_FIELDS = ['text', 'textColor', 'fontSize', 'bold', 'italic', 'textAlignV', 'textAlignH']
const CHANNEL_FIELDS = ['background', 'fillColor', 'fillOpacity', 'leftEnd', 'rightEnd', 'extendLeft', 'extendRight', 'priceLabels', 'stats', ...TEXT_FIELDS]
const PITCHFORK_FIELDS = ['pitchforkLevels', 'background', 'transparency', 'extendLines']
/** The fields each tool's settings add (and its normalize checks). */
const OWN_FIELDS: Record<string, string[]> = {
  ray: [...LINE_FIELDS, ...TEXT_FIELDS],
  'extended-line': [...LINE_FIELDS, ...TEXT_FIELDS],
  'info-line': [...LINE_FIELDS, ...TEXT_FIELDS],
  'trend-angle': LINE_FIELDS,
  'horizontal-ray': ['priceLabel', ...TEXT_FIELDS],
  'cross-line': ['priceLabel', 'timeLabel'],
  'vertical-line': ['timeLabel', ...TEXT_FIELDS],
  'parallel-channel': ['midColor', 'midWidth', 'midStyle', 'extendLeft', 'extendRight', 'priceLabels', ...TEXT_FIELDS],
  'disjoint-channel': CHANNEL_FIELDS,
  'flat-channel': CHANNEL_FIELDS,
  'regression-channel': [
    'background', 'fillColor', 'fillOpacity', 'upperDeviation', 'lowerDeviation', 'useUpperDeviation', 'useLowerDeviation', 'source',
    'upColor', 'upWidth', 'upStyle', 'upOpacity', 'downColor', 'downWidth', 'downStyle', 'downOpacity', 'extendLines', 'pearsonR',
  ],
  pitchfork: PITCHFORK_FIELDS,
  'schiff-pitchfork': PITCHFORK_FIELDS,
  'modified-schiff-pitchfork': PITCHFORK_FIELDS,
  'inside-pitchfork': PITCHFORK_FIELDS,
  'gann-fan': ['gannLevels', 'background', 'transparency', 'labels'],
  'gann-box': [
    'priceLevels', 'timeLevels', 'leftLabels', 'rightLabels', 'topLabels', 'bottomLabels', 'priceBackground', 'timeBackground',
    'priceTransparency', 'timeTransparency', 'oneColor', 'oneColorValue', 'angles', 'reverse',
  ],
}

describe('every tool in the family', () => {
  it.each(KINDS)('%s declares the usual layout’s rows', (kind) => {
    const settings = spec(toolOf(kind))
    const ids = (rows: ToolSettings<Drawing>['style'] | undefined) => (rows ?? []).filter((row) => row.type !== 'group').map((row) => (row as { id: string }).id)
    expect(ids(settings.inputs)).toEqual(ROWS[kind].inputs ?? [])
    expect(ids(settings.style)).toEqual(ROWS[kind].style)
    expect(ids(settings.text)).toEqual(ROWS[kind].text ?? [])
  })

  it.each(KINDS)('%s makes the usual layout’s toolbar', (kind) => {
    const bar = toolbarSpec(spec(toolOf(kind)))
    const expected = TOOLBARS[kind]
    expect(bar.line?.parts ?? []).toEqual(expected.line)
    expect(bar.fill !== undefined).toBe(expected.fill)
    expect(bar.text !== undefined).toBe(expected.text)
    expect(bar.toggles.map((row) => row.label)).toEqual(expected.toggles ?? [])
  })

  it.each(KINDS)('%s: a new drawing has none of the new fields, and reads every row', (kind) => {
    const drawing = SAMPLES[kind]()
    const tool = toolOf(kind)
    for (const row of valueRows(spec(tool))) expect(readRow(drawing, row), row.id).not.toBeUndefined()
    // Its defaults written back are valid values for every row.
    const written = structuredClone(drawing)
    for (const row of valueRows(spec(tool))) expect(writeRow(written, row, readRow(drawing, row)), row.id).toBe(true)
    // …and a save keeps them all.
    const stored = JSON.parse(JSON.stringify(written)) as Drawing
    expect(tool.isPersisted(stored as unknown as Record<string, unknown>)).toBe(true)
    expect(isPersistedDrawing(stored)).toBe(true)
    expect(normalizeDrawing(structuredClone(stored))).toEqual(stored)
    // A fresh one comes back from a save unchanged.
    const fresh = JSON.parse(JSON.stringify(drawing)) as Drawing
    expect(normalizeDrawing(structuredClone(fresh))).toEqual(fresh)
  })

  it.each(KINDS)('%s: a template saved from one applies to another, geometry and text left alone', (kind) => {
    const tool = toolOf(kind)
    const source = SAMPLES[kind]()
    const settings = spec(tool)
    const line = valueRows(settings).find((row) => row.id === 'line')!
    writeRow(source, line, { ...(readRow(source, line) as object), color: '#123456', width: 3 })
    const checkbox = valueRows(settings).find((row) => row.type === 'checkbox')
    if (checkbox) writeRow(source, checkbox, !(readRow(source, checkbox) as boolean))
    const payload = extractDrawingSettings(source)!
    expect(payload).toMatchObject({ family: 'tool', drawingKind: kind })
    const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
    expect(decoded.ok).toBe(true)
    const target = { ...SAMPLES[kind](), id: 'other', text: 'mine' } as Drawing
    const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload)!
    expect(applied.lineColor).toBe('#123456')
    expect(applied.lineWidth).toBe(3)
    if (checkbox) expect(readRow(applied, checkbox)).toBe(readRow(source, checkbox))
    expect((applied as { text?: string }).text).toBe('mine')
    expect((applied as { a?: unknown }).a).toEqual((target as { a?: unknown }).a)
    expect(settingsFor(applied)).toBe(settings)
  })

  it.each(KINDS)('%s: normalize drops its stored values that don’t fit, keeping the drawing', (kind) => {
    const stored = JSON.parse(JSON.stringify(SAMPLES[kind]())) as Record<string, unknown>
    const own = Object.fromEntries(OWN_FIELDS[kind].map((key) => [key, GARBAGE[key]]))
    const dirty = { ...stored, ...own }
    const tool = toolOf(kind)
    expect(tool.isPersisted(dirty)).toBe(true)
    expect(isPersistedDrawing(dirty)).toBe(true)
    const cleaned = normalizeDrawing(structuredClone(dirty) as unknown as Drawing) as unknown as Record<string, unknown>
    for (const key of OWN_FIELDS[kind]) expect(cleaned[key], `${kind}.${key}`).toBeUndefined()
    // Everything else is as stored (a ray's own preset extend goes with its bad value).
    const rest = Object.fromEntries(Object.entries(stored).filter(([key]) => !OWN_FIELDS[kind].includes(key)))
    expect(cleaned).toEqual(rest)
  })
})

describe('line tools', () => {
  it('ray and extended line start with the usual layout’s extend presets', () => {
    expect(readRow(SAMPLES.ray(), rowOf(toolOf('ray'), 'extend'))).toBe('right')
    expect(readRow(SAMPLES['extended-line'](), rowOf(toolOf('extended-line'), 'extend'))).toBe('both')
  })

  it.each(['ray', 'extended-line', 'info-line', 'trend-angle'] as const)('%s draws each Style option once it’s on', (kind) => {
    const tool = toolOf(kind)
    const plain = trace(SAMPLES[kind]())
    const fillCount = fills(plain)
    const middle = set(tool, SAMPLES[kind](), 'middle-point', true)
    expect(trace(middle)).toContainEqual(['arc', 160, 275, 3.5, 0, Math.PI * 2])
    const prices = set(tool, SAMPLES[kind](), 'price-labels', true)
    expect(printed(trace(prices))).toEqual(expect.arrayContaining(['300.00', '350.00']))
    if (kind !== 'trend-angle') {
      const ends = SAMPLES[kind]()
      set(tool, ends, 'line', { ...(readRow(ends, rowOf(tool, 'line')) as object), right: 'arrow' })
      expect(fills(trace(ends))).toBe(fillCount + 1)
    }
    const stats = set(tool, SAMPLES[kind](), 'stats', ['price-range', 'bars'])
    set(tool, stats, 'always-show-stats', true)
    expect(printed(trace(stats))).toEqual(expect.arrayContaining(['+50.00', '5 bars']))
    const extended = set(tool, SAMPLES[kind](), 'extend', 'both')
    const segments = strokedSegments(trace(extended))
    expect(segments[0][0]).toBe(0)
    expect(segments[0][2]).toBe(1000)
  })

  it.each(['ray', 'extended-line', 'info-line', 'horizontal-ray', 'vertical-line'] as const)('%s prints its text', (kind) => {
    const tool = toolOf(kind)
    const drawing = set(tool, SAMPLES[kind](), 'text', 'Breakout')
    set(tool, drawing, 'text-style', { color: '#ff0000', size: 20, bold: true, italic: false, vertical: 'bottom', horizontal: 'left' })
    const calls = trace(drawing)
    expect(printed(calls)).toContain('Breakout')
    expect(calls).toContainEqual(['=', 'fillStyle', '#ff0000'])
  })

  it('info line shows the stats its rows read, unset as set, then the chosen stats', () => {
    const drawing = SAMPLES['info-line']() as InfoLineDrawing
    expect(readRow(drawing, rowOf(infoLineTool, 'stats'))).toEqual(INFO_LINE_DEFAULT_STATS)
    expect(readRow(drawing, rowOf(infoLineTool, 'stats-position'))).toBe('center')
    expect(readRow(drawing, rowOf(infoLineTool, 'always-show-stats'))).toBe(true)
    const untouched = printed(trace(drawing))
    expect(untouched.join(' ')).toMatch(/\+50\.00 \(\+16\.67%\).*5 bars/)
    set(infoLineTool, drawing, 'stats-position', 'center')
    expect(printed(trace(drawing))).toEqual(untouched)
    set(infoLineTool, drawing, 'stats', ['pips', 'date-range'])
    expect(printed(trace(drawing))).toEqual(['+5000 pips', '5h'])
    // Not always shown: only when hovered or selected.
    set(infoLineTool, drawing, 'always-show-stats', false)
    expect(printed(trace(drawing))).toEqual([])
    expect(printed(trace(drawing, true))).toEqual(['+5000 pips', '5h'])
  })

  it('horizontal ray, cross line and vertical line tag their price and time at the plot’s edges', () => {
    const ray = set(horizontalRayTool, SAMPLES['horizontal-ray']() as HorizontalRayDrawing, 'price-label', true)
    expect(printed(trace(ray))).toEqual(['300.00'])
    const cross = SAMPLES['cross-line']() as CrossLineDrawing
    expect(printed(trace(cross))).toEqual([])
    set(crossLineTool, cross, 'price-label', true)
    set(crossLineTool, cross, 'time-label', true)
    const crossText = printed(trace(cross))
    expect(crossText).toHaveLength(2)
    expect(crossText[0]).toBe('300.00')
    expect(crossText[1]).toMatch(/Sep '26/)
    const vertical = set(verticalLineTool, SAMPLES['vertical-line']() as VerticalLineDrawing, 'time-label', true)
    expect(printed(trace(vertical))).toHaveLength(1)
  })
})

describe('channels', () => {
  it.each(['disjoint-channel', 'flat-channel'] as const)('%s: background, extend, price labels, stats and its label', (kind) => {
    const tool = toolOf(kind)
    const drawing = SAMPLES[kind]() as DisjointChannelDrawing | FlatChannelDrawing
    expect(readRow(drawing, rowOf(tool, 'background'))).toEqual({ color: drawing.lineColor, opacity: 0.08, on: true })
    expect(fills(trace(drawing))).toBe(1)
    set(tool, drawing, 'background', { color: '#00ff00', opacity: 0.3, on: true })
    const coloured = trace(drawing)
    expect(coloured).toContainEqual(['=', 'fillStyle', '#00ff00'])
    expect(coloured).toContainEqual(['=', 'globalAlpha', 0.3])
    set(tool, drawing, 'background', { color: '#00ff00', opacity: 0.3, on: false })
    expect(fills(trace(drawing))).toBe(0)
    set(tool, drawing, 'extend', 'right')
    expect(strokedSegments(trace(drawing)).every((segment) => segment[2] === 1000)).toBe(true)
    set(tool, drawing, 'price-labels', true)
    expect(printed(trace(drawing))).toHaveLength(4)
    set(tool, drawing, 'stats', ['price-range', 'bars'])
    expect(printed(trace(drawing, true))).toEqual(expect.arrayContaining(['+50.00', '5 bars']))
    set(tool, drawing, 'text', 'Range')
    expect(printed(trace(drawing))).toContain('Range')
  })

  it('flat channel lists its flat edge as a third, price-only point', () => {
    const drawing = SAMPLES['flat-channel']() as FlatChannelDrawing
    const coordinates = coordinatesFor(settingsFor(drawing), drawing)!
    expect(coordinates.get(drawing)).toEqual([bar(5, 300), bar(10, 350), { price: 200 }])
    coordinates.set(drawing, 2, { price: 180 })
    coordinates.set(drawing, 1, { price: 360 })
    expect(drawing).toMatchObject({ flatPrice: 180, b: bar(10, 360) })
  })

  it('parallel channel: its midline’s own style, extend and price labels', () => {
    const drawing = SAMPLES['parallel-channel']() as ParallelChannelDrawing
    expect(readRow(drawing, rowOf(parallelChannelTool, 'midline-style'))).toEqual({ color: drawing.lineColor, width: 2, style: 'dashed' })
    set(parallelChannelTool, drawing, 'midline-style', { color: '#ff00ff', width: 3, style: 'dotted' })
    const calls = trace(drawing)
    expect(calls).toContainEqual(['=', 'strokeStyle', '#ff00ff'])
    expect(calls).toContainEqual(['=', 'lineWidth', 3])
    set(parallelChannelTool, drawing, 'extend', 'left')
    expect(strokedSegments(trace(drawing)).every((segment) => segment[0] === 0)).toBe(true)
    set(parallelChannelTool, drawing, 'price-labels', true)
    expect(printed(trace(drawing))).toEqual(['300.00', '350.00', '240.00', '290.00'])
  })
})

describe('regression trend', () => {
  // Closes 310, 330, 320 on bars 5–7 (see channels.test): slope 5, σ = √50.
  const fitted = candles.map((candle, index) => (index >= 5 && index <= 7 ? { ...candle, close: [310, 330, 320][index - 5] } : candle))
  const channel = (): RegressionChannelDrawing => made(regressionChannelTool, f, bar(5, 300), { b: bar(7, 280) })
  const render = (drawing: RegressionChannelDrawing) => renderTrace(regressionChannelTool, f, drawing, { candles: fitted })

  it('reads Pearson’s r from the same sums: 0.5 for 310, 330, 320', () => {
    // x = 0, 1, 2; y = 310, 330, 320: cov = 10/3·…; by hand r = 10 / √(2 · 200) = 0.5.
    expect(computeRegression(fitted, bar(5, 0).time, bar(7, 0).time)!.r).toBeCloseTo(0.5)
    const straight = candles.map((candle, index) => ({ ...candle, close: 100 - 2 * index }))
    expect(computeRegression(straight, bar(0, 0).time, bar(9, 0).time)!.r).toBeCloseTo(-1)
    const flat = candles.map((candle) => ({ ...candle, close: 50 }))
    expect(computeRegression(flat, bar(0, 0).time, bar(9, 0).time)!.r).toBe(0)
  })

  it('fits the chosen source', () => {
    const candle = { time: 0, open: 1, high: 4, low: 2, close: 3, volume: 0 }
    expect(['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'].map((source) => sourcePrice(candle, source as never))).toEqual([3, 1, 4, 2, 3, 3, 2.5])
    const highs = computeRegression(candles, bar(5, 0).time, bar(9, 0).time, 'high')!
    const byHand = computeRegression(candles.map((entry) => ({ ...entry, close: entry.high })), bar(5, 0).time, bar(9, 0).time)!
    expect(highs).toEqual(byHand)
    const drawing = set(regressionChannelTool, channel(), 'source', 'high')
    expect(strokedSegments(render(drawing))).not.toEqual(strokedSegments(render(channel())))
  })

  it('puts each band its own number of deviations out, or leaves it off', () => {
    const sigma = Math.sqrt(50)
    const drawing = channel()
    set(regressionChannelTool, drawing, 'upper-deviation', 1)
    set(regressionChannelTool, drawing, 'lower-deviation', 3)
    const [upper, lower, mid] = strokedSegments(render(drawing))
    expect(mid).toEqual([110, 285, 150, 275])
    expect(upper[1]).toBeCloseTo(285 - sigma, 1)
    expect(lower[1]).toBeCloseTo(285 + 3 * sigma, 1)
    set(regressionChannelTool, drawing, 'use-upper-deviation', false)
    expect(strokedSegments(render(drawing))).toHaveLength(2)
    // Out of range is clamped by the row.
    set(regressionChannelTool, drawing, 'lower-deviation', 500)
    expect(drawing.lowerDeviation).toBe(50)
  })

  it('styles the up and down lines, extends all three, prints Pearson’s R', () => {
    const drawing = channel()
    expect(readRow(drawing, rowOf(regressionChannelTool, 'up-line'))).toEqual({ color: drawing.lineColor, width: 1, style: 'solid', opacity: 0.6 })
    set(regressionChannelTool, drawing, 'up-line', { color: '#00ff00', width: 2, style: 'dashed', opacity: 1 })
    const styled = render(drawing)
    expect(styled).toContainEqual(['=', 'strokeStyle', '#00ff00'])
    expect(styled).toContainEqual(['=', 'lineWidth', 2])
    set(regressionChannelTool, drawing, 'extend-lines', true)
    expect(strokedSegments(render(drawing)).every((segment) => segment[2] === 1000)).toBe(true)
    set(regressionChannelTool, drawing, 'pearson-r', true)
    expect(printed(render(drawing))).toContain('Pearson’s R 0.500'.replace('’', "'"))
    set(regressionChannelTool, drawing, 'background', { color: '#0000ff', opacity: 0.5, on: false })
    expect(fills(render(drawing))).toBe(2) // the slope and R chips
  })

  it('lists its points as bars only', () => {
    const drawing = channel()
    const coordinates = coordinatesFor(settingsFor(drawing), drawing)!
    expect(coordinates.get(drawing)).toEqual([{ time: drawing.a.time }, { time: drawing.b.time }])
    coordinates.set(drawing, 1, { time: T0 + 9 * HOUR })
    expect(drawing.b).toEqual({ time: T0 + 9 * HOUR, price: 280 })
  })
})

describe('pitchforks', () => {
  const A = { x: 110, y: 300 }
  const B = { x: 210, y: 200 }
  const C = { x: 210, y: 400 }

  it('reads the usual layout’s nine levels with only the tines (1) on, as drawn by default', () => {
    const drawing = SAMPLES.pitchfork() as PitchforkDrawing
    const levels = readRow(drawing, rowOf(andrewsPitchforkTool, 'levels')) as DrawingLevel[]
    expect(levels.map((level) => level.value)).toEqual([...PITCHFORK_LEVEL_VALUES])
    expect(levels.filter((level) => level.on).map((level) => level.value)).toEqual([1])
    expect(levels.find((level) => level.value === 1)?.color).toBe(drawing.lineColor)
  })

  it('places each level its coefficient of the way out from the median', () => {
    const fork = forkFor('pitchfork', A, B, C)
    const levels: DrawingLevel[] = [{ on: true, value: 2, color: 'red' }, { on: true, value: 0.5, color: 'blue' }, { on: false, value: 1, color: 'x' }]
    const lines = pitchforkLevelLines(f, fork, levels, false)
    expect(lines.map((line) => line.level.value)).toEqual([0.5, 2])
    expect(lines[0].upper).toEqual([{ x: 210, y: 250 }, { x: 1000, y: 250 }])
    expect(lines[0].lower).toEqual([{ x: 210, y: 350 }, { x: 1000, y: 350 }])
    expect(lines[1].upper[0]).toEqual({ x: 210, y: 100 })
    // Extend lines: each starts at the plot's left edge instead.
    expect(pitchforkLevelLines(f, fork, levels, true)[0].upper[0]).toEqual({ x: 0, y: 250 })
  })

  it('draws the on levels in their own style, bands between them, and the median', () => {
    const drawing = SAMPLES.pitchfork() as PitchforkDrawing
    const levels = defaultPitchforkLevels(drawing).map((level) => ({ ...level, on: level.value === 0.5 || level.value === 1 }))
    levels[2] = { ...levels[2], color: '#00ff00', width: 3, style: 'dashed' }
    set(andrewsPitchforkTool, drawing, 'levels', levels)
    const calls = trace(drawing)
    // Base, 0.5 up and down, 1 up and down, median.
    expect(strokedSegments(calls)).toEqual([
      [210, 200, 210, 400], [210, 250, 1000, 250], [210, 350, 1000, 350], [210, 200, 1000, 200], [210, 400, 1000, 400], [110, 300, 1000, 300],
    ])
    expect(calls).toContainEqual(['=', 'strokeStyle', '#00ff00'])
    expect(calls).toContainEqual(['=', 'lineWidth', 3])
    // The inner band, then 0.5→1 on each side.
    expect(fills(calls)).toBe(3)
    set(andrewsPitchforkTool, drawing, 'transparency', 50)
    expect(trace(drawing)).toContainEqual(['=', 'globalAlpha', 0.5])
    set(andrewsPitchforkTool, drawing, 'background', false)
    expect(fills(trace(drawing))).toBe(0)
  })

  it('switches variant from its Style select, keeping the dialog', () => {
    const drawing = SAMPLES.pitchfork() as PitchforkDrawing
    const before = settingsFor(drawing)
    set(andrewsPitchforkTool, drawing, 'variant', 'schiff-pitchfork')
    expect(drawing.kind).toBe('schiff-pitchfork')
    expect(settingsFor(drawing)).toBe(before)
    expect(strokedSegments(trace(drawing)).at(-1)?.slice(0, 2)).toEqual([160, 250])
    expect(writeRow(drawing, rowOf(andrewsPitchforkTool, 'variant'), 'trident')).toBe(false)
  })
})

describe('Gann fan', () => {
  const A = { x: 110, y: 300 }

  it('reads the usual layout’s nine angles, the seven drawn by default on and 1×3, 3×1 off', () => {
    const drawing = SAMPLES['gann-fan']() as GannFanDrawing
    const levels = readRow(drawing, rowOf(gannFanTool, 'levels')) as DrawingLevel[]
    expect(levels.map((level) => level.label)).toEqual(['1×8', '1×4', '1×3', '1×2', '1×1', '2×1', '3×1', '4×1', '8×1'])
    expect(levels.filter((level) => !level.on).map((level) => level.label)).toEqual(['1×3', '3×1'])
    expect(levels[4].color).toBe(drawing.lineColor)
  })

  it('scales each angle by its ratio, 1×3 a third of the 1×1’s rise', () => {
    const drawing = SAMPLES['gann-fan']() as GannFanDrawing
    drawing.gannLevels = defaultGannFanLevels(drawing).map((level) => ({ ...level, on: true }))
    const rays = gannFanLevelRays(drawing, A, { x: 210, y: 200 })
    expect(rays.map((ray) => ray.level.label)).toEqual(['1×8', '1×4', '1×3', '1×2', '1×1', '2×1', '3×1', '4×1', '8×1'])
    expect(rays[2].dy).toBeCloseTo(-100 / 3)
    expect(rays[6].dy).toBeCloseTo(-300)
    expect(printed(trace(drawing))).toHaveLength(9)
  })

  it('fills between angles, hides labels, and styles each angle', () => {
    const drawing = SAMPLES['gann-fan']() as GannFanDrawing
    set(gannFanTool, drawing, 'background', true)
    expect(fills(trace(drawing))).toBe(6) // between the seven on angles
    expect(trace(drawing)).toContainEqual(['=', 'globalAlpha', expect.closeTo(0.2, 5)])
    set(gannFanTool, drawing, 'labels', false)
    expect(printed(trace(drawing))).toEqual([])
    const levels = readRow(drawing, rowOf(gannFanTool, 'levels')) as DrawingLevel[]
    levels[4] = { ...levels[4], width: 4, style: 'dotted' }
    set(gannFanTool, drawing, 'levels', levels)
    expect(trace(drawing)).toContainEqual(['=', 'lineWidth', 4])
    // The toolbar's width applies to every angle.
    set(gannFanTool, drawing, 'line', { color: '#abcdef', width: 2, style: 'solid', opacity: 1 })
    expect(drawing.gannLevels?.every((level) => level.width === 2)).toBe(true)
    expect(drawing.gannLevels?.find((level) => level.label === '1×1')?.color).toBe('#abcdef')
  })
})

describe('Gann box', () => {
  const box = () => SAMPLES['gann-box']() as GannBoxDrawing

  it('reads seven price and seven time levels, all on', () => {
    const drawing = box()
    for (const id of ['price-levels', 'time-levels']) {
      const levels = readRow(drawing, rowOf(gannBoxTool, id)) as DrawingLevel[]
      expect(levels.map((level) => level.value)).toEqual([...GANN_BOX_LEVEL_VALUES])
      expect(levels.every((level) => level.on)).toBe(true)
    }
  })

  it('places levels from a, or from b when reversed', () => {
    const drawing = box()
    const levels = defaultGannBoxLevels(drawing).filter((level) => level.value === 0.25)
    // a is at y 300, b at y 100.
    expect(gannBoxLevelPositions(drawing, levels, 300, 100)[0].at).toBe(250)
    drawing.reverse = true
    expect(gannBoxLevelPositions(drawing, levels, 300, 100)[0].at).toBe(150)
    drawing.oneColor = true
    drawing.oneColorValue = '#ff0000'
    expect(gannBoxLevelPositions(drawing, levels, 300, 100)[0].color).toBe('#ff0000')
  })

  it('draws labels on every side, bands both ways, and its angles on or off', () => {
    const drawing = box()
    set(gannBoxTool, drawing, 'left-labels', true)
    expect(printed(trace(drawing))).toEqual(['0', '0.25', '0.382', '0.5', '0.618', '0.75', '1'].reverse())
    set(gannBoxTool, drawing, 'right-labels', true)
    set(gannBoxTool, drawing, 'top-labels', true)
    set(gannBoxTool, drawing, 'bottom-labels', true)
    expect(printed(trace(drawing))).toHaveLength(28)
    // Price bands only by default; time bands once on.
    expect(fills(trace(drawing))).toBe(6)
    set(gannBoxTool, drawing, 'time-background', true)
    expect(fills(trace(drawing))).toBe(12)
    set(gannBoxTool, drawing, 'price-background', false)
    expect(fills(trace(drawing))).toBe(6)
    // 7 + 7 levels and 2 diagonals; Angles off drops the diagonals.
    expect(strokedSegments(trace(drawing))).toHaveLength(16)
    set(gannBoxTool, drawing, 'angles', false)
    expect(strokedSegments(trace(drawing))).toHaveLength(14)
  })

  it('Use one colour paints every level, and Reverse is in its menu', () => {
    const drawing = box()
    set(gannBoxTool, drawing, 'one-color', { color: '#ff00ff', on: true })
    const calls = trace(drawing)
    expect(calls.filter((call) => call[0] === '=' && call[1] === 'strokeStyle' && call[2] === '#ff00ff')).toHaveLength(14)
    const entries = gannBoxTool.menuEntries!(drawing, { edit: (change) => change(drawing) })
    expect(entries).toMatchObject([{ label: 'Reverse', checked: false }])
    ;(entries[0] as { run: () => void }).run()
    expect(drawing.reverse).toBe(true)
  })
})
