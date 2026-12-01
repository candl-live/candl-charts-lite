import { describe, expect, it } from 'vitest'
import { DEFAULT_CHART_SETTINGS, sanitizeChartSettings } from '../../chart/themes'
import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND } from '../options'
import { applyStyles, initialSettings, stylesOf, type ChartStylesInput } from '../styles'
import { allRows, partsSummary, searchSettings, SETTINGS_TABS, type SettingsRow, type SettingsState } from './settings-model'
import { ENGLISH } from './words'

// CandL's own chart settings cases, for what the package's window has: its tabs, the chart
// type's rows, the rows that show only with others, the drop-downs, the search and the
// settings read back from storage.

const colors = { up: '#00aa00', down: '#aa0000', accent: '#7c3aed', bg: '#0f0f0f', grid: '#222222', text: '#dddddd', axisLine: '#333333', crosshair: '#9598a1' }

function stateFor(styles: ChartStylesInput = {}): SettingsState {
  const { settings, type } = applyStyles(initialSettings(), 'candles', styles)
  return { styles: stylesOf(settings, type), legend: { ...DEFAULT_LEGEND }, crosshair: { ...DEFAULT_CROSSHAIR }, colors }
}

const tab = (id: string) => SETTINGS_TABS.find((entry) => entry.id === id)!
/** The labels of a tab's rows that show for `state`. */
const rows = (id: string, state = stateFor()): string[] =>
  tab(id).sections(state, ENGLISH).flatMap((section) => section.rows.filter((row) => !row.when || row.when(state)).map((row) => row.label))
const row = (state: SettingsState, id: string): SettingsRow => allRows(state, ENGLISH).find((entry) => entry.row.id === id)!.row

describe('the tabs', () => {
  it('are Symbol, Status line, Scales and lines, Canvas and Events (alerts and trading are the app\'s own)', () => {
    expect(SETTINGS_TABS.map((entry) => ENGLISH[entry.label as keyof typeof ENGLISH])).toEqual(['Symbol', 'Status line', 'Scales and lines', 'Canvas', 'Events'])
  })

  it('Events has the session breaks: a switch, and a swatch with opacity, width and style, all through setStyles', () => {
    expect(tab('events').sections(stateFor(), ENGLISH).map((section) => section.title)).toEqual(['Events'])
    expect(rows('events')).toEqual(['Session breaks'])
    const state = stateFor({ sessionBreaks: { show: false, color: '#ff00ff', size: 3, style: 'dashed' } })
    const breaks = row(state, 'session-breaks') as Extract<SettingsRow, { kind: 'check' }>
    expect(breaks.get(state)).toBe(false)
    expect(breaks.set(true)).toEqual({ styles: { sessionBreaks: { show: true } } })
    const swatch = breaks.colours![0]!
    expect(swatch.label).toBe('Session breaks')
    expect(swatch.opacity).toBe(true)
    expect([swatch.get(state), swatch.width!.get(state), swatch.dash!.get(state)]).toEqual(['#ff00ff', 3, 'dashed'])
    expect(swatch.fallback(stateFor())).toBe(colors.axisLine)
    expect(swatch.set('rgba(1, 2, 3, 0.5)')).toEqual({ styles: { sessionBreaks: { color: 'rgba(1, 2, 3, 0.5)' } } })
    expect(swatch.width!.set(2)).toEqual({ styles: { sessionBreaks: { size: 2 } } })
    expect(swatch.dash!.set('solid')).toEqual({ styles: { sessionBreaks: { style: 'solid' } } })
    expect(searchSettings('session', stateFor(), ENGLISH).map((found) => found.tab.id)).toEqual(['events'])
  })

  it('Symbol shows the chart type\'s own settings, then the data\'s', () => {
    expect(tab('symbol').sections(stateFor(), ENGLISH)[1].title).toBe('Data modification')
    expect(rows('symbol')).toEqual(['Colour bars based on previous close', 'Body', 'Borders', 'Wick', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'hollow' } }))).toEqual(['Body', 'Borders', 'Wick', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'bars' } }))).toEqual(['Colour bars based on previous close', 'Up colour', 'Down colour', 'Thin bars', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'line' } }))).toEqual(['Line', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'area' } }))).toEqual(['Line', 'Fill', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'columns' } }))).toEqual(['Colour bars based on previous close', 'Up colour', 'Down colour', 'Timezone'])
    expect(rows('symbol', stateFor({ candle: { type: 'renko' } }))).toEqual(['Up colour', 'Down colour', 'Timezone'])
  })

  it('the watermark\'s own rows show only while it\'s on', () => {
    expect(rows('canvas')).not.toContain('Size')
    expect(rows('canvas', stateFor({ watermark: { show: true } }))).toEqual(expect.arrayContaining(['Symbol', 'Interval', 'Size', 'Position', 'Custom text']))
  })

  it('a gradient background has a second colour', () => {
    const background = (state: SettingsState) => {
      const found = row(state, 'background')
      return found.kind === 'choice' ? found.colours?.map((control) => control.id) : undefined
    }
    expect(background(stateFor())).toEqual(['background'])
    expect(background(stateFor({ background: { color: '#101010', gradientTo: '#202020' } }))).toEqual(['background', 'background-bottom'])
  })
})

describe('the drop-downs', () => {
  const choice = (id: string) => {
    const found = row(stateFor(), id)
    if (found.kind !== 'choice') throw new Error(id)
    return found.choice
  }

  it('Date format: samples of Monday 29 September 1997', () => {
    expect(choice('date-format').choices(stateFor()).map((entry) => entry.label).slice(0, 4)).toEqual(["Q3 '97", 'Q3 1997', "29 Sep '97", "Sep '97"])
  })

  it('Time hours format sets the 12-hour clock', () => {
    const hours = choice('hours')
    expect(hours.set('12')).toEqual({ styles: { hour12: true } })
    expect(hours.get(stateFor())).toBe('24')
  })

  it('a set of switches reads "Value, line", or "Hidden" with none on', () => {
    const symbol = row(stateFor(), 'symbol')
    if (symbol.kind !== 'parts') throw new Error('symbol')
    const parts = symbol.parts.slice(0, 2)
    expect(parts.map((part) => part.label)).toEqual(['Value', 'Line'])
    expect(partsSummary(parts, stateFor(), 'Hidden')).toBe('Value, line')
    expect(partsSummary(parts, stateFor({ candle: { priceMark: { last: { text: { show: false } } } } }), 'Hidden')).toBe('Line')
    expect(partsSummary(parts, stateFor({ candle: { priceMark: { last: { text: { show: false }, line: { show: false } } } } }), 'Hidden')).toBe('Hidden')
  })
})

describe('the search', () => {
  it('finds rows on any tab by every word, in either spelling', () => {
    const found = (query: string) => searchSettings(query, stateFor(), ENGLISH).flatMap(({ tab: on, rows: hits }) => hits.map((hit) => `${ENGLISH[on.label as keyof typeof ENGLISH]}: ${hit.label}`))
    expect(found('crosshair')).toEqual(expect.arrayContaining(['Canvas: Crosshair']))
    expect(found('grid color')).toEqual(['Canvas: Vertical grid lines', 'Canvas: Horizontal grid lines'])
    expect(found('grid colour')).toEqual(found('grid color'))
    expect(found('timezone')).toEqual(['Symbol: Timezone'])
    expect(found('zzz')).toEqual([])
  })
})

describe('saved settings', () => {
  it('read back with every setting valid or its default', () => {
    const read = sanitizeChartSettings({
      timezone: 'Mars/Olympus', pricePrecision: 99, dateFormat: 'dd.MM', legendTitleMode: 'logo', scaleModesButtons: 'sometimes',
      lineWidth: 9, marginTop: -5, scaleTextSize: 13, gridVerticalStyle: 'wavy', areaTopColor: 'rgba(41, 98, 255, 0.28)', bgColor2: 'red',
    })
    expect(read).toMatchObject({
      timezone: 'Etc/UTC', pricePrecision: 15, dateFormat: "dd MMM 'yy", legendTitleMode: 'name', scaleModesButtons: 'always',
      lineWidth: 4, marginTop: 0, scaleTextSize: 11, gridVerticalStyle: 'dotted', areaTopColor: 'rgba(41, 98, 255, 0.28)', bgColor2: 'red',
    })
    expect(sanitizeChartSettings(null)).toEqual(DEFAULT_CHART_SETTINGS)
    expect(sanitizeChartSettings({ pricePrecision: null }).pricePrecision).toBeNull()
  })

  it('from older settings: one grid switch and colour become both directions\'', () => {
    expect(sanitizeChartSettings({ showGrid: false, gridColor: '#123456' })).toMatchObject({ gridVertical: false, gridHorizontal: false, gridVerticalColor: '#123456', gridHorizontalColor: '#123456' })
    expect(sanitizeChartSettings({ showGrid: true })).toMatchObject({ gridVertical: true, gridHorizontal: true, gridVerticalColor: null })
    // A setting of its own wins over the old one.
    expect(sanitizeChartSettings({ showGrid: false, gridVertical: true })).toMatchObject({ gridVertical: true, gridHorizontal: false })
  })

  it('the defaults: UTC, the market\'s own decimals, dotted vertical grid, dashed crosshair', () => {
    expect(DEFAULT_CHART_SETTINGS).toMatchObject({
      timezone: 'Etc/UTC', pricePrecision: null, legendVolume: true, legendBarChange: true, legendBackground: false,
      dayOfWeek: true, dateFormat: "dd MMM 'yy", scaleModesButtons: 'always', navButtons: 'hover', gridVerticalStyle: 'dotted',
      crosshairStyle: 'dashed', scaleTextSize: 11,
    })
  })
})
