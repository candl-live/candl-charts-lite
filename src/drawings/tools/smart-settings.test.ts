import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import type { AnchoredVwapDrawing, Drawing, SmartLevelDrawing, VolumeXRayDrawing } from '../types'
import { anchoredVwapTool, cachedAnchoredVwap, resolvedBand } from './anchored-vwap'
import { boxDrawing, textsOf } from './box-tool-test-support'
import { findRow, readRow, toolbarSpec, valueRows, writeRow, type ValueRow } from './settings-kit'
import { cachedTouches, smartLevelTool, zoneShade } from './smart-level'
import { anchoredVwap, MAX_PROFILE_ROWS, profileRows, sourcePrice, valueArea, volumeProfile, vwapBand } from './smart-math'
import { candles, frame, newBase, recordingContext, renderContext, times, type Trace } from './test-support'
import type { DrawingToolModule, ToolSettings } from './types'
import { cachedProfile, volumeXRayTool, XRAY_DOWN_COLOR } from './volume-xray'

// The smart tools' settings: Anchored VWAP and Volume X-Ray after
// the usual Anchored VWAP and Fixed Range Volume Profile, Smart Level its
// own. The maths for every new input is checked against values worked out by
// hand on the fixture candles (test-support: candle i opens at
// 300 + (37i mod 23) − 11, closes 6 lower, level or 6 higher as i mod 3 is
// 0, 1 or 2, has 7 above and 5 below its body, and trades 10 + i).

function spec<D extends Drawing>(tool: DrawingToolModule<D>): ToolSettings<D> {
  if (!tool.settings) throw new Error(`${tool.kind} has no settings`)
  return tool.settings
}

function row<D extends Drawing>(tool: DrawingToolModule<D>, id: string): ValueRow<D> {
  const found = findRow(spec(tool), id)
  if (!found) throw new Error(`${tool.kind} has no row ${id}`)
  return found
}

const ids = <D,>(rows: ToolSettings<D>['style'] | undefined): string[] => (rows ?? []).map((entry) => entry.type === 'group' ? `[${entry.label}]` : entry.id)

function draw<D extends Drawing>(tool: DrawingToolModule<D>, drawing: D): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), frame(), drawing, renderContext())
  return trace
}

const calls = (trace: Trace, name: string): unknown[][] => trace.filter((call) => call[0] === name)

function roundTripTemplate<D extends Drawing>(source: D, target: D): D {
  const payload = extractDrawingSettings(source)
  expect(payload).toMatchObject({ family: 'tool', drawingKind: source.kind })
  const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
  expect(decoded.ok).toBe(true)
  return applyDrawingTemplate(target, decoded.ok ? decoded.value : payload!)!
}

// ----- Anchored VWAP --------------------------------------------------------------

describe('anchored VWAP settings', () => {
  const vwap = (overrides: Partial<AnchoredVwapDrawing> = {}): AnchoredVwapDrawing => ({
    ...anchoredVwapTool.create(newBase(), { time: times[30], price: 300 }, { intervalMs: 3_600_000, frame: frame(), x: 0 }),
    ...overrides,
  })

  it('declares the usual layout’s Inputs and Style', () => {
    expect(ids(spec(anchoredVwapTool).inputs)).toEqual([
      'bands-mode', 'band-1', 'band-1-multiplier', 'band-2', 'band-2-multiplier', 'band-3', 'band-3-multiplier', 'source',
    ])
    expect(ids(spec(anchoredVwapTool).style)).toEqual([
      'line', 'upper-1', 'lower-1', 'upper-2', 'lower-2', 'upper-3', 'lower-3', 'background-1', 'background-2', 'background-3', 'price-label',
    ])
    expect(spec(anchoredVwapTool).text).toBeUndefined()
  })

  it('makes the usual layout’s toolbar: the VWAP’s colour and width', () => {
    const bar = toolbarSpec(spec(anchoredVwapTool))
    expect(bar.line?.row.id).toBe('line')
    expect(bar.line?.parts).toEqual(['color', 'width'])
    expect(bar.fill).toBeUndefined()
    expect(bar.text).toBeUndefined()
    expect(bar.toggles).toEqual([])
  })

  it('reads a new VWAP’s defaults: band 1 on at 1σ, bands 2 and 3 off at 2 and 3, typical price', () => {
    const drawing = vwap()
    expect(readRow(drawing, row(anchoredVwapTool, 'bands-mode'))).toBe('stdev')
    expect(readRow(drawing, row(anchoredVwapTool, 'band-1'))).toBe(true)
    expect(readRow(drawing, row(anchoredVwapTool, 'band-2'))).toBe(false)
    expect(readRow(drawing, row(anchoredVwapTool, 'band-3-multiplier'))).toBe(3)
    expect(readRow(drawing, row(anchoredVwapTool, 'source'))).toBe('hlc3')
    expect(readRow(drawing, row(anchoredVwapTool, 'upper-1'))).toEqual({ color: '#2962ff', width: 1, style: 'solid', opacity: 0.5, on: true })
    expect(readRow(drawing, row(anchoredVwapTool, 'background-2'))).toEqual({ color: '#2962ff', opacity: 0.08, on: true })
    expect(readRow(drawing, row(anchoredVwapTool, 'price-label'))).toBe(true)
  })

  it('writes one band’s part and leaves the others as they were', () => {
    const drawing = vwap()
    writeRow(drawing, row(anchoredVwapTool, 'band-2'), true)
    writeRow(drawing, row(anchoredVwapTool, 'band-2-multiplier'), 2.5)
    expect(drawing.bands).toEqual([{}, { on: true, multiplier: 2.5 }])
    writeRow(drawing, row(anchoredVwapTool, 'lower-1'), { color: '#ff0000', width: 2, style: 'dashed', opacity: 0.5, on: true })
    expect(drawing.bands?.[0]).toEqual({ lowerColor: '#ff0000', lowerWidth: 2, lowerStyle: 'dashed' })
    expect(resolvedBand(drawing, 1)).toMatchObject({ on: true, multiplier: 2.5 })
    // Writing the default it already reads stores nothing.
    const fresh = vwap()
    writeRow(fresh, row(anchoredVwapTool, 'band-1-multiplier'), 1)
    expect(fresh.bands).toBeUndefined()
    expect(writeRow(fresh, row(anchoredVwapTool, 'source'), 'vwap')).toBe(false)
  })

  it('averages the chosen source (worked by hand from candle 30)', () => {
    // Candle 30 (O 295, H 302, L 284, C 289, volume 40), candle 31 (O 309,
    // H 316, L 304, C 309, volume 41). Close: (289·40 + 309·41) / 81 =
    // 299.1234…; σ = √((289²·40 + 309²·41)/81 − mean²) = 9.9992…
    const close = anchoredVwap(candles, times[30], 'close')!
    expect(close.start).toBe(30)
    expect(close.vwap[0]).toBe(289)
    expect(close.vwap[1]).toBeCloseTo((289 * 40 + 309 * 41) / 81, 10)
    const mean = (289 * 40 + 309 * 41) / 81
    expect(close.sigma[1]).toBeCloseTo(Math.sqrt((289 * 289 * 40 + 309 * 309 * 41) / 81 - mean * mean), 8)
    // (H+L)/2 of candles 30 and 31: 293 and 310.
    expect(anchoredVwap(candles, times[30], 'hl2')!.vwap[1]).toBeCloseTo((293 * 40 + 310 * 41) / 81, 10)
    const candle = candles[31]
    expect([sourcePrice(candle, 'open'), sourcePrice(candle, 'high'), sourcePrice(candle, 'low'), sourcePrice(candle, 'close')]).toEqual([309, 316, 304, 309])
    expect(sourcePrice(candle, 'hlc3')).toBeCloseTo((316 + 304 + 309) / 3, 10)
    expect(sourcePrice(candle, 'ohlc4')).toBeCloseTo((309 + 316 + 304 + 309) / 4, 10)
    expect(sourcePrice(candle, 'hlcc4')).toBeCloseTo((316 + 304 + 309 + 309) / 4, 10)
    // Percentage bands need no σ.
    expect([...anchoredVwap(candles, times[30], 'close', false)!.sigma].every((value) => value === 0)).toBe(true)
  })

  it('places each band by its multiplier, in σ or in percent', () => {
    const series = anchoredVwap(candles, times[30], 'close')!
    const mean = series.vwap[1]
    const sigma = series.sigma[1]
    expect(vwapBand(series, 1, 'stdev', 1, 1)).toBe(mean + sigma)
    expect(vwapBand(series, 1, 'stdev', 2, -1)).toBeCloseTo(mean - 2 * sigma, 10)
    expect(vwapBand(series, 1, 'stdev', 3, 1)).toBeCloseTo(mean + 3 * sigma, 10)
    expect(vwapBand(series, 1, 'percentage', 1, 1)).toBeCloseTo(mean * 1.01, 10)
    expect(vwapBand(series, 1, 'percentage', 2.5, -1)).toBeCloseTo(mean * 0.975, 10)
  })

  it('draws the bands that are on, their lines and fills, in their own styles', () => {
    const strokes = (drawing: AnchoredVwapDrawing) => calls(draw(anchoredVwapTool, drawing), 'stroke').length
    // Default: band 1's two lines, the VWAP and the flag's pole.
    expect(strokes(vwap())).toBe(4)
    expect(strokes(vwap({ bands: [{}, { on: true }, { on: true }] }))).toBe(8)
    expect(strokes(vwap({ bands: [{ on: false }] }))).toBe(2)
    expect(strokes(vwap({ bands: [{ upperOn: false }] }))).toBe(3)
    const fills = (drawing: AnchoredVwapDrawing) => calls(draw(anchoredVwapTool, drawing), 'fill').length
    // Band 1's fill, the flag's pennant and dot, and the price tag.
    expect(fills(vwap())).toBe(4)
    expect(fills(vwap({ bands: [{ fillOn: false }] }))).toBe(3)
    expect(fills(vwap({ bands: [{}, { on: true }] }))).toBe(5)
    const trace = draw(anchoredVwapTool, vwap({ bands: [{ upperColor: '#00ff00', upperWidth: 3, upperStyle: 'dotted', upperOpacity: 1 }] }))
    expect(trace).toContainEqual(['=', 'strokeStyle', '#00ff00'])
    expect(trace).toContainEqual(['=', 'lineWidth', 3])
    expect(trace).toContainEqual(['setLineDash', [1, 6]])
  })

  it('draws percentage bands where the maths puts them', () => {
    const drawing = vwap({ bandsMode: 'percentage', bands: [{ multiplier: 2 }], source: 'close' })
    const trace = draw(anchoredVwapTool, drawing)
    const series = cachedAnchoredVwap(drawing, candles)!
    const surface = frame()
    // The fill's first point: band 1's upper line at the anchor, 2% over the VWAP.
    const moveTo = calls(trace, 'moveTo')[0]
    expect(moveTo[2]).toBeCloseTo(surface.priceToY(series.vwap[0] * 1.02), 10)
  })

  it('hides its price label', () => {
    expect(textsOf(draw(anchoredVwapTool, vwap()))).toHaveLength(1)
    expect(textsOf(draw(anchoredVwapTool, vwap({ priceLabel: false })))).toEqual([])
  })

  it('recomputes for a new source or bands mode, not for a multiplier', () => {
    const drawing = vwap()
    const first = cachedAnchoredVwap(drawing, candles)
    drawing.bands = [{ multiplier: 2 }]
    expect(cachedAnchoredVwap(drawing, candles)).toBe(first)
    drawing.source = 'close'
    const bySource = cachedAnchoredVwap(drawing, candles)
    expect(bySource).not.toBe(first)
    drawing.bandsMode = 'percentage'
    expect(cachedAnchoredVwap(drawing, candles)).not.toBe(bySource)
  })

  it('drops malformed stored settings, band part by band part', () => {
    const stored = JSON.parse(JSON.stringify(vwap({ source: 'close', bands: [{ multiplier: 2 }] }))) as Record<string, unknown>
    expect(normalizeDrawing(stored as unknown as AnchoredVwapDrawing)).toBe(stored)
    const bad = { ...stored, source: 'vibes', bandsMode: 3, priceLabel: 'yes', bands: [{ multiplier: -1, upperColor: '', on: true }, 'x'] }
    expect(isPersistedDrawing(bad)).toBe(true)
    const normalized = normalizeDrawing(bad as unknown as AnchoredVwapDrawing) as AnchoredVwapDrawing
    expect(normalized).not.toHaveProperty('source')
    expect(normalized).not.toHaveProperty('bandsMode')
    expect(normalized).not.toHaveProperty('priceLabel')
    expect(normalized.bands).toEqual([{ on: true }, {}])
    expect(normalizeDrawing({ ...stored, bands: [{}, {}, {}, {}] } as unknown as AnchoredVwapDrawing)).not.toHaveProperty('bands')
  })

  it('saves and applies its inputs and style as a template', () => {
    const source = vwap({ source: 'close', bandsMode: 'percentage', priceLabel: false, lineColor: '#ff9800' })
    writeRow(source, row(anchoredVwapTool, 'band-3'), true)
    const applied = roundTripTemplate(source, vwap({ anchor: { time: times[5], price: 1 } }))
    expect(applied).toMatchObject({ source: 'close', bandsMode: 'percentage', priceLabel: false, lineColor: '#ff9800' })
    expect(resolvedBand(applied, 2).on).toBe(true)
    expect(applied.anchor).toEqual({ time: times[5], price: 1 })
  })
})

// ----- Volume X-Ray ---------------------------------------------------------------

describe('volume x-ray settings', () => {
  // Candles 0 to 2 over 280–304. Candle 0 (278–296, 10 traded) falls; candles
  // 1 (298–310, 11) and 2 (289–307, 12) rise.
  const FROM = { time: times[0], price: 280 }
  const TO = { time: times[2], price: 304 }
  const xray = (overrides: Partial<VolumeXRayDrawing> = {}): VolumeXRayDrawing => ({ ...boxDrawing(volumeXRayTool, FROM, TO), ...overrides })

  it('declares the usual layout’s FRVP Inputs and Style', () => {
    expect(ids(spec(volumeXRayTool).inputs)).toEqual(['rows-layout', 'row-count', 'row-size', 'volume', 'value-area', 'extend-right'])
    expect(ids(spec(volumeXRayTool).style)).toEqual([
      '[Volume profile]', 'values', 'width', 'placement', 'up-volume', 'down-volume', 'value-area-up', 'value-area-down', 'vah', 'val', 'poc', 'line',
    ])
  })

  it('has the usual layout’s bare toolbar: no colour, width or toggle buttons', () => {
    const bar = toolbarSpec(spec(volumeXRayTool))
    expect(bar).toEqual({ toggles: [] })
  })

  it('reads a new profile’s defaults: 24 rows of total volume over the whole box, 70% value area, POC on', () => {
    const drawing = xray()
    expect(readRow(drawing, row(volumeXRayTool, 'rows-layout'))).toBe('count')
    expect(readRow(drawing, row(volumeXRayTool, 'row-count'))).toBe(24)
    expect(readRow(drawing, row(volumeXRayTool, 'row-size'))).toBe(1)
    expect(readRow(drawing, row(volumeXRayTool, 'volume'))).toBe('total')
    expect(readRow(drawing, row(volumeXRayTool, 'value-area'))).toBe(70)
    expect(readRow(drawing, row(volumeXRayTool, 'width'))).toBe(100)
    expect(readRow(drawing, row(volumeXRayTool, 'up-volume'))).toEqual({ color: '#2962ff', opacity: 0.35 })
    expect(readRow(drawing, row(volumeXRayTool, 'down-volume'))).toEqual({ color: XRAY_DOWN_COLOR, opacity: 0.35 })
    expect(readRow(drawing, row(volumeXRayTool, 'poc'))).toEqual({ color: '#2962ff', width: 1, style: 'dashed', on: true })
    expect(readRow(drawing, row(volumeXRayTool, 'vah'))).toMatchObject({ on: false })
    expect(readRow(drawing, row(volumeXRayTool, 'line'))).toEqual({ color: '#2962ff', width: 2, style: 'solid', opacity: 1, on: true })
  })

  it('splits volume up and down by the candle’s direction', () => {
    // 6 rows of 4: candle 0 puts 10/18 a unit on 280–296 (down), candle 1
    // 11/12 a unit on 298–304 and candle 2 12/18 a unit on 289–304 (up).
    const profile = volumeProfile(candles, times[0], times[2], 280, 304, 6)
    const expectUp = [0, 0, 3 * (12 / 18), 4 * (12 / 18), 4 * (12 / 18) + 2 * (11 / 12), 4 * (12 / 18) + 4 * (11 / 12)]
    const expectDown = [4, 4, 4, 4, 0, 0].map((units) => units * (10 / 18))
    profile.up.forEach((volume, index) => expect(volume, `up ${index}`).toBeCloseTo(expectUp[index], 10))
    profile.down.forEach((volume, index) => expect(volume, `down ${index}`).toBeCloseTo(expectDown[index], 10))
    profile.rows.forEach((volume, index) => expect(volume).toBeCloseTo(expectUp[index] + expectDown[index], 10))
    expect(profile.poc).toBe(5)
  })

  it('lays rows out by count or by size', () => {
    expect(profileRows(280, 304, 'count', 6, 2)).toEqual({ rowCount: 6 })
    expect(profileRows(280, 304, 'size', 6, 2)).toEqual({ rowCount: 12, rowHeight: 2 })
    // 24 / 5 rounds up: five rows, the top one running past 304.
    expect(profileRows(280, 304, 'size', 6, 5)).toEqual({ rowCount: 5, rowHeight: 5 })
    expect(profileRows(280, 304, 'size', 6, 0.001)).toEqual({ rowCount: MAX_PROFILE_ROWS })
    expect(profileRows(280, 304, 'size', 6, 0)).toEqual({ rowCount: 6 })
    expect(profileRows(280, 304, 'count', 9999, 1)).toEqual({ rowCount: MAX_PROFILE_ROWS })
    // Rows of 5: 280–285 holds candle 0's 5 units (10/18 each) = 2.78.
    const bySize = cachedProfile(xray({ rowsLayout: 'size', rowSize: 5 }), candles)
    expect(bySize.rows).toHaveLength(5)
    expect(bySize.rowHeight).toBe(5)
    expect(bySize.rows[0]).toBeCloseTo(5 * (10 / 18), 10)
    // The top row, 300–305, holds only the box's 300–304: 4 units each of candles 1 and 2.
    expect(bySize.rows[4]).toBeCloseTo(4 * (11 / 12) + 4 * (12 / 18), 10)
    expect(cachedProfile(xray({ rowCount: 6 }), candles).rows).toHaveLength(6)
  })

  it('finds the value area around the POC', () => {
    // 6 rows: 2.22, 2.22, 4.22, 4.89, 4.5, 6.33 (24.39 in all; 70% is 17.07).
    // From row 5: nothing above, so 4.5 (10.83), 4.89 (15.72), 4.22 (19.94).
    const rows = [20 / 9, 20 / 9, 38 / 9, 44 / 9, 4.5, 57 / 9]
    expect(valueArea(rows, 5, 70)).toEqual({ from: 2, to: 5 })
    expect(valueArea(rows, 5, 20)).toEqual({ from: 5, to: 5 })
    expect(valueArea(rows, 5, 100)).toEqual({ from: 0, to: 5 })
    // A tie takes the row above.
    expect(valueArea([1, 5, 1], 1, 80)).toEqual({ from: 1, to: 2 })
    expect(valueArea(rows, -1, 70)).toBeNull()
    // The default box: 24 rows, POC 18, value area rows 10–23.
    expect(cachedProfile(xray(), candles).valueArea).toEqual({ from: 10, to: 23 })
    expect(cachedProfile(xray({ valueAreaPercent: 50 }), candles).valueArea).toEqual({ from: 14, to: 23 })
  })

  it('draws VAH and VAL at the value area’s edges, and runs the lines right when extended', () => {
    // 6 rows of 4, value area rows 2–5: VAL 288, VAH 304; POC row 5 → 302.
    const drawing = xray({ rowCount: 6, vahOn: true, valOn: true, vahColor: '#00ff00' })
    const trace = draw(volumeXRayTool, drawing)
    expect(textsOf(trace)).toEqual(['POC 302.00', 'VAH 304.00', 'VAL 288.00', expect.stringMatching(/^Σ /)])
    expect(trace).toContainEqual(['=', 'strokeStyle', '#00ff00'])
    const ends = calls(draw(volumeXRayTool, { ...drawing, extendRight: true }), 'lineTo').map((call) => call[1])
    expect(ends).toEqual([1000, 1000, 1000])
    expect(calls(trace, 'lineTo').map((call) => call[1])).toEqual([50, 50, 50])
    // POC off: no POC line or tag.
    expect(textsOf(draw(volumeXRayTool, { ...drawing, pocOn: false }))[0]).toBe('VAH 304.00')
  })

  it('draws up/down, total or delta bars, sized to the box’s width share and placed left or right', () => {
    // 6 rows over x 10–50 (40px). Row 5 (the busiest, 6.33) is all up.
    const bars = (overrides: Partial<VolumeXRayDrawing>) => calls(draw(volumeXRayTool, xray({ rowCount: 6, ...overrides })), 'fillRect')
    const total = bars({})
    expect(total).toHaveLength(6)
    expect(total[5][1]).toBe(10)
    expect(total[5][3]).toBeCloseTo(40, 10)
    // Up/down: rows 2 and 3 have both, so two bars each.
    const upDown = bars({ volumeMode: 'up-down' })
    expect(upDown).toHaveLength(8)
    // Row 2: up 2.0 then down 2.22 after it, both scaled to the busiest row.
    expect(upDown[2][3]).toBeCloseTo((2 / (57 / 9)) * 40, 10)
    expect(upDown[3][1]).toBeCloseTo(10 + (2 / (57 / 9)) * 40, 10)
    expect(upDown[3][3]).toBeCloseTo(((20 / 9) / (57 / 9)) * 40, 10)
    // Delta: |up − down| scaled to the largest delta (row 5's 6.33).
    const delta = bars({ volumeMode: 'delta' })
    expect(delta[0][3]).toBeCloseTo(((20 / 9) / (57 / 9)) * 40, 10)
    // Half the box, from the right.
    const right = bars({ profileWidth: 50, placement: 'right' })
    expect(right[5][3]).toBeCloseTo(20, 10)
    expect(right[5][1]).toBeCloseTo(50 - 20, 10)
  })

  it('colours bars up, down and in the value area', () => {
    const trace = draw(volumeXRayTool, xray({ rowCount: 6, volumeMode: 'up-down', upColor: '#00ff00', downColor: '#ff0000', valueAreaDownColor: '#880000', valueAreaDownOpacity: 0.9 }))
    expect(trace).toContainEqual(['=', 'fillStyle', '#00ff00'])
    // Rows 0 and 1 (all down) are outside the value area; rows 2 and 3 (up
    // then down) inside, where up keeps its colour and down takes the area's.
    const fills = trace.filter((call) => call[0] === '=' && call[1] === 'fillStyle').map((call) => call[2])
    expect(fills.slice(0, 5)).toEqual(['#ff0000', '#00ff00', '#880000', '#00ff00', '#880000'])
    expect(trace).toContainEqual(['=', 'globalAlpha', 0.9])
  })

  it('prints each row’s volume when Values is on', () => {
    const texts = textsOf(draw(volumeXRayTool, xray({ rowCount: 6, showValues: true })))
    expect(texts.slice(0, 6)).toEqual(['2.22', '2.22', '4.22', '4.89', '4.50', '6.33'])
  })

  it('outlines the box in its own line, or not at all', () => {
    expect(calls(draw(volumeXRayTool, xray({ boxOn: false })), 'strokeRect')).toEqual([])
    const trace = draw(volumeXRayTool, xray({ boxColor: '#123456', boxWidth: 3 }))
    const at = trace.findIndex((call) => call[0] === 'strokeRect')
    expect(trace.slice(0, at)).toContainEqual(['=', 'strokeStyle', '#123456'])
    expect(trace.slice(0, at)).toContainEqual(['=', 'lineWidth', 3])
    expect(trace[at + 1]).toEqual(['restore'])
  })

  it('is hit over its bars where they are drawn', () => {
    const surface = frame()
    const data = { candles }
    const wide = xray({ b: { time: times[30], price: 304 }, rowCount: 6, placement: 'right', profileWidth: 50 })
    // Row 2 (288–292), clear of the box's edges, grows from x 610 into the
    // right half: hit at its root, not in the left half.
    const y = surface.priceToY(290)
    expect(volumeXRayTool.hitTest(wide, surface, 600, y, data)).toBe(true)
    expect(volumeXRayTool.hitTest(wide, surface, 100, y, data)).toBe(false)
    expect(volumeXRayTool.hitTest({ ...wide, placement: 'left' }, surface, 600, y, data)).toBe(false)
  })

  it('recomputes when a computed input changes, not for how it’s drawn', () => {
    const drawing = xray()
    const first = cachedProfile(drawing, candles)
    drawing.volumeMode = 'delta'
    drawing.placement = 'right'
    expect(cachedProfile(drawing, candles)).toBe(first)
    for (const change of [{ rowCount: 12 }, { rowsLayout: 'size' as const }, { rowSize: 2 }, { valueAreaPercent: 60 }]) {
      const before = cachedProfile(drawing, candles)
      Object.assign(drawing, change)
      expect(cachedProfile(drawing, candles), JSON.stringify(change)).not.toBe(before)
    }
  })

  it('drops malformed stored settings', () => {
    const stored = JSON.parse(JSON.stringify(xray({ rowCount: 6, volumeMode: 'delta' }))) as Record<string, unknown>
    expect(normalizeDrawing(stored as unknown as VolumeXRayDrawing)).toBe(stored)
    const bad = { ...stored, rowCount: 0, rowSize: -1, volumeMode: 'all', valueAreaPercent: 150, placement: 'top', pocWidth: 7, vahStyle: 'wavy', upOpacity: 2 }
    expect(isPersistedDrawing(bad)).toBe(true)
    const normalized = normalizeDrawing(bad as unknown as VolumeXRayDrawing)
    for (const key of ['rowCount', 'rowSize', 'volumeMode', 'valueAreaPercent', 'placement', 'pocWidth', 'vahStyle', 'upOpacity']) {
      expect(normalized, key).not.toHaveProperty(key)
    }
  })

  it('saves and applies a template, its row size (a price) left out', () => {
    const source = xray({ rowsLayout: 'size', rowSize: 2, rowCount: 12, volumeMode: 'up-down', valueAreaPercent: 60, vahOn: true, upColor: '#00ff00', boxOn: false })
    const applied = roundTripTemplate(source, xray({ a: { time: times[5], price: 100 } }))
    expect(applied).toMatchObject({ rowsLayout: 'size', rowCount: 12, volumeMode: 'up-down', valueAreaPercent: 60, vahOn: true, upColor: '#00ff00', boxOn: false })
    expect(applied.rowSize).toBeUndefined()
    expect(applied.a).toEqual({ time: times[5], price: 100 })
  })
})

// ----- Smart Level ----------------------------------------------------------------

describe('smart level settings', () => {
  const level = (overrides: Partial<SmartLevelDrawing> = {}): SmartLevelDrawing => ({
    ...smartLevelTool.create(newBase(), { time: times[5], price: 320 }, { intervalMs: 3_600_000, frame: frame(), x: 0 }),
    ...overrides,
  })

  it('declares its rows and a line-and-zone toolbar', () => {
    expect(ids(spec(smartLevelTool).style)).toEqual(['line', 'background', 'zone-height', 'touch-labels', 'price-label'])
    const bar = toolbarSpec(spec(smartLevelTool))
    expect(bar.line?.parts).toEqual(['color', 'width', 'style'])
    expect(bar.fill?.id).toBe('background')
    expect(bar.toggles).toEqual([])
    expect(readRow(level(), row(smartLevelTool, 'zone-height'))).toBe(0.4)
    expect(readRow(level(), row(smartLevelTool, 'background'))).toEqual({ color: '#2962ff', opacity: 0.35, on: true })
    expect(readRow(level(), row(smartLevelTool, 'touch-labels'))).toBe(true)
  })

  it('counts touches over the zone height chosen', () => {
    // At 320: ±0.2% (319.36–320.64) price came in twice; ±2% (313.6–326.4) five
    // separate times (candles 3, 9, 15, 18 and 27–28, each 3+ quiet bars apart).
    const drawing = level()
    expect(cachedTouches(drawing, candles)).toBe(2)
    expect(writeRow(drawing, row(smartLevelTool, 'zone-height'), 4)).toBe(true)
    expect(drawing.heightPercent).toBe(4)
    expect(cachedTouches(drawing, candles)).toBe(5)
    expect(textsOf(draw(smartLevelTool, drawing))).toEqual(['★ 5 touches', '320.00'])
    // Clamped to its bounds.
    writeRow(drawing, row(smartLevelTool, 'zone-height'), 0)
    expect(drawing.heightPercent).toBe(0.01)
  })

  it('shades the zone up to its background’s opacity, or not at all', () => {
    expect(zoneShade(0)).toBe(0.1)
    expect(zoneShade(12)).toBe(0.35)
    expect(zoneShade(12, 0.7)).toBeCloseTo(0.7, 10)
    expect(zoneShade(0, 0.7)).toBeCloseTo(0.2, 10)
    const trace = draw(smartLevelTool, level({ zoneColor: '#00ff00', zoneOpacity: 0.7 }))
    expect(trace).toContainEqual(['=', 'fillStyle', '#00ff00'])
    expect(calls(draw(smartLevelTool, level({ zoneBackground: false })), 'fillRect')).toEqual([])
  })

  it('hides its touch and price labels', () => {
    expect(textsOf(draw(smartLevelTool, level({ touchLabels: false })))).toEqual(['320.00'])
    expect(textsOf(draw(smartLevelTool, level({ priceLabel: false })))).toEqual(['2 touches'])
  })

  it('drops malformed stored settings and saves a template', () => {
    const stored = JSON.parse(JSON.stringify(level({ zoneOpacity: 0.5 }))) as Record<string, unknown>
    expect(normalizeDrawing(stored as unknown as SmartLevelDrawing)).toBe(stored)
    const normalized = normalizeDrawing({ ...stored, zoneOpacity: 3, touchLabels: 'no', zoneColor: 5 } as unknown as SmartLevelDrawing)
    expect(normalized).not.toHaveProperty('zoneOpacity')
    expect(normalized).not.toHaveProperty('touchLabels')
    expect(normalized).not.toHaveProperty('zoneColor')
    const applied = roundTripTemplate(level({ heightPercent: 1.5, touchLabels: false, zoneColor: '#00ff00' }), level({ anchor: { time: times[1], price: 100 } }))
    expect(applied).toMatchObject({ heightPercent: 1.5, touchLabels: false, zoneColor: '#00ff00', anchor: { time: times[1], price: 100 } })
  })
})

describe('smart tools: settings rows', () => {
  it('give every value row a unique id', () => {
    for (const tool of [anchoredVwapTool, volumeXRayTool, smartLevelTool] as DrawingToolModule<Drawing>[]) {
      const rowIds = valueRows(spec(tool)).map((entry) => entry.id)
      expect(new Set(rowIds).size, tool.kind).toBe(rowIds.length)
    }
  })
})
