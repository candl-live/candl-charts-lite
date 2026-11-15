import { describe, expect, it } from 'vitest'
import { ensureContrast } from '../../chart/contrast'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import type { Candle } from '../../core/types'
import type { PositionDrawing } from '../types'
import { textsOf } from './box-tool-test-support'
import { longPositionTool } from './long-position'
import { POSITION_DOWN_COLOR, POSITION_UP_COLOR, positionSizing } from './position-shared'
import { coordinatesFor, findRow, readRow, toolbarSpec, writeRow, type ValueRow } from './settings-kit'
import { shortPositionTool } from './short-position'
import { frame, newBase, recordingContext, renderContext, times, type Trace } from './test-support'
import type { DrawingToolModule, ToolSettings } from './types'

// Long / Short Position's settings, after the usual (they had none: the
// stand-in's line only). A long pressed at candle 10, 300 on the mock chart
// (600 tall) risks 5% of it: stop 270, target 360 (2R), its box 180px wide.
// The default account risks 1% of 10,000: $100, so 100 / 30 = 3.33 units.

type PositionTool = DrawingToolModule<PositionDrawing>

function spec(tool: PositionTool = longPositionTool): ToolSettings<PositionDrawing> {
  if (!tool.settings) throw new Error('no settings')
  return tool.settings
}

function row(id: string, tool: PositionTool = longPositionTool): ValueRow<PositionDrawing> {
  const found = findRow(spec(tool), id)
  if (!found) throw new Error(`no row ${id}`)
  return found
}

function position(overrides: Partial<PositionDrawing> = {}, tool: PositionTool = longPositionTool): PositionDrawing {
  const surface = frame()
  return { ...tool.create(newBase(), { time: times[10], price: 300 }, { intervalMs: 3_600_000, frame: surface, x: 210 }), ...overrides }
}

function draw(drawing: PositionDrawing, selected = true): Trace {
  const trace: Trace = []
  longPositionTool.render(recordingContext(trace), frame(), drawing, renderContext({ isSelected: () => selected }))
  return trace
}

const ids = (rows: ToolSettings<PositionDrawing>['style'] | undefined) => (rows ?? []).map((entry) => entry.type === 'group' ? '' : entry.id)

describe('position settings', () => {
  it('starts where the fixture says', () => {
    expect(position()).toMatchObject({ a: { price: 300 }, target: 360, stop: 270 })
    expect(textsOf(draw(position()))).toEqual(['Target: 60.00 (20.000%) 6,000, Amount: 10200', 'Stop: 30.00 (10.000%) 3,000, Amount: 9900', 'Open P&L: 0.00, Qty: 3.333', 'Risk/reward ratio: 2'])
  })

  it('declares the usual layout’s Inputs and Style, the same for long and short', () => {
    expect(ids(spec().inputs)).toEqual(['account-size', 'lot-size', 'risk-mode', 'risk', 'entry-price', 'profit-price', 'stop-price', 'qty-precision'])
    expect(ids(spec().style)).toEqual(['line', 'target-color', 'target-background', 'stop-color', 'stop-background', 'compact-stats', 'always-show-stats', 'price-labels'])
    expect(spec(shortPositionTool)).toBe(spec(longPositionTool))
  })

  it('keeps the toolbar it had: the line’s colour, width and style', () => {
    const bar = toolbarSpec(spec())
    expect(bar.line?.row.id).toBe('line')
    expect(bar.line?.parts).toEqual(['color', 'width', 'style'])
    expect(bar.fill).toBeUndefined()
    expect(bar.toggles).toEqual([])
  })

  it('reads a new position’s defaults', () => {
    const drawing = position()
    expect(readRow(drawing, row('account-size'))).toBe(10_000)
    expect(readRow(drawing, row('lot-size'))).toBe(1)
    expect(readRow(drawing, row('risk'))).toBe(1)
    expect(readRow(drawing, row('risk-mode'))).toBe('percent')
    expect(readRow(drawing, row('entry-price'))).toBe(300)
    expect(readRow(drawing, row('profit-price'))).toBe(360)
    expect(readRow(drawing, row('stop-price'))).toBe(270)
    expect(readRow(drawing, row('qty-precision'))).toBe('auto')
    expect(readRow(drawing, row('target-color'))).toEqual({ color: POSITION_UP_COLOR })
    expect(readRow(drawing, row('stop-background'))).toEqual({ color: POSITION_DOWN_COLOR, opacity: 0.13 })
  })

  it('sizes the trade from the account, risk and lot size', () => {
    expect(positionSizing(position())).toMatchObject({ riskMoney: 100, qty: 100 / 30, units: 100 / 30 })
    // 2% of 20,000: $400 over a 30 risk.
    expect(positionSizing(position({ accountSize: 20_000, risk: 2 }))).toMatchObject({ riskMoney: 400, qty: 400 / 30 })
    expect(positionSizing(position({ riskMode: 'money', risk: 50 }))).toMatchObject({ riskMoney: 50, qty: 50 / 30 })
    // Lots of 10: a tenth as many, the same units.
    const lots = positionSizing(position({ lotSize: 10 }))
    expect(lots.qty).toBeCloseTo(100 / 300, 12)
    expect(lots.units).toBeCloseTo(100 / 30, 12)
    expect(textsOf(draw(position({ accountSize: 20_000, risk: 2 })))).toEqual(['Target: 60.00 (20.000%) 6,000, Amount: 20800', 'Stop: 30.00 (10.000%) 3,000, Amount: 19600', 'Open P&L: 0.00, Qty: 13.333', 'Risk/reward ratio: 2'])
    expect(textsOf(draw(position({ lotSize: 10 })))).toEqual(['Target: 60.00 (20.000%) 6,000, Amount: 10200', 'Stop: 30.00 (10.000%) 3,000, Amount: 9900', 'Open P&L: 0.00, Qty: 0.333', 'Risk/reward ratio: 2'])
  })

  it('converts the risk when its unit changes, and a template’s risk lands in its own unit', () => {
    const drawing = position()
    writeRow(drawing, row('risk-mode'), 'money')
    expect(drawing).toMatchObject({ riskMode: 'money', risk: 100 })
    writeRow(drawing, row('risk-mode'), 'percent')
    expect(drawing.riskMode).toBeUndefined()
    expect(drawing.risk).toBe(1)
    const source = position({ riskMode: 'money', risk: 50, accountSize: 5_000 })
    const payload = extractDrawingSettings(source)!
    const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
    const applied = applyDrawingTemplate(position(), decoded.ok ? decoded.value : payload)!
    expect(applied).toMatchObject({ riskMode: 'money', risk: 50, accountSize: 5_000 })
  })

  it('moves the entry with its target and stop, and keeps each on its side', () => {
    const drawing = position()
    writeRow(drawing, row('entry-price'), 310)
    expect(drawing).toMatchObject({ a: { price: 310 }, b: { price: 310 }, target: 370, stop: 280 })
    writeRow(drawing, row('profit-price'), 250)
    expect(drawing.target).toBe(310)
    writeRow(drawing, row('stop-price'), 320)
    expect(drawing.stop).toBe(310)
    const short = position({}, shortPositionTool)
    writeRow(short, row('profit-price', shortPositionTool), 280)
    expect(short.target).toBe(280)
    writeRow(short, row('profit-price', shortPositionTool), 320)
    expect(short.target).toBe(300)
  })

  it('once the target or the stop is hit, reads Closed P&L in price, coloured by the result', () => {
    const drawing = position()
    const at = (index: number, low: number, high: number) => ({ time: times[index], open: 300, high, low, close: (low + high) / 2, volume: 1 })
    const closed = (candles: Candle[]) => {
      const trace: Trace = []
      longPositionTool.render(recordingContext(trace), frame(), drawing, renderContext({ candles, isSelected: () => true }))
      return trace
    }
    // Fills at 300, then reaches the target (360).
    const won = closed([at(11, 299, 301), at(12, 330, 361)])
    expect(textsOf(won)).toContain('Closed P&L: 60.00, Qty: 3.333')
    const wonFill = won.findIndex((call) => call[0] === 'fillText' && String(call[1]).startsWith('Closed P&L'))
    expect(won.slice(0, wonFill).filter((call) => call[0] === '=' && call[1] === 'fillStyle').at(-2)).toEqual(['=', 'fillStyle', ensureContrast(POSITION_UP_COLOR, '#ffffff')])
    // Fills, then falls through the stop (270).
    const lost = closed([at(11, 299, 301), at(12, 269, 299)])
    expect(textsOf(lost)).toContain('Closed P&L: -30.00, Qty: 3.333')
    const lostFill = lost.findIndex((call) => call[0] === 'fillText' && String(call[1]).startsWith('Closed P&L'))
    expect(lost.slice(0, lostFill).filter((call) => call[0] === '=' && call[1] === 'fillStyle').at(-2)).toEqual(['=', 'fillStyle', ensureContrast(POSITION_DOWN_COLOR, '#ffffff')])
  })

  it('prints the quantity at the precision chosen', () => {
    const drawing = position()
    writeRow(drawing, row('qty-precision'), 1)
    expect(drawing.qtyPrecision).toBe(1)
    expect(textsOf(draw(drawing))).toContain('Open P&L: 0.00, Qty: 3.3')
    writeRow(drawing, row('qty-precision'), 'auto')
    expect(drawing.qtyPrecision).toBeUndefined()
  })

  it('shows compact stats, stats when not selected, and price labels', () => {
    expect(textsOf(draw(position({ compactStats: true })))).toEqual(['60.00 (20.000%) 6,000, 10200', '30.00 (10.000%) 3,000, 9900', '0.00, 3.333, 2'])
    expect(textsOf(draw(position(), false))).toEqual([])
    expect(textsOf(draw(position({ alwaysShowStats: true }), false))).toHaveLength(4)
    expect(textsOf(draw(position({ priceLabels: true }), false))).toEqual(['360.00', '300.00', '270.00'])
  })

  it('draws the target and stop in their colours and their zones in their backgrounds', () => {
    const trace = draw(position({ targetColor: '#00ff00', stopFillColor: '#0000ff', targetFillOpacity: 0.26 }))
    // The reward zone first, at its background's opacity, in the target colour.
    expect(trace.slice(1, 3)).toEqual([['=', 'globalAlpha', 0.26], ['=', 'fillStyle', '#00ff00']])
    expect(trace.slice(4, 6)).toEqual([['=', 'globalAlpha', 0.13], ['=', 'fillStyle', '#0000ff']])
    expect(trace).toContainEqual(['=', 'strokeStyle', '#00ff00'])
    // The stop's own red until picked, whatever colour the chart's candles are.
    expect(trace).toContainEqual(['=', 'strokeStyle', POSITION_DOWN_COLOR])
  })

  it('lists the entry (price, time) and the box’s end (time) as its coordinates', () => {
    const drawing = position()
    const coordinates = coordinatesFor(spec(), drawing)!
    expect(coordinates.get(drawing)).toEqual([{ time: times[10], price: 300 }, { time: drawing.b.time }])
    coordinates.set(drawing, 1, { time: times[30] })
    expect(drawing.b.time).toBe(times[30])
    coordinates.set(drawing, 0, { price: 305, time: times[12] })
    expect(drawing).toMatchObject({ a: { time: times[12], price: 305 }, b: { price: 305 }, target: 365, stop: 275 })
  })

  it('saves its sizing and style as a template, never its prices', () => {
    const source = position({ accountSize: 50_000, lotSize: 100, qtyPrecision: 0, targetColor: '#00ff00', compactStats: true })
    const payload = extractDrawingSettings(source)!
    expect(payload.family === 'tool' && Object.keys(payload.settings)).not.toContain('entry-price')
    const target = position({ a: { time: times[5], price: 100 }, target: 120, stop: 90 })
    const applied = applyDrawingTemplate(target, payload)!
    expect(applied).toMatchObject({ accountSize: 50_000, lotSize: 100, qtyPrecision: 0, targetColor: '#00ff00', compactStats: true })
    expect(applied).toMatchObject({ a: { price: 100 }, target: 120, stop: 90 })
    // A long's template fits only longs.
    expect(applyDrawingTemplate(position({}, shortPositionTool), payload)).toBeNull()
  })

  it('drops malformed stored settings without rejecting the position', () => {
    const stored = JSON.parse(JSON.stringify(position({ accountSize: 5_000 }))) as Record<string, unknown>
    expect(normalizeDrawing(stored as unknown as PositionDrawing)).toBe(stored)
    const bad = { ...stored, accountSize: 0, lotSize: -1, risk: 'lots', riskMode: 'yolo', qtyPrecision: 1.5, targetColor: '', stopFillOpacity: 3, compactStats: 1 }
    expect(isPersistedDrawing(bad)).toBe(true)
    const normalized = normalizeDrawing(bad as unknown as PositionDrawing)
    for (const key of ['accountSize', 'lotSize', 'risk', 'riskMode', 'qtyPrecision', 'targetColor', 'stopFillOpacity', 'compactStats']) {
      expect(normalized, key).not.toHaveProperty(key)
    }
  })
})
