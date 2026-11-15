import { describe, expect, it } from 'vitest'
import { ensureContrast } from '../../chart/contrast'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import type { MeasureRangeDrawing } from '../types'
import { A, B, boxDrawing, textsOf } from './box-tool-test-support'
import { datePriceRangeTool } from './date-price-range'
import { dateRangeTool } from './date-range'
import { MEASURE_DOWN_COLOR, MEASURE_UP_COLOR } from './measure-shared'
import { priceRangeTool } from './price-range'
import { findRow, readRow, toolbarSpec, valueRows, writeRow, type ValueRow } from './settings-kit'
import { sigmaTapeTool } from './sigma-tape'
import { frame, recordingContext, renderContext, type Trace } from './test-support'
import type { DrawingToolModule, ToolSettings } from './types'

// The measuring tapes' settings (the usual Price / Date / Date and price
// range; Sigma Tape follows the last): the rows each declares, each new field
// through the rows, normalize and templates, and what each option changes on
// the canvas. The fixture: A (candle 10 at 290) to B (candle 20 at 330), so
// +40 (+13.79%) over 10 bars and 10 hours, volumes 20 … 30 summing to 275.

type RangeTool = DrawingToolModule<MeasureRangeDrawing>
const TAPES: RangeTool[] = [priceRangeTool, dateRangeTool, datePriceRangeTool, sigmaTapeTool]

function spec(tool: RangeTool): ToolSettings<MeasureRangeDrawing> {
  if (!tool.settings) throw new Error(`${tool.kind} has no settings`)
  return tool.settings
}

function row(tool: RangeTool, id: string): ValueRow<MeasureRangeDrawing> {
  const found = findRow(spec(tool), id)
  if (!found) throw new Error(`${tool.kind} has no row ${id}`)
  return found
}

function tape(tool: RangeTool, overrides: Partial<MeasureRangeDrawing> = {}, a = A, b = B): MeasureRangeDrawing {
  return { ...boxDrawing(tool, a, b), ...overrides }
}

function draw(tool: RangeTool, drawing: MeasureRangeDrawing): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), frame(), drawing, renderContext())
  return trace
}

const calls = (trace: Trace, name: string): unknown[][] => trace.filter((call) => call[0] === name)

describe('range tools: declared settings', () => {
  it('declares the usual layout’s rows, Border only on Date and price range and Sigma Tape, Extend only on the single-axis tapes', () => {
    const ids = (tool: RangeTool) => valueRows({ style: spec(tool).style }).map((entry) => entry.id)
    expect(ids(priceRangeTool)).toEqual(['line', 'background', 'extend', 'stats', 'label', 'label-background'])
    expect(ids(dateRangeTool)).toEqual(['line', 'background', 'extend', 'stats', 'label', 'label-background'])
    expect(ids(datePriceRangeTool)).toEqual(['line', 'border', 'background', 'stats', 'label', 'label-background'])
    expect(ids(sigmaTapeTool)).toEqual(['line', 'border', 'background', 'stats', 'label', 'label-background'])
    for (const tool of TAPES) {
      expect(spec(tool).text?.map((entry) => entry.type === 'group' ? '' : entry.id)).toEqual(['text'])
      expect(spec(tool).inputs).toBeUndefined()
    }
  })

  it('offers each tape its own stats', () => {
    const options = (tool: RangeTool) => {
      const stats = row(tool, 'stats')
      return stats.type === 'checklist' ? stats.options.map((option) => option.value) : []
    }
    expect(options(priceRangeTool)).toEqual(['price-range', 'percent-change', 'pips'])
    expect(options(dateRangeTool)).toEqual(['bars', 'date-range', 'volume'])
    expect(options(datePriceRangeTool)).toEqual(['price-range', 'percent-change', 'pips', 'bars', 'date-range', 'volume'])
    expect(options(sigmaTapeTool)).toEqual(['price-range', 'percent-change', 'pips', 'bars', 'date-range', 'volume', 'sigma', 'atr', 'percentile'])
  })

  it('makes the usual layout’s toolbar: line colour and width, background colour, text colour', () => {
    for (const tool of TAPES) {
      const bar = toolbarSpec(spec(tool))
      expect(bar.line?.row.id, tool.kind).toBe('line')
      expect(bar.line?.parts).toEqual(['color', 'width'])
      expect(bar.fill?.id).toBe('background')
      expect(bar.text?.row.id).toBe('label')
      expect(bar.text?.parts).toEqual(['color'])
      expect(bar.toggles).toEqual([])
    }
  })

  it('reads a new tape’s defaults: what it draws', () => {
    const rising = tape(datePriceRangeTool)
    const falling = tape(datePriceRangeTool, {}, B, A)
    expect(readRow(rising, row(datePriceRangeTool, 'line'))).toMatchObject({ color: MEASURE_UP_COLOR, width: 2, style: 'solid' })
    expect(readRow(falling, row(datePriceRangeTool, 'line'))).toMatchObject({ color: MEASURE_DOWN_COLOR })
    expect(readRow(rising, row(datePriceRangeTool, 'border'))).toEqual({ color: MEASURE_UP_COLOR, width: 1, style: 'dashed', opacity: 0.72, on: true })
    expect(readRow(rising, row(datePriceRangeTool, 'background'))).toEqual({ color: MEASURE_UP_COLOR, opacity: 0.16, on: true })
    expect(readRow(rising, row(datePriceRangeTool, 'stats'))).toEqual(['price-range', 'percent-change', 'bars', 'date-range', 'volume'])
    expect(readRow(rising, row(datePriceRangeTool, 'label'))).toEqual({ color: '#ffffff', size: 12, bold: false, italic: false })
    expect(readRow(rising, row(datePriceRangeTool, 'label-background'))).toEqual({ color: ensureContrast(MEASURE_UP_COLOR, '#ffffff'), opacity: 1, on: true })
    // Date Range isn't directional: its line colour is the drawing's.
    expect(readRow(tape(dateRangeTool), row(dateRangeTool, 'line'))).toMatchObject({ color: '#2962ff' })
    expect(readRow(tape(priceRangeTool, { extendRight: true }), row(priceRangeTool, 'extend'))).toBe('right')
    expect(readRow(tape(dateRangeTool, { extendTop: true, extendBottom: true }), row(dateRangeTool, 'extend'))).toBe('both')
  })
})

describe('range tools: writing settings', () => {
  it('a picked line colour stops the tape colouring by direction; re-picking the automatic one changes nothing', () => {
    const drawing = tape(priceRangeTool)
    const line = row(priceRangeTool, 'line')
    expect(writeRow(drawing, line, { color: MEASURE_UP_COLOR, width: 2, style: 'solid', opacity: 1 })).toBe(true)
    expect(drawing.customColor).toBeUndefined()
    writeRow(drawing, line, { color: '#ff9800', width: 3, style: 'dashed', opacity: 1 })
    expect(drawing).toMatchObject({ lineColor: '#ff9800', customColor: true, lineWidth: 3, lineStyle: 'dashed' })
    const trace = draw(priceRangeTool, drawing)
    expect(calls(trace, 'setLineDash')).toContainEqual(['setLineDash', [4, 3]])
    expect(trace).toContainEqual(['=', 'fillStyle', '#ff9800'])
    expect(trace).not.toContainEqual(['=', 'fillStyle', MEASURE_UP_COLOR])
  })

  it('editing one part of a row keeps its automatic parts automatic', () => {
    const drawing = tape(datePriceRangeTool)
    writeRow(drawing, row(datePriceRangeTool, 'border'), { ...(readRow(drawing, row(datePriceRangeTool, 'border')) as object), width: 3 })
    expect(drawing.borderWidth).toBe(3)
    expect(drawing.borderColor).toBeUndefined()
    expect(drawing.borderOpacity).toBeUndefined()
  })

  it('turns the background, border and label background off and on', () => {
    const drawing = tape(datePriceRangeTool)
    writeRow(drawing, row(datePriceRangeTool, 'background'), { color: 'red', opacity: 0.5, on: false })
    writeRow(drawing, row(datePriceRangeTool, 'border'), { color: 'red', width: 1, style: 'dashed', opacity: 0.72, on: false })
    writeRow(drawing, row(datePriceRangeTool, 'label-background'), { color: 'red', opacity: 1, on: false })
    expect(drawing).toMatchObject({ fillBackground: false, drawBorder: false, fillLabelBackground: false, fillColor: 'red', fillOpacity: 0.5 })
    const trace = draw(datePriceRangeTool, drawing)
    expect(calls(trace, 'fillRect')).toEqual([])
    expect(calls(trace, 'strokeRect')).toEqual([])
    // The label's text still prints, with no chip behind it.
    expect(textsOf(trace)).toEqual(['+40.00 (+13.79%)', '10 bars, 10h', 'Vol 275'])
    expect(calls(trace, 'fill').length).toBe(2)
    writeRow(drawing, row(datePriceRangeTool, 'background'), { color: 'red', opacity: 0.5, on: true })
    expect(drawing.fillBackground).toBeUndefined()
    expect(calls(draw(datePriceRangeTool, drawing), 'fillRect')).toEqual([['fillRect', 210, 270, 200, 40]])
  })

  it('draws the background, border and label in their own colours', () => {
    const drawing = tape(sigmaTapeTool, {
      fillColor: '#00ff00', fillOpacity: 0.4,
      borderColor: '#0000ff', borderWidth: 2, borderStyle: 'dotted', borderOpacity: 0.5,
      textColor: '#111111', fontSize: 16, bold: true, italic: true,
      labelBackgroundColor: '#eeeeee', labelBackgroundOpacity: 0.6,
    })
    const trace = draw(sigmaTapeTool, drawing)
    const box = trace.findIndex((call) => call[0] === 'fillRect')
    expect(trace.slice(box - 2, box)).toEqual([['=', 'fillStyle', '#00ff00'], ['=', 'globalAlpha', 0.4]])
    const border = trace.findIndex((call) => call[0] === 'strokeRect')
    expect(trace.slice(border - 4, border)).toEqual([['=', 'globalAlpha', 0.5], ['=', 'strokeStyle', '#0000ff'], ['=', 'lineWidth', 2], ['setLineDash', [1, 3]]])
    expect(trace).toContainEqual(['=', 'font', 'italic 700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'])
    expect(trace).toContainEqual(['=', 'fillStyle', '#eeeeee'])
    expect(trace).toContainEqual(['=', 'globalAlpha', 0.6])
    const text = trace.findIndex((call) => call[0] === 'fillText')
    expect(trace.slice(0, text)).toContainEqual(['=', 'fillStyle', '#111111'])
    // 16px text: lines 21px apart.
    const ys = calls(trace, 'fillText').map((call) => call[3] as number)
    expect(ys[1] - ys[0]).toBe(21)
  })

  it('extends the price tape sideways and the date tape up and down', () => {
    const price = tape(priceRangeTool)
    writeRow(price, row(priceRangeTool, 'extend'), 'both')
    expect(price).toMatchObject({ extendLeft: true, extendRight: true })
    expect(calls(draw(priceRangeTool, price), 'fillRect')).toEqual([['fillRect', 0, 270, 1000, 40]])
    const date = tape(dateRangeTool)
    writeRow(date, row(dateRangeTool, 'extend'), 'top')
    expect(date).toMatchObject({ extendTop: true, extendBottom: false })
    expect(calls(draw(dateRangeTool, date), 'fillRect')).toEqual([['fillRect', 210, 0, 200, 310]])
    writeRow(date, row(dateRangeTool, 'extend'), 'bottom')
    expect(calls(draw(dateRangeTool, date), 'fillRect')).toEqual([['fillRect', 210, 270, 200, 330]])
    expect(writeRow(date, row(dateRangeTool, 'extend'), 'left')).toBe(false)
  })
})

describe('range tools: stats and text', () => {
  const texts = (tool: RangeTool, overrides: Partial<MeasureRangeDrawing>, a = A, b = B) => textsOf(draw(tool, tape(tool, overrides, a, b)))

  it('reads the stats chosen, in the label’s order', () => {
    // 40 at 2 decimals is 4000 pips.
    expect(texts(priceRangeTool, { stats: ['pips'] })).toEqual(['+4000 pips'])
    expect(texts(priceRangeTool, { stats: ['percent-change'] })).toEqual(['+13.79%'])
    expect(texts(priceRangeTool, { stats: ['pips', 'price-range', 'percent-change'] })).toEqual(['+40.00 (+13.79%) +4000 pips'])
    expect(texts(priceRangeTool, { stats: ['price-range'] }, B, A)).toEqual(['−40.00'])
    expect(texts(dateRangeTool, { stats: ['bars'] })).toEqual(['10 bars'])
    expect(texts(dateRangeTool, { stats: ['date-range', 'volume'] })).toEqual(['10h', 'Vol 275'])
    expect(texts(datePriceRangeTool, { stats: ['volume', 'pips'] })).toEqual(['+4000 pips', 'Vol 275'])
  })

  it('draws no label when no stat is chosen and there is no text', () => {
    const trace = draw(priceRangeTool, tape(priceRangeTool, { stats: [] }))
    expect(textsOf(trace)).toEqual([])
    expect(calls(trace, 'fill').length).toBe(1)
  })

  it('reads only the stats its checklist offers', () => {
    const drawing = tape(priceRangeTool)
    writeRow(drawing, row(priceRangeTool, 'stats'), ['volume', 'pips'])
    expect(drawing.stats).toEqual(['pips'])
    // A stored stat it doesn't offer is ignored.
    expect(texts(priceRangeTool, { stats: ['volume', 'price-range'] })).toEqual(['+40.00'])
  })

  it('puts the custom text above the stats', () => {
    const drawing = tape(dateRangeTool)
    writeRow(drawing, row(dateRangeTool, 'text'), 'Breakout\nleg 2')
    expect(textsOf(draw(dateRangeTool, drawing))).toEqual(['Breakout', 'leg 2', '10 bars, 10h', 'Vol 275'])
    expect(texts(dateRangeTool, { text: 'Only', stats: [] })).toEqual(['Only'])
  })

  it('reads Sigma Tape’s σ, ATR and percentile as checklist items', () => {
    const all = texts(sigmaTapeTool, {})
    const sigma = all[all.length - 1]
    const parts = sigma.split(' · ')
    expect(parts).toHaveLength(3)
    expect(texts(sigmaTapeTool, { stats: ['sigma'] })).toEqual([parts[0]])
    expect(texts(sigmaTapeTool, { stats: ['atr', 'percentile'] })).toEqual([`${parts[1]} · ${parts[2]}`])
    expect(texts(sigmaTapeTool, { stats: ['bars', 'volume'] })).toEqual(['10 bars', 'Vol 275'])
  })
})

describe('range tools: stored settings', () => {
  it('keeps good settings and drops malformed ones without rejecting the tape', () => {
    const stored = JSON.parse(JSON.stringify(tape(datePriceRangeTool, {
      fillColor: '#00ff00', borderWidth: 3, stats: ['bars', 'volume'], text: 'mine', fontSize: 16,
    }))) as Record<string, unknown>
    expect(isPersistedDrawing(stored)).toBe(true)
    expect(normalizeDrawing(stored as unknown as MeasureRangeDrawing)).toBe(stored)
    const bad = { ...stored, fillOpacity: 4, borderWidth: 9, borderStyle: 'wavy', drawBorder: 'no', text: 7, fontSize: 'big', stats: ['bars', 'bogus', 'pips'], customColor: 1 }
    expect(isPersistedDrawing(bad)).toBe(true)
    const normalized = normalizeDrawing(bad as unknown as MeasureRangeDrawing) as MeasureRangeDrawing
    for (const key of ['fillOpacity', 'borderWidth', 'borderStyle', 'drawBorder', 'text', 'fontSize', 'customColor']) {
      expect(normalized, key).not.toHaveProperty(key)
    }
    expect(normalized.stats).toEqual(['pips', 'bars'])
    expect(normalized.fillColor).toBe('#00ff00')
    expect(normalizeDrawing({ ...stored, stats: 'all' } as unknown as MeasureRangeDrawing)).not.toHaveProperty('stats')
  })

  it('saves and applies its settings as a template of its own kind, not its text or points', () => {
    for (const tool of TAPES) {
      const source = tape(tool, { fillColor: '#00ff00', fillOpacity: 0.3, stats: ['volume'], text: 'mine', textColor: '#123456', fontSize: 16 })
      writeRow(source, row(tool, 'line'), { color: '#ff9800', width: 3, style: 'dotted', opacity: 1 })
      const payload = extractDrawingSettings(source)
      expect(payload).toMatchObject({ family: 'tool', drawingKind: tool.kind })
      const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
      expect(decoded.ok, tool.kind).toBe(true)
      const target = tape(tool, { text: 'theirs' }, { time: A.time, price: 100 }, { time: B.time, price: 50 })
      const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload!)!
      expect(applied, tool.kind).toMatchObject({ fillColor: '#00ff00', fillOpacity: 0.3, textColor: '#123456', fontSize: 16, lineColor: '#ff9800', lineWidth: 3, lineStyle: 'dotted', text: 'theirs' })
      expect(applied.a.price).toBe(100)
      const statsRow = row(tool, 'stats')
      const expectedStats = statsRow.type === 'checklist' && statsRow.options.some((option) => option.value === 'volume') ? ['volume'] : []
      expect(applied.stats).toEqual(expectedStats)
      // Not onto another kind.
      const other = TAPES.find((entry) => entry !== tool)!
      expect(applyDrawingTemplate(tape(other), payload!)).toBeNull()
    }
  })
})
