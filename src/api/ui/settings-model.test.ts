import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND } from '../options'
import { applyStyles, initialSettings, stylesOf, type ChartStylesInput } from '../styles'
import { allRows, applyChange, partsSummary, searchSettings, SETTINGS_TABS, type ColourControl, type SettingsRow, type SettingsState } from './settings-model'
import { ENGLISH } from './words'

const colors = { up: '#00aa00', down: '#aa0000', accent: '#7c3aed', bg: '#0f0f0f', grid: '#222222', text: '#dddddd', axisLine: '#333333', crosshair: '#9598a1' }

/** The dialog's state for a chart made with `styles` (as init() applies them), and the default legend and crosshair unless given. */
function stateFor(styles: ChartStylesInput = {}, legend = {}, crosshair = {}): SettingsState {
  const { settings, type } = applyStyles(initialSettings(), 'candles', styles)
  return { styles: stylesOf(settings, type), legend: { ...DEFAULT_LEGEND, ...legend }, crosshair: { ...DEFAULT_CROSSHAIR, ...crosshair }, colors }
}

const row = (state: SettingsState, id: string): SettingsRow => allRows(state, ENGLISH).find((entry) => entry.row.id === id)!.row
const colour = (state: SettingsState, id: string): ColourControl => {
  for (const { row: found } of allRows(state, ENGLISH)) {
    const control = ('colours' in found ? found.colours ?? [] : []).find((entry) => entry.id === id)
    if (control) return control
  }
  throw new Error(`no colour ${id}`)
}

describe('chart settings: init options to the dialog', () => {
  it('shows the defaults when nothing was given: the theme\'s colours under unset swatches', () => {
    const state = stateFor()
    const body = row(state, 'body')
    expect(body.kind === 'check' && body.get(state)).toBe(true)
    expect(colour(state, 'body-up').get(state)).toBeNull()
    expect(colour(state, 'body-up').fallback(state)).toBe('#00aa00')
    // Borders unset take the body's colour.
    expect(colour(state, 'borders-down').fallback(stateFor({ candle: { bar: { downColor: '#123456' } } }))).toBe('#123456')
    const watermark = row(state, 'watermark')
    expect(watermark.kind === 'check' && watermark.get(state)).toBe(false)
  })

  it('reflects styles, legend and crosshair given to init', () => {
    const state = stateFor({ candle: { bar: { upColor: '#26a69a', showWick: false } }, grid: { vertical: { show: false } }, watermark: { show: true, text: '@me', size: 'large' } },
      { volume: false, exchange: false }, { show: false })
    expect(colour(state, 'body-up').get(state)).toBe('#26a69a')
    const wick = row(state, 'wick')
    expect(wick.kind === 'check' && wick.get(state)).toBe(false)
    const vertical = row(state, 'grid-vertical')
    expect(vertical.kind === 'check' && vertical.get(state)).toBe(false)
    const text = row(state, 'watermark-text')
    expect(text.kind === 'text' && text.get(state)).toBe('@me')
    const size = row(state, 'watermark-size')
    expect(size.kind === 'choice' && size.choice.get(state)).toBe('large')
    const volume = row(state, 'volume')
    expect(volume.kind === 'check' && volume.get(state)).toBe(false)
    const title = row(state, 'title')
    expect(title.kind === 'parts' && partsSummary(title.parts, state, 'Hidden')).toBe('Symbol, interval')
    const crosshair = row(state, 'crosshair')
    expect(crosshair.kind === 'check' && crosshair.get(state)).toBe(false)
  })

  it('lists the chart type\'s own rows on the Symbol tab', () => {
    const ids = (styles: ChartStylesInput): string[] => SETTINGS_TABS[0].sections(stateFor(styles), ENGLISH)[0].rows.map((entry) => entry.id)
    expect(ids({})).toEqual(['prev-close', 'body', 'borders', 'wick'])
    expect(ids({ candle: { type: 'hollow' } })).toEqual(['body', 'borders', 'wick'])
    expect(ids({ candle: { type: 'bars' } })).toEqual(['prev-close', 'up', 'down', 'thin'])
    expect(ids({ candle: { type: 'area' } })).toEqual(['line', 'fill'])
    expect(ids({ candle: { type: 'renko' } })).toEqual(['up', 'down'])
  })
})

describe('chart settings: the dialog\'s changes to API calls', () => {
  const chart = () => ({ setStyles: vi.fn(), setLegend: vi.fn(), setCrosshair: vi.fn() })

  it('a candle colour, the grid and the watermark go to setStyles', () => {
    const state = stateFor()
    const target = chart()
    applyChange(target, colour(state, 'body-up').set('#112233'))
    expect(target.setStyles).toHaveBeenLastCalledWith({ candle: { bar: { upColor: '#112233' } } })
    const grid = row(state, 'grid-horizontal')
    if (grid.kind === 'check') applyChange(target, grid.set(false))
    expect(target.setStyles).toHaveBeenLastCalledWith({ grid: { horizontal: { show: false } } })
    applyChange(target, colour(state, 'grid-vertical').dash!.set('dotted'))
    expect(target.setStyles).toHaveBeenLastCalledWith({ grid: { vertical: { style: 'dotted' } } })
    const watermark = row(state, 'watermark')
    if (watermark.kind === 'check') applyChange(target, watermark.set(true))
    expect(target.setStyles).toHaveBeenLastCalledWith({ watermark: { show: true } })
    const opacity = row(state, 'watermark-opacity')
    if (opacity.kind === 'range') applyChange(target, opacity.set(40))
    expect(target.setStyles).toHaveBeenLastCalledWith({ watermark: { opacity: 0.4 } })
    applyChange(target, colour(state, 'body-up').set(null))
    expect(target.setStyles).toHaveBeenLastCalledWith({ candle: { bar: { upColor: null } } })
    expect(target.setLegend).not.toHaveBeenCalled()
  })

  it('the status line goes to setLegend, the crosshair\'s switch to setCrosshair and its colour to setStyles', () => {
    const state = stateFor()
    const target = chart()
    const values = row(state, 'chart-values')
    if (values.kind === 'check') applyChange(target, values.set(false))
    expect(target.setLegend).toHaveBeenLastCalledWith({ open: false, high: false, low: false, close: false })
    const crosshair = row(state, 'crosshair')
    if (crosshair.kind === 'check') applyChange(target, crosshair.set(false))
    expect(target.setCrosshair).toHaveBeenLastCalledWith({ show: false })
    applyChange(target, colour(state, 'crosshair').width!.set(2))
    expect(target.setStyles).toHaveBeenLastCalledWith({ crosshair: { horizontal: { line: { size: 2 } }, vertical: { line: { size: 2 } } } })
  })

  it('a gradient background starts from the colour in use; the area fill writes both stops', () => {
    const state = stateFor({ background: { color: '#101010' } })
    const background = row(state, 'background')
    expect(background.kind === 'choice' && background.choice.set('gradient')).toEqual({ styles: { background: { gradientTo: '#101010' } } })
    const area = stateFor({ candle: { type: 'area', area: { backgroundColor: [{ offset: 0, color: '#000001' }, { offset: 1, color: '#000002' }] } } })
    expect(colour(area, 'fill-top').set('#abcdef')).toEqual({ styles: { candle: { area: { backgroundColor: [{ offset: 0, color: '#000001' }, { offset: 1, color: '#abcdef' }] } } } })
  })

  it('every change applies to a real chart\'s styles as the dialog reads them back', () => {
    // setStyles(change) on the settings the dialog read, then read again: the row shows the change.
    let state = stateFor()
    const apply = (change: { styles?: ChartStylesInput }): void => {
      const { settings, type } = applyStyles(initialSettings(), 'candles', state.styles as ChartStylesInput)
      const next = applyStyles(settings, type, change.styles ?? {})
      state = { ...state, styles: stylesOf(next.settings, next.type) }
    }
    apply(colour(state, 'wick-down').set('#654321'))
    expect(colour(state, 'wick-down').get(state)).toBe('#654321')
    const size = row(state, 'text-size')
    if (size.kind === 'choice') apply(size.choice.set('14'))
    expect(state.styles.yAxis.tickText.size).toBe(14)
    expect(state.styles.xAxis.tickText.size).toBe(14)
  })

  it('search finds rows on any tab by their words', () => {
    const found = searchSettings('watermark', stateFor({ watermark: { show: true } }), ENGLISH)
    expect(found.map((entry) => entry.tab.id)).toEqual(['canvas'])
    expect(found[0].rows.map((entry) => entry.id)).toContain('watermark-text')
    expect(searchSettings('grid vertical', stateFor(), ENGLISH)[0].rows.map((entry) => entry.id)).toEqual(['grid-vertical'])
  })
})
