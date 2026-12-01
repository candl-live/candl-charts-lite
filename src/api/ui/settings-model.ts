// Chart settings' tabs, sections and rows: candl.live's for what the package has, read from the
// chart's public state (getStyles, getLegend, getCrosshair) and written back through setStyles,
// setLegend and setCrosshair. Pure: the dialog (chart-settings.ts) draws it, the tests read it.
import { DATE_FORMATS, formatDate } from '../../chart/scales'
import { LINE_DASHES, SCALE_TEXT_SIZES } from '../../chart/themes'
import { CITY_ZONES, clockFor, LOCAL_ZONE, UTC_ZONE } from '../../chart/timezones'
import type { CrosshairParts, LegendParts } from '../options'
import type { ChartStyles, ChartStylesInput, LineStyle } from '../styles'
import type { ENGLISH } from './words'

/** What the dialog reads: the chart's styles, legend and crosshair, and the theme's colours for what is unset. */
export interface SettingsState {
  styles: ChartStyles
  legend: LegendParts
  crosshair: CrosshairParts
  /** The colours the chart draws with now (a setting of null shows these). */
  colors: { up: string; down: string; accent: string; bg: string; grid: string; text: string; axisLine: string; crosshair: string }
}

/** What a control changes: any of the three, each through its own setter. */
export interface SettingsChange {
  styles?: ChartStylesInput
  legend?: Partial<LegendParts>
  crosshair?: Partial<CrosshairParts>
}

export type Words = Readonly<typeof ENGLISH>
export type TabId = 'symbol' | 'status' | 'scales' | 'canvas' | 'events'

export interface Choice { value: string; label: string }

/** A swatch: a colour setting (null: the theme's), and for a line its width and style. */
export interface ColourControl {
  id: string
  label: string
  get(state: SettingsState): string | null
  fallback(state: SettingsState): string
  set(colour: string | null): SettingsChange
  opacity?: boolean
  width?: { get(state: SettingsState): number; set(width: number): SettingsChange }
  dash?: { get(state: SettingsState): LineStyle; set(dash: LineStyle): SettingsChange }
}

export interface ChoiceControl {
  id: string
  label: string
  choices(state: SettingsState): Choice[]
  get(state: SettingsState): string
  set(value: string): SettingsChange
}

/** One switch of a "parts" drop-down ("Value, line"). */
export interface Part { label: string; get(state: SettingsState): boolean; set(on: boolean): SettingsChange }

interface RowBase {
  id: string
  label: string
  /** Shown only while this holds (the watermark's own rows while it's on). */
  when?(state: SettingsState): boolean
  indent?: boolean
}

export type SettingsRow =
  | RowBase & { kind: 'check'; get(state: SettingsState): boolean; set(on: boolean): SettingsChange; colours?: ColourControl[]; choice?: ChoiceControl }
  | RowBase & { kind: 'colours'; colours: ColourControl[] }
  | RowBase & { kind: 'choice'; choice: ChoiceControl; colours?: ColourControl[] }
  | RowBase & { kind: 'parts'; parts: Part[]; colours?: ColourControl[] }
  | RowBase & { kind: 'range'; min: number; max: number; get(state: SettingsState): number; set(percent: number): SettingsChange }
  | RowBase & { kind: 'number'; min: number; max: number; unit: string; get(state: SettingsState): number; set(value: number): SettingsChange }
  | RowBase & { kind: 'text'; placeholder: string; maxLength: number; get(state: SettingsState): string; set(text: string): SettingsChange }

export interface SettingsSection { id: string; title: string; rows: SettingsRow[] }
export interface SettingsTab { id: TabId; label: string; icon: string; sections(state: SettingsState, w: Words): SettingsSection[] }

// ----- small builders ------------------------------------------------------------------------

const bar = (part: ChartStylesInput['candle'] extends infer C ? C extends { bar?: infer B } ? B : never : never): SettingsChange => ({ styles: { candle: { bar: part } } })
const mark = (part: NonNullable<NonNullable<ChartStylesInput['candle']>['priceMark']>): SettingsChange => ({ styles: { candle: { priceMark: part } } })
const water = (part: NonNullable<ChartStylesInput['watermark']>): SettingsChange => ({ styles: { watermark: part } })

/** A "Value, line" summary; "Hidden" with none on. */
export function partsSummary(parts: readonly Part[], state: SettingsState, hidden: string): string {
  const on = parts.filter((part) => part.get(state)).map((part) => part.label.toLowerCase())
  if (on.length === 0) return hidden
  const text = on.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A colour row's swatch for a bar colour. */
function barColour(id: string, label: string, key: 'upColor' | 'downColor' | 'upBorderColor' | 'downBorderColor' | 'upWickColor' | 'downWickColor', up: boolean): ColourControl {
  return {
    id, label,
    get: (s) => s.styles.candle.bar[key],
    // Borders and wicks unset take the body's colour.
    fallback: (s) => (key === 'upColor' || key === 'downColor' ? null : s.styles.candle.bar[up ? 'upColor' : 'downColor']) ?? (up ? s.colors.up : s.colors.down),
    set: (colour) => bar({ [key]: colour }),
  }
}

/** A line's colour, width and style, at a styles path. */
function lineColour(id: string, label: string, get: (s: SettingsState) => { color: string | null; size: number; style: LineStyle }, fallback: (s: SettingsState) => string,
  write: (part: { color?: string | null; size?: number; style?: LineStyle }) => SettingsChange, dash = true): ColourControl {
  return {
    id, label, get: (s) => get(s).color, fallback, set: (color) => write({ color }),
    width: { get: (s) => get(s).size, set: (size) => write({ size }) },
    ...(dash ? { dash: { get: (s: SettingsState) => get(s).style, set: (style: LineStyle) => write({ style }) } } : {}),
  }
}

function checkRow(id: string, label: string, get: (s: SettingsState) => boolean, set: (on: boolean) => SettingsChange, extra: Partial<Extract<SettingsRow, { kind: 'check' }>> = {}): SettingsRow {
  return { kind: 'check', id, label, get, set, ...extra }
}

// ----- the tabs ------------------------------------------------------------------------------

function seriesRows(state: SettingsState, w: Words): SettingsRow[] {
  const type = state.styles.candle.type
  const prevClose = checkRow('prev-close', w.settingsPrevClose, (s) => s.styles.candle.bar.compareRule === 'previous_close', (on) => bar({ compareRule: on ? 'previous_close' : 'current_open' }))
  const pair = (id: string, label: string, show: 'showBody' | 'showBorder' | 'showWick', up: 'upColor' | 'upBorderColor' | 'upWickColor', down: 'downColor' | 'downBorderColor' | 'downWickColor'): SettingsRow =>
    checkRow(id, label, (s) => s.styles.candle.bar[show], (on) => bar({ [show]: on }), {
      colours: [barColour(`${id}-up`, `${label}, ${w.settingsUp}`, up, true), barColour(`${id}-down`, `${label}, ${w.settingsDown}`, down, false)],
    })
  const body = pair('body', w.settingsBody, 'showBody', 'upColor', 'downColor')
  const borders = pair('borders', w.settingsBorders, 'showBorder', 'upBorderColor', 'downBorderColor')
  const wick = pair('wick', w.settingsWick, 'showWick', 'upWickColor', 'downWickColor')
  const up: SettingsRow = { kind: 'colours', id: 'up', label: w.settingsUpColour, colours: [barColour('up', w.settingsUpColour, 'upColor', true)] }
  const down: SettingsRow = { kind: 'colours', id: 'down', label: w.settingsDownColour, colours: [barColour('down', w.settingsDownColour, 'downColor', false)] }
  const line: SettingsRow = {
    kind: 'colours', id: 'line', label: w.settingsLine,
    colours: [lineColour('line', w.settingsLine, (s) => ({ color: s.styles.candle.area.lineColor, size: s.styles.candle.area.lineSize, style: 'solid' }), (s) => s.colors.accent,
      (part) => ({ styles: { candle: { area: { ...(part.color !== undefined ? { lineColor: part.color } : {}), ...(part.size !== undefined ? { lineSize: part.size } : {}) } } } }), false)],
  }
  const stop = (s: SettingsState, offset: number): string | null => s.styles.candle.area.backgroundColor.find((entry) => entry.offset === offset)?.color ?? null
  // The fill's two stops are written together, from the state the dialog drew this row in.
  const area = (top: string | null, bottom: string | null): SettingsChange => ({ styles: { candle: { area: { backgroundColor: [{ offset: 0, color: bottom }, { offset: 1, color: top }] } } } })
  const fillRow: SettingsRow = {
    kind: 'colours', id: 'fill', label: w.settingsFill,
    colours: [
      { id: 'fill-top', label: w.settingsFillTop, opacity: true, get: (s) => stop(s, 1), fallback: (s) => s.colors.accent, set: (colour) => area(colour, stop(state, 0)) },
      { id: 'fill-bottom', label: w.settingsFillBottom, opacity: true, get: (s) => stop(s, 0), fallback: (s) => s.colors.accent, set: (colour) => area(stop(state, 1), colour) },
    ],
  }
  switch (type) {
    case 'candles': case 'heikin': case 'volcandles': case 'range': return [prevClose, body, borders, wick]
    case 'hollow': return [body, borders, wick]
    case 'bars': case 'hlcbars': case 'highlow': return [prevClose, up, down, checkRow('thin', w.settingsThinBars, (s) => s.styles.candle.bar.thin, (on) => bar({ thin: on }))]
    case 'line': case 'linemarkers': case 'step': return [line]
    case 'area': case 'hlcarea': return [line, fillRow]
    case 'columns': return [prevClose, up, down]
    default: return [up, down]
  }
}

/** "UTC+5:30", "UTC-7", "UTC" for an offset in milliseconds. */
export function offsetText(offsetMs: number): string {
  const minutes = Math.round(offsetMs / 60_000)
  if (minutes === 0) return 'UTC'
  const rest = Math.abs(minutes) % 60
  return `UTC${minutes > 0 ? '+' : '-'}${Math.floor(Math.abs(minutes) / 60)}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`
}

/** The time zone list, candl.live's: UTC and This computer, then the cities by today's offset, "(UTC+5:30) Kolkata". (candl.live's
 *  Exchange follows the market's own zone, which the package doesn't know, so it isn't offered.) */
function zoneChoices(w: Words, now = Date.now()): Choice[] {
  const cities = CITY_ZONES.map(([zone, city], order) => ({ zone, city, order, offset: clockFor(zone).offsetMs(now) }))
    .sort((a, b) => a.offset - b.offset || a.order - b.order)
  return [
    { value: UTC_ZONE, label: 'UTC' },
    { value: LOCAL_ZONE, label: w.settingsZoneLocal },
    ...cities.map(({ zone, city, offset }) => ({ value: zone, label: `(${offsetText(offset)}) ${city}` })),
  ]
}

const SAMPLE_DAY = new Date(Date.UTC(1997, 8, 29))

export const SETTINGS_TABS: readonly SettingsTab[] = [
  {
    id: 'symbol', label: 'settingsTabSymbol',
    icon: '<path d="M8 4v3M8 17v3M16 3v4M16 15v6"/><rect x="5.5" y="7" width="5" height="10" rx="1"/><rect x="13.5" y="7" width="5" height="8" rx="1"/>',
    sections: (state, w) => [
      { id: 'series', title: w.settingsPriceSection, rows: seriesRows(state, w) },
      {
        id: 'data', title: w.settingsDataSection,
        rows: [{
          kind: 'choice', id: 'timezone', label: w.settingsTimezone,
          choice: { id: 'timezone', label: w.settingsTimezone, choices: () => zoneChoices(w), get: (s) => s.styles.timezone, set: (value) => ({ styles: { timezone: value } }) },
        }],
      },
    ],
  },
  {
    id: 'status', label: 'settingsTabStatus',
    icon: '<path d="M4 6h16M4 10h11M4 14h16M4 18h9"/>',
    sections: (_state, w) => [
      {
        id: 'instrument', title: w.settingsInstrument,
        rows: [
          checkRow('legend', w.settingsLegend, (s) => s.legend.show, (show) => ({ legend: { show } })),
          {
            kind: 'parts', id: 'title', label: w.settingsTitleRow,
            parts: (['symbol', 'period', 'exchange'] as const).map((key) => ({
              label: { symbol: w.settingsSymbol, period: w.settingsPeriod, exchange: w.settingsExchange }[key], get: (s: SettingsState) => s.legend[key], set: (on: boolean) => ({ legend: { [key]: on } }),
            })),
          },
          checkRow('chart-values', w.settingsChartValues, (s) => s.legend.open && s.legend.high && s.legend.low && s.legend.close, (on) => ({ legend: { open: on, high: on, low: on, close: on } })),
          checkRow('bar-change', w.settingsBarChange, (s) => s.legend.change, (change) => ({ legend: { change } })),
          checkRow('volume', w.settingsVolume, (s) => s.legend.volume, (volume) => ({ legend: { volume } })),
        ],
      },
      {
        id: 'indicators', title: w.settingsIndicators,
        rows: [
          checkRow('titles', w.settingsTitles, (s) => s.legend.indicators, (indicators) => ({ legend: { indicators } })),
          checkRow('inputs', w.settingsInputs, (s) => s.legend.indicatorInputs, (indicatorInputs) => ({ legend: { indicatorInputs } }), { indent: true }),
          checkRow('values', w.settingsValues, (s) => s.legend.indicatorValues, (indicatorValues) => ({ legend: { indicatorValues } })),
        ],
      },
    ],
  },
  {
    id: 'scales', label: 'settingsTabScales',
    icon: '<path d="M5 3v16h16"/><path d="M5 7h3M5 11h3M5 15h3M9 19v-3M13 19v-3M17 19v-3"/>',
    sections: (_state, w) => [
      {
        id: 'labels', title: w.settingsLabelsSection,
        rows: [
          checkRow('countdown', w.settingsCountdown, (s) => s.styles.candle.priceMark.last.countdown, (countdown) => mark({ last: { countdown } })),
          {
            kind: 'parts', id: 'symbol', label: w.settingsSymbolLabel,
            parts: [
              { label: w.settingsValue, get: (s) => s.styles.candle.priceMark.last.text.show, set: (show) => mark({ last: { text: { show } } }) },
              { label: w.settingsLineName, get: (s) => s.styles.candle.priceMark.last.line.show, set: (show) => mark({ last: { line: { show } } }) },
            ],
            colours: [lineColour('price-line', w.settingsPriceLine, (s) => s.styles.candle.priceMark.last.line, (s) => s.colors.up, (line) => mark({ last: { line } }))],
          },
          {
            kind: 'parts', id: 'indicators', label: w.settingsIndicatorLabels,
            parts: [{ label: w.settingsValue, get: (s) => s.styles.indicator.lastValueMark.show, set: (show) => ({ styles: { indicator: { lastValueMark: { show } } } }) }],
          },
          {
            kind: 'parts', id: 'high-low', label: w.settingsHighLow,
            parts: [
              { label: w.settingsValue, get: (s) => s.styles.candle.priceMark.high.show, set: (show) => mark({ high: { show }, low: { show } }) },
              { label: w.settingsLineName, get: (s) => s.styles.candle.priceMark.highLowLines, set: (highLowLines) => mark({ highLowLines }) },
            ],
          },
        ],
      },
      {
        id: 'time-scale', title: w.settingsTimeScale,
        rows: [
          {
            kind: 'choice', id: 'date-format', label: w.settingsDateFormat,
            choice: {
              id: 'date-format', label: w.settingsDateFormat,
              choices: () => DATE_FORMATS.map((format) => ({ value: format, label: formatDate(SAMPLE_DAY, format) })),
              get: (s) => s.styles.dateFormat,
              set: (dateFormat) => ({ styles: { dateFormat } }),
            },
          },
          {
            kind: 'choice', id: 'hours', label: w.settingsHours,
            choice: {
              id: 'hours', label: w.settingsHours,
              choices: () => [{ value: '24', label: w.settingsHours24 }, { value: '12', label: w.settingsHours12 }],
              get: (s) => (s.styles.hour12 ? '12' : '24'),
              set: (value) => ({ styles: { hour12: value === '12' } }),
            },
          },
        ],
      },
    ],
  },
  {
    id: 'canvas', label: 'settingsTabCanvas',
    icon: '<path d="M4 20l4.2-1 11-11a2.05 2.05 0 0 0-3.2-3.2l-11 11z"/><path d="M13.3 6.7l4 4"/>',
    sections: (state, w) => {
      const gradient = state.styles.background.gradientTo !== null
      const grid = (id: string, label: string, side: 'vertical' | 'horizontal'): SettingsRow => checkRow(id, label, (s) => s.styles.grid[side].show, (show) => ({ styles: { grid: { [side]: { show } } } }), {
        colours: [{
          id, label, opacity: true, get: (s) => s.styles.grid[side].color, fallback: (s) => s.colors.grid, set: (color) => ({ styles: { grid: { [side]: { color } } } }),
          dash: { get: (s) => s.styles.grid[side].style, set: (style) => ({ styles: { grid: { [side]: { style } } } }) },
        }],
      })
      const both = (part: { color?: string | null; size?: number; style?: LineStyle }): SettingsChange => ({ styles: { crosshair: { horizontal: { line: part }, vertical: { line: part } } } })
      return [
        {
          id: 'styles', title: w.settingsBasicStyles,
          rows: [
            {
              kind: 'choice', id: 'background', label: w.settingsBackground,
              choice: {
                id: 'background', label: w.settingsBackground,
                choices: () => [{ value: 'solid', label: w.settingsSolid }, { value: 'gradient', label: w.settingsGradient }],
                get: (s) => (s.styles.background.gradientTo !== null ? 'gradient' : 'solid'),
                set: (value) => ({ styles: { background: { gradientTo: value === 'gradient' ? state.styles.background.color ?? state.colors.bg : null } } }),
              },
              colours: [
                { id: 'background', label: gradient ? w.settingsBackgroundTop : w.settingsBackground, get: (s) => s.styles.background.color, fallback: (s) => s.colors.bg, set: (color) => ({ styles: { background: { color } } }) },
                ...(gradient ? [{
                  id: 'background-bottom', label: w.settingsBackgroundBottom, get: (s: SettingsState) => s.styles.background.gradientTo,
                  fallback: (s: SettingsState) => s.styles.background.color ?? s.colors.bg, set: (gradientTo: string | null) => ({ styles: { background: { gradientTo: gradientTo ?? state.colors.bg } } }),
                }] : []),
              ],
            },
            grid('grid-vertical', w.settingsGridVertical, 'vertical'),
            grid('grid-horizontal', w.settingsGridHorizontal, 'horizontal'),
            { kind: 'colours', id: 'separators', label: w.settingsSeparators, colours: [{ id: 'separators', label: w.settingsSeparators, opacity: true, get: (s) => s.styles.separator.color, fallback: (s) => s.colors.axisLine, set: (color) => ({ styles: { separator: { color } } }) }] },
            checkRow('crosshair', w.settingsCrosshair, (s) => s.crosshair.show, (show) => ({ crosshair: { show } }), {
              colours: [lineColour('crosshair', w.settingsCrosshair, (s) => s.styles.crosshair.vertical.line, (s) => s.colors.crosshair, both)],
            }),
            {
              kind: 'parts', id: 'crosshair-parts', label: w.settingsCrosshairLines, indent: true, when: (s) => s.crosshair.show,
              parts: ([['verticalLine', w.settingsCrosshairVertical], ['horizontalLine', w.settingsCrosshairHorizontal], ['priceLabel', w.settingsCrosshairPrice], ['timeLabel', w.settingsCrosshairTime]] as const).map(([key, label]) => ({
                label, get: (s: SettingsState) => s.crosshair[key], set: (on: boolean) => ({ crosshair: { [key]: on } }),
              })),
            },
          ],
        },
        {
          id: 'watermark', title: w.settingsWatermark,
          rows: [
            checkRow('watermark', w.settingsShowWatermark, (s) => s.styles.watermark.show, (show) => water({ show })),
            checkRow('watermark-symbol', w.settingsWatermarkSymbol, (s) => s.styles.watermark.symbol, (symbol) => water({ symbol }), { indent: true, when: (s) => s.styles.watermark.show }),
            checkRow('watermark-period', w.settingsWatermarkPeriod, (s) => s.styles.watermark.period, (period) => water({ period }), { indent: true, when: (s) => s.styles.watermark.show }),
            {
              kind: 'choice', id: 'watermark-size', label: w.settingsSize, when: (s) => s.styles.watermark.show,
              choice: {
                id: 'watermark-size', label: w.settingsSize, get: (s) => s.styles.watermark.size, set: (size) => water({ size: size as ChartStyles['watermark']['size'] }),
                choices: () => [{ value: 'small', label: w.settingsSmall }, { value: 'medium', label: w.settingsMedium }, { value: 'large', label: w.settingsLarge }],
              },
            },
            {
              kind: 'choice', id: 'watermark-position', label: w.settingsPosition, when: (s) => s.styles.watermark.show,
              choice: {
                id: 'watermark-position', label: w.settingsPosition, get: (s) => s.styles.watermark.position, set: (position) => water({ position: position as ChartStyles['watermark']['position'] }),
                choices: () => [
                  { value: 'center', label: w.settingsCenter }, { value: 'top-left', label: w.settingsTopLeft }, { value: 'top-right', label: w.settingsTopRight },
                  { value: 'bottom-left', label: w.settingsBottomLeft }, { value: 'bottom-right', label: w.settingsBottomRight },
                ],
              },
            },
            {
              kind: 'colours', id: 'watermark-colour', label: w.settingsWatermarkColour, when: (s) => s.styles.watermark.show,
              colours: [{ id: 'watermark-colour', label: w.settingsWatermarkColour, get: (s) => s.styles.watermark.color, fallback: (s) => s.colors.text, set: (color) => water({ color }) }],
            },
            { kind: 'range', id: 'watermark-opacity', label: w.settingsOpacity, min: 2, max: 100, when: (s) => s.styles.watermark.show, get: (s) => Math.round(s.styles.watermark.opacity * 100), set: (percent) => water({ opacity: percent / 100 }) },
            { kind: 'text', id: 'watermark-text', label: w.settingsCustomText, placeholder: w.settingsCustomTextHint, maxLength: 40, when: (s) => s.styles.watermark.show, get: (s) => s.styles.watermark.text, set: (text) => water({ text: text.slice(0, 40) }) },
          ],
        },
        {
          id: 'scales', title: w.settingsScales,
          rows: [
            {
              kind: 'colours', id: 'text', label: w.settingsText,
              colours: [{ id: 'text', label: w.settingsText, get: (s) => s.styles.yAxis.tickText.color, fallback: (s) => s.colors.text, set: (color) => ({ styles: { xAxis: { tickText: { color } }, yAxis: { tickText: { color } } } }) }],
            },
            {
              kind: 'choice', id: 'text-size', label: w.settingsTextSize,
              choice: {
                id: 'text-size', label: w.settingsTextSize, choices: () => SCALE_TEXT_SIZES.map((size) => ({ value: String(size), label: String(size) })),
                get: (s) => String(s.styles.yAxis.tickText.size), set: (value) => ({ styles: { xAxis: { tickText: { size: Number(value) } }, yAxis: { tickText: { size: Number(value) } } } }),
              },
            },
            {
              kind: 'colours', id: 'lines', label: w.settingsLines,
              colours: [{ id: 'lines', label: w.settingsLines, opacity: true, get: (s) => s.styles.yAxis.axisLine.color, fallback: (s) => s.colors.axisLine, set: (color) => ({ styles: { xAxis: { axisLine: { color } }, yAxis: { axisLine: { color } } } }) }],
            },
          ],
        },
        {
          id: 'margins', title: w.settingsMargins,
          rows: [
            { kind: 'number', id: 'margin-top', label: w.settingsTop, min: 0, max: 25, unit: '%', get: (s) => s.styles.margins.top, set: (top) => ({ styles: { margins: { top } } }) },
            { kind: 'number', id: 'margin-bottom', label: w.settingsBottom, min: 0, max: 25, unit: '%', get: (s) => s.styles.margins.bottom, set: (bottom) => ({ styles: { margins: { bottom } } }) },
            { kind: 'number', id: 'margin-right', label: w.settingsRight, min: 0, max: 100, unit: w.settingsBars, get: (s) => s.styles.margins.right, set: (right) => ({ styles: { margins: { right } } }) },
          ],
        },
      ]
    },
  },
  {
    id: 'events', label: 'settingsTabEvents',
    icon: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    sections: (_state, w) => [{
      id: 'events', title: w.settingsEvents,
      rows: [checkRow('session-breaks', w.settingsSessionBreaks, (s) => s.styles.sessionBreaks.show, (show) => ({ styles: { sessionBreaks: { show } } }), {
        colours: [{
          ...lineColour('session-breaks', w.settingsSessionBreaks, (s) => s.styles.sessionBreaks, (s) => s.colors.axisLine, (part) => ({ styles: { sessionBreaks: part } })),
          opacity: true,
        }],
      })],
    }],
  },
]

/** The line styles a line's palette offers. */
export const DASHES = LINE_DASHES as readonly LineStyle[]

/** Every row of every tab, with its tab and section (for search and for finding a control by id). */
export function allRows(state: SettingsState, w: Words): Array<{ tab: SettingsTab; section: SettingsSection; row: SettingsRow }> {
  return SETTINGS_TABS.flatMap((tab) => tab.sections(state, w).flatMap((section) => section.rows.map((row) => ({ tab, section, row }))))
}

/** Search by every word, in British or American spelling. */
const spelling = (text: string): string => text.toLowerCase().replace(/colour/g, 'color').replace(/behaviour/g, 'behavior')

/** The rows a search finds, by tab and section (each word must appear in the row's, its section's or its tab's words). */
export function searchSettings(query: string, state: SettingsState, w: Words): Array<{ tab: SettingsTab; section: SettingsSection; rows: SettingsRow[] }> {
  const words = spelling(query).split(/\s+/).filter(Boolean)
  const found: Array<{ tab: SettingsTab; section: SettingsSection; rows: SettingsRow[] }> = []
  for (const tab of SETTINGS_TABS) {
    for (const section of tab.sections(state, w)) {
      const rows = section.rows.filter((row) => {
        if (row.when && !row.when(state)) return false
        const parts = row.kind === 'parts' ? row.parts.map((part) => part.label).join(' ') : ''
        // A row with swatches is found by "colour" too ("grid colour", "crosshair color").
        const colours = 'colours' in row && row.colours?.length ? `colour ${row.colours.map((control) => control.label).join(' ')}` : ''
        const text = spelling(`${row.label} ${parts} ${colours} ${section.title} ${w[tab.label as keyof Words]}`)
        return words.every((word) => text.includes(word))
      })
      if (rows.length > 0) found.push({ tab, section, rows })
    }
  }
  return found
}

/** A change made from a state: what the chart is given (setStyles, then setLegend and setCrosshair). */
export function applyChange(chart: { setStyles(styles: ChartStylesInput): void; setLegend(legend: Partial<LegendParts>): void; setCrosshair(crosshair: Partial<CrosshairParts>): void }, change: SettingsChange): void {
  if (change.styles) chart.setStyles(change.styles)
  if (change.legend) chart.setLegend(change.legend)
  if (change.crosshair) chart.setCrosshair(change.crosshair)
}
