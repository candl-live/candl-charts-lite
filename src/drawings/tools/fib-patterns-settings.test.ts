import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings, templateFamilyFor, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import { settingsFor } from '../drawing-settings'
import type {
  BarsPatternDrawing,
  ChartPatternDrawing,
  Drawing,
  DrawingPoint,
  FibonacciChannelDrawing,
  FibonacciCircleDrawing,
  FibonacciSpeedFanDrawing,
  FibonacciTimeExtensionDrawing,
  FibonacciWedgeDrawing,
  ForecastDrawing,
  GhostFeedDrawing,
} from '../types'
import { abcdPatternTool } from './abcd-pattern'
import { barsPatternGhosts, barsPatternLineValue, barsPatternTool, transformBars } from './bars-pattern'
import { cypherPatternTool } from './cypher-pattern'
import { channelLabelPlacement, channelLabelText, fibonacciChannelTool } from './fibonacci-channel'
import { fibonacciCircleTool } from './fibonacci-circle'
import { FIB_GUIDE_COLOR, levelTable, REFERENCE_LEVELS } from './fibonacci-family'
import { fanGeometry, fibonacciSpeedFanTool, speedFanLabelSides, speedFanTimeRays } from './fibonacci-speed-fan'
import { fibonacciTimeExtensionTool, timeExtensionLabelPlacement } from './fibonacci-time-extension'
import { fibonacciWedgeTool } from './fibonacci-wedge'
import { FORECAST_FAILURE_BACKGROUND, FORECAST_SUCCESS_BACKGROUND, forecastLabelColor, forecastStatus, forecastTool } from './forecast'
import { ghostCandleStyle, ghostFeedCandles, ghostFeedTool } from './ghost-feed'
import { headAndShouldersTool } from './head-and-shoulders'
import { callsOf, renderCalls, rounded, textsOf } from './port-test-support'
import { findRow, readRow, toolbarSpec, validateRowValue, valueRows, writeRow, type ValueRow } from './settings-kit'
import { candles, frame, HOUR, newBase, pointAt, type Trace } from './test-support'
import { threeDrivesTool } from './three-drives'
import { trianglePatternTool } from './triangle-pattern'
import type { DrawingToolModule, LevelSetting, ToolSettings } from './types'
import { xabcdPatternTool } from './xabcd-pattern'

// The usual settings for the Fibonacci, pattern and projection tools (see
//): each tool's declared rows and their
// defaults, the editor toolbar they make, every row's value surviving a save
// and reload, bad stored values dropped, what each option changes on the
// chart, the maths behind the new options, and per-kind templates.

const f = frame()
const at = (x: number, y: number): DrawingPoint => pointAt(f, x, y)
const create = { intervalMs: HOUR, frame: f, x: 0 }

type AnyTool = DrawingToolModule<Drawing>
const asAny = (tool: unknown): AnyTool => tool as AnyTool

function speedFan(overrides: Partial<FibonacciSpeedFanDrawing> = {}): FibonacciSpeedFanDrawing {
  return { ...fibonacciSpeedFanTool.create(newBase(), at(110, 400), create), b: at(310, 200), ...overrides }
}
function channel(overrides: Partial<FibonacciChannelDrawing> = {}): FibonacciChannelDrawing {
  return { ...fibonacciChannelTool.create(newBase(), at(110, 400), create), b: at(310, 300), offsetPrice: -100, ...overrides }
}
function circle(overrides: Partial<FibonacciCircleDrawing> = {}): FibonacciCircleDrawing {
  return { ...fibonacciCircleTool.create(newBase(), at(400, 300), create), b: at(400, 200), ...overrides }
}
function timeExtension(overrides: Partial<FibonacciTimeExtensionDrawing> = {}): FibonacciTimeExtensionDrawing {
  return { ...fibonacciTimeExtensionTool.create(newBase(), at(110, 400), create), b: at(210, 300), c: at(310, 350), ...overrides }
}
function wedge(overrides: Partial<FibonacciWedgeDrawing> = {}): FibonacciWedgeDrawing {
  return { ...fibonacciWedgeTool.create(newBase(), at(300, 300), create), b: at(500, 200), ...overrides }
}
function pattern(tool: unknown, points: [number, number][], overrides: Partial<ChartPatternDrawing> = {}): ChartPatternDrawing {
  const module = asAny(tool) as unknown as DrawingToolModule<ChartPatternDrawing>
  return { ...module.create(newBase(), at(...points[0]), create), points: points.map(([x, y]) => at(x, y)), ...overrides }
}
const XABCD_POINTS: [number, number][] = [[110, 500], [210, 200], [310, 350], [410, 250], [510, 450]]
const HS_POINTS: [number, number][] = [[110, 420], [210, 250], [310, 350], [410, 150], [510, 330], [610, 260], [710, 420]]
function forecast(overrides: Partial<ForecastDrawing> = {}): ForecastDrawing {
  return { ...forecastTool.create(newBase(), at(110, 400), create), b: at(310, 300), ...overrides }
}
function barsPattern(overrides: Partial<BarsPatternDrawing> = {}): BarsPatternDrawing {
  return { ...barsPatternTool.create(newBase(), at(110, 320), create), b: at(150, 280), ...overrides }
}
function ghostFeed(overrides: Partial<GhostFeedDrawing> = {}): GhostFeedDrawing {
  return { ...ghostFeedTool.create(newBase(), at(110, 400), create), b: at(210, 300), ...overrides }
}

interface ToolCase {
  name: string
  tool: AnyTool
  drawing: () => Drawing
  /** The usual floating toolbar, less templates/settings/lock/remove/more. */
  toolbar: string[]
  /** The Inputs, Style and Text rows, as id:type. */
  rows: string[]
}

const PATTERN_ROWS = ['text-style:textStyle', 'line:line']
const SHADED_PATTERN_ROWS = [...PATTERN_ROWS, 'background:fill']
const FIB_COMMON = ['one-color:color', 'background:checkbox', 'transparency:number']

const CASES: ToolCase[] = [
  {
    name: 'fibonacci-speed-fan',
    tool: asAny(fibonacciSpeedFanTool),
    drawing: () => speedFan(),
    toolbar: ['line-tool-color', 'line-tool-width', 'style'],
    rows: ['line:line', 'levels:levels', 'left-labels:checkbox', 'right-labels:checkbox', 'time-levels:levels', 'top-labels:checkbox', 'bottom-labels:checkbox', ...FIB_COMMON, 'grid:line', 'reverse:checkbox'],
  },
  {
    name: 'fibonacci-channel',
    tool: asAny(fibonacciChannelTool),
    drawing: () => channel(),
    toolbar: ['line-tool-color'],
    rows: ['line:line', 'levels:levels', 'extend:select', ...FIB_COMMON, 'show-prices:checkbox', 'show-coeffs:checkbox', 'coeffs-as-percents:select', 'labels-horizontal:select', 'labels-vertical:select', 'font-size:select'],
  },
  {
    name: 'fibonacci-circle',
    tool: asAny(fibonacciCircleTool),
    drawing: () => circle(),
    toolbar: ['line-tool-color', 'line-tool-width'],
    rows: ['line:line', 'trend-line:line', 'levels:levels', ...FIB_COMMON, 'show-coeffs:checkbox', 'coeffs-as-percents:checkbox'],
  },
  {
    name: 'fibonacci-time-extension',
    tool: asAny(fibonacciTimeExtensionTool),
    drawing: () => timeExtension(),
    toolbar: ['line-tool-color', 'line-tool-width'],
    rows: ['line:line', 'trend-line:line', 'levels:levels', ...FIB_COMMON, 'show-coeffs:checkbox', 'labels-horizontal:select', 'labels-vertical:select'],
  },
  {
    name: 'fibonacci-wedge',
    tool: asAny(fibonacciWedgeTool),
    drawing: () => wedge(),
    toolbar: ['line-tool-color', 'line-tool-width'],
    rows: ['line:line', 'trend-line:line', 'levels:levels', ...FIB_COMMON, 'show-coeffs:checkbox'],
  },
  { name: 'abcd-pattern', tool: asAny(abcdPatternTool), drawing: () => pattern(abcdPatternTool, [[110, 400], [210, 200], [310, 300], [410, 100]]), toolbar: ['line-tool-color', 'text-color', 'line-tool-width'], rows: PATTERN_ROWS },
  { name: 'three-drives', tool: asAny(threeDrivesTool), drawing: () => pattern(threeDrivesTool, [[110, 500], [190, 300], [270, 380], [350, 200], [430, 280], [510, 100], [590, 200]]), toolbar: ['line-tool-color', 'text-color', 'line-tool-width'], rows: PATTERN_ROWS },
  { name: 'xabcd-pattern', tool: asAny(xabcdPatternTool), drawing: () => pattern(xabcdPatternTool, XABCD_POINTS), toolbar: ['line-tool-color', 'background-color', 'text-color', 'line-tool-width'], rows: SHADED_PATTERN_ROWS },
  { name: 'cypher-pattern', tool: asAny(cypherPatternTool), drawing: () => pattern(cypherPatternTool, XABCD_POINTS), toolbar: ['line-tool-color', 'background-color', 'text-color', 'line-tool-width'], rows: SHADED_PATTERN_ROWS },
  { name: 'head-and-shoulders', tool: asAny(headAndShouldersTool), drawing: () => pattern(headAndShouldersTool, HS_POINTS), toolbar: ['line-tool-color', 'background-color', 'text-color', 'line-tool-width'], rows: SHADED_PATTERN_ROWS },
  { name: 'triangle-pattern', tool: asAny(trianglePatternTool), drawing: () => pattern(trianglePatternTool, [[110, 100], [110, 500], [510, 200], [510, 400]]), toolbar: ['line-tool-color', 'background-color', 'text-color', 'line-tool-width'], rows: SHADED_PATTERN_ROWS },
  {
    name: 'forecast',
    tool: asAny(forecastTool),
    drawing: () => forecast(),
    toolbar: ['line-tool-color', 'line-tool-width'],
    rows: ['line:line', 'source-text:color', 'source-background:color', 'source-border:color', 'target-text:color', 'target-background:color', 'target-border:color', 'success-text:color', 'success-background:color', 'failure-text:color', 'failure-background:color'],
  },
  { name: 'bars-pattern', tool: asAny(barsPatternTool), drawing: () => barsPattern(), toolbar: ['background-color'], rows: ['line:fill', 'mode:select', 'mirrored:checkbox', 'flipped:checkbox'] },
  {
    name: 'ghost-feed',
    tool: asAny(ghostFeedTool),
    drawing: () => ghostFeed(),
    toolbar: [],
    rows: ['average-hl:number', 'variance:number', 'candles-up:color', 'candles-down:color', 'borders:color', 'borders-down:color', 'wick:color', 'wick-down:color', 'transparency:number'],
  },
]

/** The toolbar a spec makes, as the usual button ids in its order. */
function toolbarIds(settings: ToolSettings<Drawing>): string[] {
  const bar = toolbarSpec(settings)
  const ids: string[] = []
  if (bar.line?.parts.includes('color')) ids.push('line-tool-color')
  if (bar.fill) ids.push('background-color')
  if (bar.text?.parts.includes('color')) ids.push('text-color')
  if (bar.line?.parts.includes('width')) ids.push('line-tool-width')
  if (bar.line?.parts.includes('style')) ids.push('style')
  for (const toggle of bar.toggles) ids.push(`toggle-${toggle.id}`)
  return ids
}

/** A value for `row` different from `value` (what a user might pick). */
function changed(row: ValueRow<Drawing>, value: unknown): unknown {
  const record = value as Record<string, unknown>
  switch (row.type) {
    case 'line': return { ...record, color: '#123456', width: 3, style: 'dotted', ...(record.on === undefined ? {} : { on: !record.on }) }
    case 'fill': return { ...record, color: '#123456', opacity: 0.5, ...(record.on === undefined ? {} : { on: !record.on }) }
    case 'color': return { ...record, color: '#123456', ...(record.on === undefined ? {} : { on: !record.on }) }
    case 'checkbox': return value !== true
    case 'select': return row.options.find((option) => option.value !== value)!.value
    case 'number': return value === 37 ? 38 : 37
    case 'textStyle': return { ...record, color: '#123456', size: 16, bold: record.bold !== true, italic: record.italic !== true }
    case 'levels': {
      // A drawn level recoloured and moved (none drawn: one switched on).
      const levels = (value as LevelSetting[]).map((level) => ({ ...level }))
      const drawn = levels.findIndex((level) => level.on && level.value > 0)
      const index = drawn >= 0 ? drawn : levels.findIndex((level) => level.value > 0)
      levels[index] = { ...levels[index], on: true, color: '#123456', value: 0.123 }
      return levels
    }
    default: return value
  }
}

/** Stored and loaded back, as a reload does. */
function reload<D extends Drawing>(drawing: D): D {
  const stored = JSON.parse(JSON.stringify(drawing)) as D
  expect(isPersistedDrawing(stored)).toBe(true)
  return normalizeDrawing(stored) as D
}

describe('declared settings', () => {
  for (const entry of CASES) {
    describe(entry.name, () => {
      const settings = entry.tool.settings as ToolSettings<Drawing>

      it('declares the usual layout’s rows', () => {
        expect(settings).toBeDefined()
        expect(valueRows(settings).map((row) => `${row.id}:${row.type}`)).toEqual(entry.rows)
      })

      it('makes the usual layout’s toolbar', () => {
        expect(toolbarIds(settings)).toEqual(entry.toolbar)
      })

      it('keeps a new drawing’s stored shape: no settings field is written by create', () => {
        const fresh = entry.tool.create(newBase(), at(300, 300), create) as unknown as Record<string, unknown>
        for (const key of ['showLeftLabels', 'timeLevels', 'grid', 'reverse', 'showPrices', 'showCoeffs', 'trendLine', 'textColor', 'fillBackground', 'source', 'mode', 'mirrored', 'averageHL', 'transparency']) {
          expect(fresh, key).not.toHaveProperty(key)
        }
      })

      it('every row’s value survives a write, a save and a reload', () => {
        for (const row of valueRows(settings)) {
          const drawing = entry.drawing()
          const before = readRow(drawing, row)
          const next = changed(row, before)
          expect(writeRow(drawing, row, next), row.id).toBe(true)
          const written = readRow(drawing, row)
          expect(written, row.id).not.toEqual(before)
          expect(written, row.id).toEqual(validateRowValue(row, next))
          expect(readRow(reload(drawing), row), row.id).toEqual(written)
        }
      })

      it('renders differently once any row changes', () => {
        const base = JSON.stringify(renderCalls(entry.tool, f, entry.drawing()))
        for (const row of valueRows(settings)) {
          // Colours of parts not drawn by default (a pending forecast's outcome,
          // a rising ghost feed's down candles) are exempt.
          if (entry.name === 'forecast' && row.id.startsWith('failure')) continue
          if (entry.name === 'ghost-feed' && row.id.endsWith('-down')) continue
          // Switched off as well as recoloured: a border in its body's colour (its default) looks like none.
          if (entry.name === 'ghost-feed' && row.id === 'borders') continue
          // Time-level labels need time levels, which start off (tested below).
          if (row.id === 'top-labels' || row.id === 'bottom-labels') continue
          const drawing = entry.drawing()
          writeRow(drawing, row, changed(row, readRow(drawing, row)))
          // Ghost feed sizes its candles from the chart's precision and its seed.
          expect(JSON.stringify(renderCalls(entry.tool, f, drawing)), `${entry.name} ${row.id}`).not.toBe(base)
        }
      })

      it('saves and applies a template of its own kind', () => {
        const source = entry.drawing()
        for (const row of valueRows(settings)) {
          if (row.type !== 'text') writeRow(source, row, changed(row, readRow(source, row)))
        }
        const payload = extractDrawingSettings(source)!
        expect(payload.family).toBe('tool')
        expect(templateFamilyFor(source.kind)).toBe('tool')
        const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
        expect(decoded.ok).toBe(true)
        const target = entry.drawing()
        const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload)!
        for (const row of valueRows(settings)) expect(readRow(applied, row), row.id).toEqual(readRow(source, row))
        // Geometry is the target's own.
        expect(JSON.stringify((applied as { a?: unknown; points?: unknown }).a ?? (applied as { points?: unknown }).points))
          .toBe(JSON.stringify((target as { a?: unknown }).a ?? (target as { points?: unknown }).points))
      })
    })
  }

  it('the dialog finds each kind’s spec', () => {
    for (const entry of CASES) expect(settingsFor(entry.drawing()), entry.name).toBe(entry.tool.settings)
  })
})

describe('bad stored values are dropped, not fatal', () => {
  const cases: [string, Drawing, Record<string, unknown>][] = [
    ['speed fan', speedFan(), { grid: 'yes', gridWidth: 9, timeLevels: [{ id: 1 }], reverse: 1, showLeftLabels: 'no' }],
    ['channel', channel(), { showPrices: 'no', horzLabelsAlign: 'up', labelFontSize: 900, coeffsAsPercents: 0 }],
    ['circle', circle(), { trendLine: 'on', trendLineStyle: 'wavy', coeffsAsPercents: 'x' }],
    ['time extension', timeExtension(), { vertLabelsAlign: 'side', showCoeffs: null }],
    ['wedge', wedge(), { trendLineColor: 7, showCoeffs: 'yes' }],
    ['pattern', pattern(xabcdPatternTool, XABCD_POINTS), { textColor: 5, fontSize: -1, bold: 'b', fillOpacity: 4, fillBackground: 'on' }],
    ['forecast', forecast(), { source: 'red', target: { text: 5 }, success: [1] }],
    ['bars pattern', barsPattern(), { mode: 'heikin', mirrored: 'yes', flipped: 2 }],
    ['ghost feed', ghostFeed(), { averageHL: -3, variance: 500, upColor: 1, drawWick: 'no', transparency: 'half' }],
  ]
  for (const [name, drawing, bad] of cases) {
    it(name, () => {
      const stored = JSON.parse(JSON.stringify({ ...drawing, ...bad })) as Record<string, unknown>
      expect(isPersistedDrawing(stored)).toBe(true)
      const loaded = normalizeDrawing(stored as unknown as Drawing) as unknown as Record<string, unknown>
      for (const key of Object.keys(bad)) expect(loaded, key).not.toHaveProperty(key)
    })
  }
})

// ----- what each option draws ---------------------------------------------------

const strokeStyles = (trace: Trace): unknown[] => trace.filter((call) => call[0] === '=' && call[1] === 'strokeStyle').map((call) => call[2])
const fillStyles = (trace: Trace): unknown[] => trace.filter((call) => call[0] === '=' && call[1] === 'fillStyle').map((call) => call[2])
const fonts = (trace: Trace): unknown[] => trace.filter((call) => call[0] === '=' && call[1] === 'font').map((call) => call[2])
const alphas = (trace: Trace): unknown[] => trace.filter((call) => call[0] === '=' && call[1] === 'globalAlpha').map((call) => call[2])
const fillTextAt = (trace: Trace): [string, number, number][] => callsOf(trace, 'fillText').map((call) => [String(call[0]), Number(call[1]), Number(call[2])])

describe('Fibonacci levels tables', () => {
  it('show the stored levels as coefficients, then the usual layout’s missing ones, off', () => {
    const row = findRow(fibonacciSpeedFanTool.settings!, 'levels')!
    const levels = readRow(speedFan(), row) as LevelSetting[]
    expect(levels.map((level) => level.value)).toEqual([0.236, 0.382, 0.5, 0.618, 0.786, 1, 0, 0.25, 0.75])
    expect(levels.map((level) => level.on)).toEqual([true, true, true, true, true, true, false, false, false])
    expect(levelTable(channel(), 'levels', () => [], REFERENCE_LEVELS.channel)).toHaveLength(24)
    // The circle's own 0 level stays, so its table runs one past the usual.
    expect(levelTable(circle(), 'levels', () => [], REFERENCE_LEVELS.circle)).toHaveLength(12)
  })

  it('write coefficients back as percentages, keeping each level’s id and fill', () => {
    const drawing = speedFan()
    const row = findRow(fibonacciSpeedFanTool.settings!, 'levels')!
    const ids = drawing.levels!.map((level) => level.id)
    const levels = readRow(drawing, row) as LevelSetting[]
    levels[2] = { ...levels[2], value: 0.55, color: '#abcdef' }
    levels[7] = { ...levels[7], on: true }
    writeRow(drawing, row, levels)
    expect(drawing.levels).toHaveLength(9)
    expect(drawing.levels!.slice(0, 6).map((level) => level.id)).toEqual(ids)
    expect(drawing.levels![2]).toMatchObject({ value: 55, color: '#abcdef', fillOpacity: 0.12, visible: true })
    expect(drawing.levels![7]).toMatchObject({ value: 25, visible: true })
    // The new ray draws.
    expect(textsOf(renderCalls(fibonacciSpeedFanTool, f, drawing))).toContain('0.25')
  })

  it('Use one colour strokes every level in the line colour; Background off drops the bands; Transparency sets them', () => {
    const one = renderCalls(fibonacciCircleTool, f, circle({ multicolor: false, lineColor: '#010203' }))
    expect(new Set(strokeStyles(one).filter((style) => style !== '#101014'))).toEqual(new Set([FIB_GUIDE_COLOR, '#010203']))
    expect(callsOf(renderCalls(fibonacciCircleTool, f, circle({ fillsHidden: true })), 'fill')).toHaveLength(0)
    const drawing = circle()
    writeRow(drawing, findRow(fibonacciCircleTool.settings!, 'transparency')!, 50)
    expect(drawing.levels!.every((level) => level.fillOpacity === 0.5)).toBe(true)
    expect(alphas(renderCalls(fibonacciCircleTool, f, drawing))).toContain(0.5)
  })
})

describe('fibonacci-speed-fan', () => {
  it('time levels: rays from a through the horizontal at b, labelled above and below the box', () => {
    const drawing = speedFan()
    const row = findRow(fibonacciSpeedFanTool.settings!, 'time-levels')!
    const levels = readRow(drawing, row) as LevelSetting[]
    expect(levels.map((level) => level.value)).toEqual([...REFERENCE_LEVELS.speedFan])
    expect(levels.every((level) => !level.on)).toBe(true)
    writeRow(drawing, row, levels.map((level) => ({ ...level, on: level.value === 0.5 })))
    const rays = rounded(speedFanTimeRays(drawing, f))
    // Half of a→b's 200px, on b's horizontal (y 200): the ray runs on to the plot's top.
    expect(rays[0].target).toEqual({ x: 210, y: 200 })
    expect(rays[0].end).toEqual({ x: 310, y: 0 })
    const labels = fillTextAt(renderCalls(fibonacciSpeedFanTool, f, drawing)).filter(([text]) => text === '0.5')
    expect(labels).toContainEqual(['0.5', 210, 196])
    expect(labels).toContainEqual(['0.5', 210, 404])
    expect(labels).toContainEqual(['0.5', 314, 300])
  })

  it('label sides default to b’s side; each run switches on its own', () => {
    expect(speedFanLabelSides(speedFan())).toEqual({ left: false, right: true, top: true, bottom: true })
    expect(speedFanLabelSides(speedFan({ b: at(10, 200) }))).toMatchObject({ left: true, right: false })
    const both = fillTextAt(renderCalls(fibonacciSpeedFanTool, f, speedFan({ showLeftLabels: true })))
    expect(both.filter(([text]) => text === '0.5').map(([, x]) => x)).toEqual([314, 106])
    expect(textsOf(renderCalls(fibonacciSpeedFanTool, f, speedFan({ showRightLabels: false })))).toEqual([])
  })

  it('grid: a line across the box at each level, in its own colour', () => {
    const trace = renderCalls(fibonacciSpeedFanTool, f, speedFan({ grid: true, gridColor: '#00ff00' }))
    expect(strokeStyles(trace)).toContain('#00ff00')
    // The 50% level's horizontal across a–b.
    const moves = rounded(callsOf(trace, 'moveTo'))
    expect(moves).toContainEqual([110, 300])
    expect(rounded(callsOf(trace, 'lineTo'))).toContainEqual([310, 300])
  })

  it('reverse turns the fan upside down in its box, from the Style tab or the menu', () => {
    const geometry = fanGeometry(speedFan({ reverse: true }), f)
    expect(geometry.origin).toEqual({ x: 110, y: 200 })
    expect(rounded(geometry.priceAt(0.25))).toEqual({ x: 310, y: 250 })
    expect(geometry.timeAt(0.5)).toEqual({ x: 210, y: 400 })
    const drawing = speedFan()
    const entries = fibonacciSpeedFanTool.menuEntries!(drawing, { edit: (change) => change(drawing) })
    const reverse = entries.find((entry) => 'label' in entry && entry.label === 'Reverse')
    expect(reverse).toBeDefined()
    ;(reverse as { run: () => void }).run()
    expect(drawing.reverse).toBe(true)
    expect(rounded(callsOf(renderCalls(fibonacciSpeedFanTool, f, drawing), 'moveTo'))).toContainEqual([110, 200])
  })
})

describe('fibonacci-channel', () => {
  it('labels: coefficient (value or percent) and price, each switchable', () => {
    expect(channelLabelText(channel(), 61.8, '238.20')).toBe('0.618  238.20')
    expect(channelLabelText(channel({ coeffsAsPercents: true }), 61.8, '238.20')).toBe('61.8%  238.20')
    expect(channelLabelText(channel({ showPrices: false }), 61.8, '238.20')).toBe('0.618')
    expect(channelLabelText(channel({ showCoeffs: false }), 61.8, '238.20')).toBe('238.20')
    expect(textsOf(renderCalls(fibonacciChannelTool, f, channel({ showCoeffs: false, showPrices: false })))).toEqual([])
    expect(textsOf(renderCalls(fibonacciChannelTool, f, channel({ coeffsAsPercents: true })))).toContain('50%  250.00')
  })

  it('label alignment: along the span’s left end, middle or right end; above, on or below the line', () => {
    // The 50% line: from (110, 450) to (310, 350).
    expect(rounded(channelLabelPlacement(channel(), f, -50))).toMatchObject({ x: 314, y: 347, align: 'left', baseline: 'bottom', price: 250 })
    expect(rounded(channelLabelPlacement(channel({ horzLabelsAlign: 'left', vertLabelsAlign: 'bottom' }), f, -50)))
      .toMatchObject({ x: 106, y: 453, align: 'right', baseline: 'top', price: 150 })
    expect(rounded(channelLabelPlacement(channel({ horzLabelsAlign: 'center', vertLabelsAlign: 'middle' }), f, -50)))
      .toMatchObject({ x: 210, y: 400, align: 'center', baseline: 'middle', price: 200 })
    const trace = renderCalls(fibonacciChannelTool, f, channel({ horzLabelsAlign: 'left' }))
    expect(fillTextAt(trace)).toContainEqual(['0.5  150.00', 106, 447])
  })

  it('font size', () => {
    expect(fonts(renderCalls(fibonacciChannelTool, f, channel({ labelFontSize: 16 })))).toContainEqual(expect.stringContaining('16px'))
    expect(fonts(renderCalls(fibonacciChannelTool, f, channel()))).toContainEqual(expect.stringContaining('11px'))
  })

  it('Coordinates: a, b and the 100% line’s price at mid-span', () => {
    const coordinates = fibonacciChannelTool.settings!.coordinates
    if (!coordinates) throw new Error('no coordinates')
    const drawing = channel()
    expect(coordinates.get(drawing)[2]).toEqual({ price: 250 - 100 })
    coordinates.set(drawing, 2, { price: 100 })
    expect(drawing.offsetPrice).toBeCloseTo(-150, 6)
  })
})

describe('trend line and coefficient labels', () => {
  it('trend line: as its row shows it (grey, dashed) until set, then the row’s line, or none', () => {
    // Unset, it draws what the row reads: a first edit to the row changes only what it edits.
    const unset = renderCalls(fibonacciCircleTool, f, circle())
    expect(strokeStyles(unset)).toContain(FIB_GUIDE_COLOR)
    expect(callsOf(unset, 'setLineDash')).toContainEqual([[8, 6]])
    expect(renderCalls(fibonacciCircleTool, f, circle({ trendLine: true }))).toEqual(unset)
    const styled = renderCalls(fibonacciCircleTool, f, circle({ trendLine: true, trendLineColor: '#ff00ff', trendLineWidth: 3, trendLineStyle: 'solid' }))
    expect(strokeStyles(styled)).toContain('#ff00ff')
    expect(strokeStyles(styled)).not.toContain(FIB_GUIDE_COLOR)
    const off = renderCalls(fibonacciWedgeTool, f, wedge({ trendLine: false }))
    expect(strokeStyles(off)).not.toContain(FIB_GUIDE_COLOR)
    expect(strokeStyles(renderCalls(fibonacciWedgeTool, f, wedge()))).toContain(FIB_GUIDE_COLOR)
    const time = renderCalls(fibonacciTimeExtensionTool, f, timeExtension({ trendLine: true, trendLineColor: '#ff00ff' }))
    // a→b and b→c.
    expect(strokeStyles(time).filter((style) => style === '#ff00ff')).toHaveLength(1)
    expect(rounded(callsOf(time, 'lineTo'))).toEqual(expect.arrayContaining([[210, 300], [310, 350]]))
  })

  it('circle labels as percents, or none', () => {
    expect(textsOf(renderCalls(fibonacciCircleTool, f, circle({ coeffsAsPercents: true })))).toContain('61.8%')
    expect(textsOf(renderCalls(fibonacciCircleTool, f, circle({ showCoeffs: false })))).toEqual([])
    expect(textsOf(renderCalls(fibonacciWedgeTool, f, wedge({ showCoeffs: false })))).toEqual([])
  })

  it('time extension labels: placed by alignment, or none', () => {
    expect(timeExtensionLabelPlacement(timeExtension(), f, 400)).toEqual({ x: 403, y: 597, align: 'left', baseline: 'bottom' })
    expect(timeExtensionLabelPlacement(timeExtension({ horzLabelsAlign: 'left', vertLabelsAlign: 'top' }), f, 400)).toEqual({ x: 397, y: 3, align: 'right', baseline: 'top' })
    expect(timeExtensionLabelPlacement(timeExtension({ horzLabelsAlign: 'center', vertLabelsAlign: 'middle' }), f, 400)).toEqual({ x: 400, y: 300, align: 'center', baseline: 'middle' })
    expect(fillTextAt(renderCalls(fibonacciTimeExtensionTool, f, timeExtension({ vertLabelsAlign: 'top' })))[0][2]).toBe(3)
    expect(textsOf(renderCalls(fibonacciTimeExtensionTool, f, timeExtension({ showCoeffs: false })))).toEqual([])
  })
})

describe('patterns', () => {
  it('Label: text colour, size, bold and italic on every label and ratio', () => {
    const trace = renderCalls(xabcdPatternTool, f, pattern(xabcdPatternTool, XABCD_POINTS, { textColor: '#00ff00', fontSize: 16, bold: false, italic: true }))
    expect(fillStyles(trace)).toContain('#00ff00')
    expect(new Set(fonts(trace))).toEqual(new Set(['italic 400 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif']))
    // The pill grows with the text.
    expect(callsOf(trace, 'arcTo').length + callsOf(trace, 'roundRect').length + callsOf(trace, 'lineTo').length).toBeGreaterThan(0)
    expect(fonts(renderCalls(abcdPatternTool, f, pattern(abcdPatternTool, [[110, 400], [210, 200], [310, 300], [410, 100]]))))
      .toContain('600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif')
  })

  it('Background: on by default where the pattern shades, off for head and shoulders; colour and opacity its own', () => {
    expect(callsOf(renderCalls(xabcdPatternTool, f, pattern(xabcdPatternTool, XABCD_POINTS)), 'fill').length).toBeGreaterThan(0)
    const off = renderCalls(xabcdPatternTool, f, pattern(xabcdPatternTool, XABCD_POINTS, { fillBackground: false }))
    expect(alphas(off)).not.toContain(0.15)
    expect(alphas(renderCalls(headAndShouldersTool, f, pattern(headAndShouldersTool, HS_POINTS)))).not.toContain(0.15)
    const on = renderCalls(headAndShouldersTool, f, pattern(headAndShouldersTool, HS_POINTS, { fillBackground: true, fillColor: '#ff0000', fillOpacity: 0.4 }))
    expect(fillStyles(on)).toContain('#ff0000')
    expect(alphas(on)).toContain(0.4)
    expect(alphas(renderCalls(trianglePatternTool, f, pattern(trianglePatternTool, [[110, 100], [110, 500], [510, 200], [510, 400]], { fillOpacity: 0.3 })))).toContain(0.3)
  })
})

describe('forecast', () => {
  it('status from the candles: success once b’s price is reached by b’s time, failure after, pending before', () => {
    // a at bar 5 (price 200), b at bar 15: the mock candles trade near 300.
    expect(forecastStatus(forecast(), candles)).toBe('success')
    expect(forecastStatus(forecast({ b: at(310, 0) }), candles)).toBe('failure')
    expect(forecastStatus(forecast({ b: at(1500, 0) }), candles)).toBe('pending')
    expect(forecastStatus(forecast({ b: at(10, 0) }), candles)).toBe('pending')
    // Downward: the low must reach it.
    expect(forecastStatus(forecast({ a: at(110, 200), b: at(310, 300) }), candles)).toBe('success')
  })

  it('labels: source, target and outcome in their colours; defaults follow the line, outcomes the usual layout’s', () => {
    const plain = forecast()
    expect(forecastLabelColor(plain, 'source', 'background')).toBe(plain.lineColor)
    expect(forecastLabelColor(plain, 'success', 'background')).toBe(FORECAST_SUCCESS_BACKGROUND)
    expect(forecastLabelColor(plain, 'failure', 'background')).toBe(FORECAST_FAILURE_BACKGROUND)
    const trace = renderCalls(forecastTool, f, forecast({
      source: { background: '#111111', text: '#222222', border: '#333333' },
      target: { background: '#444444' },
      success: { background: '#555555', text: '#666666' },
    }))
    expect(fillStyles(trace)).toEqual(expect.arrayContaining(['#111111', '#222222', '#444444', '#555555', '#666666']))
    expect(strokeStyles(trace)).toContain('#333333')
    expect(fillStyles(renderCalls(forecastTool, f, forecast({ b: at(310, 0), failure: { background: '#777777' } })))).toContain('#777777')
  })
})

describe('bars-pattern', () => {
  const source = candles.slice(5, 8)

  it('flipped reverses the bars in time, each opening where it closed', () => {
    const flipped = transformBars(source, false, true)
    expect(flipped.map((bar) => [bar.open, bar.close])).toEqual(source.slice().reverse().map((bar) => [bar.close, bar.open]))
    expect(flipped.map((bar) => bar.high)).toEqual(source.slice().reverse().map((bar) => bar.high))
  })

  it('mirrored reflects the bars upside down about the first open', () => {
    const pivot = source[0].open
    const mirrored = transformBars(source, true, false)
    expect(mirrored[0].open).toBe(pivot)
    expect(mirrored.map((bar) => bar.high)).toEqual(source.map((bar) => 2 * pivot - bar.low))
    expect(mirrored.map((bar) => bar.close)).toEqual(source.map((bar) => 2 * pivot - bar.close))
  })

  it('the copy still starts on the last close', () => {
    for (const overrides of [{ mirrored: true }, { flipped: true }, { mirrored: true, flipped: true }]) {
      const ghosts = barsPatternGhosts(barsPattern(overrides), candles, HOUR)
      expect(ghosts[0].open).toBe(candles[candles.length - 1].close)
    }
  })

  it('modes: HL and OC bars stroke a line per bar, line modes one polyline through their price', () => {
    const ghost = { time: 0, open: 10, high: 14, low: 8, close: 12, volume: 0 }
    expect(['line-close', 'line-open', 'line-high', 'line-low', 'line-hl2'].map((mode) => barsPatternLineValue(ghost, mode as never))).toEqual([12, 10, 14, 8, 11])
    const ghosts = barsPatternGhosts(barsPattern(), candles, HOUR)
    const hl = renderCalls(barsPatternTool, f, barsPattern({ mode: 'hl-bars' }))
    expect(callsOf(hl, 'fillRect')).toHaveLength(0)
    expect(rounded(callsOf(hl, 'moveTo'))).toContainEqual([810, 600 - ghosts[0].high])
    expect(rounded(callsOf(hl, 'lineTo'))).toContainEqual([810, 600 - ghosts[0].low])
    const oc = renderCalls(barsPatternTool, f, barsPattern({ mode: 'oc-bars' }))
    expect(rounded(callsOf(oc, 'moveTo'))).toContainEqual([810, 600 - ghosts[0].open])
    const line = renderCalls(barsPatternTool, f, barsPattern({ mode: 'line-hl2' }))
    expect(rounded(callsOf(line, 'moveTo'))).toContainEqual([810, 600 - (ghosts[0].high + ghosts[0].low) / 2])
    expect(callsOf(line, 'lineTo').length).toBeGreaterThanOrEqual(ghosts.length - 1)
  })

  it('has no Coordinates tab', () => {
    expect(barsPatternTool.settings!.coordinates).toBe(false)
  })
})

describe('ghost-feed', () => {
  it('Avg HL: each candle spans that many minimum ticks (bodies permitting)', () => {
    const ghosts = ghostFeedCandles(ghostFeed({ averageHL: 4000 }), HOUR, 0.01)
    // 40 price units each; the 20-unit bodies leave 10 either side.
    for (const ghost of ghosts) expect(ghost.high - ghost.low).toBeCloseTo(40, 9)
    expect(ghosts[0]).toMatchObject({ open: 200, close: 220 })
    expect(ghosts[0].high).toBeCloseTo(230, 9)
  })

  it('Variance: spans vary by up to that share, the same way every time', () => {
    const drawing = ghostFeed({ averageHL: 4000, variance: 50 })
    const spans = ghostFeedCandles(drawing, HOUR, 0.01).map((ghost) => ghost.high - ghost.low)
    expect(ghostFeedCandles(drawing, HOUR, 0.01).map((ghost) => ghost.high - ghost.low)).toEqual(spans)
    for (const span of spans) {
      expect(span).toBeGreaterThanOrEqual(20 - 1e-9)
      expect(span).toBeLessThanOrEqual(60 + 1e-9)
    }
    expect(new Set(spans.map((span) => span.toFixed(6))).size).toBeGreaterThan(1)
    // Another drawing's seed, other spans.
    expect(ghostFeedCandles({ ...drawing, id: 'other' }, HOUR, 0.01).map((ghost) => ghost.high - ghost.low)).not.toEqual(spans)
  })

  it('candle style: up/down bodies, borders and wicks in their colours; transparency', () => {
    const drawing = ghostFeed()
    expect(ghostCandleStyle(drawing)).toEqual({
      upColor: drawing.lineColor, downColor: drawing.lineColor, drawBorder: true, borderUpColor: drawing.lineColor,
      borderDownColor: drawing.lineColor, drawWick: true, wickUpColor: drawing.lineColor, wickDownColor: drawing.lineColor,
    })
    // Unset, it draws what its rows read: a first edit changes only what it edits.
    expect(renderCalls(ghostFeedTool, f, ghostFeed({ upColor: drawing.lineColor, drawBorder: true }))).toEqual(renderCalls(ghostFeedTool, f, drawing))
    const trace = renderCalls(ghostFeedTool, f, ghostFeed({ upColor: '#00aa00', downColor: '#aa0000', borderUpColor: '#0000aa', wickUpColor: '#aaaa00', transparency: 20 }))
    expect(fillStyles(trace)).toEqual(expect.arrayContaining(['#00aa00', '#aaaa00', '#0000aa']))
    // Borders beside the bodies, not over them: a see-through candle's edges show once.
    expect(callsOf(trace, 'strokeRect')).toHaveLength(0)
    expect(alphas(trace)).toContain(0.8)
    const bare = renderCalls(ghostFeedTool, f, ghostFeed({ upColor: '#00aa00', drawBorder: false, drawWick: false }))
    expect(callsOf(bare, 'strokeRect')).toHaveLength(0)
    expect(callsOf(bare, 'fillRect')).toHaveLength(5)
  })
})
