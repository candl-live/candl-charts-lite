import type { Theme } from '../core/types'
import { DEFAULT_DATE_FORMAT, isDateFormat, type DateFormat } from './scales'
import { DEFAULT_TIME_ZONE, isTimeZoneSetting } from './timezones'

/** Resolved color palette used by the renderers. */
export interface ChartColors {
  bg: string
  text: string
  mutedText: string
  /** The horizontal grid; `gridVertical` the vertical one (the same unless set apart). */
  grid: string
  gridVertical?: string
  separator: string
  axisLine: string
  up: string
  down: string
  /** Default series/accent color (line + area chart). */
  accent: string
  /** Text/glyph on an accent-filled tag (the last-price tag). */
  accentText: string
  crosshair: string
  crosshairTagBg: string
  crosshairTagText: string
  /** Dashed guide lines (e.g. RSI 30/70). */
  guide: string
  /** Trading-overlay tag/pill background (order tags, axis pills, tooltips). */
  overlayTag: string
  /** Primary text on an overlayTag background. */
  overlayText: string
  /** Muted text on an overlayTag background (state text, tooltip meta). */
  overlayMuted: string
}

export const THEMES: Record<Theme, ChartColors> = {
  dark: {
    bg: '#0F0F0F',
    text: '#FAFBFF',
    mutedText: '#D2D5E0',
    grid: 'rgba(255, 255, 255, 0.14)',
    separator: 'rgba(255, 255, 255, 0.16)',
    axisLine: 'rgba(255, 255, 255, 0.16)',
    up: '#089981',
    down: '#F23645',
    accent: '#7C3AED',
    accentText: '#ffffff',
    crosshair: 'rgba(149, 152, 161, 0.9)',
    crosshairTagBg: '#333333',
    crosshairTagText: '#ffffff',
    guide: 'rgba(120, 123, 134, 0.5)',
    overlayTag: '#333333',
    overlayText: '#FAFBFF',
    overlayMuted: '#D2D5E0',
  },
  // The midnight theme: deep purple around a near-black chart (its
  // grid in dots at the dark theme's strength).
  midnight: {
    bg: '#111111',
    text: '#FAFBFF',
    mutedText: '#D2D5E0',
    grid: 'rgba(255, 255, 255, 0.14)',
    separator: 'rgba(255, 255, 255, 0.16)',
    axisLine: 'rgba(255, 255, 255, 0.16)',
    up: '#089981',
    down: '#F23645',
    accent: '#7C3AED',
    accentText: '#ffffff',
    crosshair: 'rgba(149, 152, 161, 0.9)',
    crosshairTagBg: '#16192C',
    crosshairTagText: '#ffffff',
    guide: 'rgba(120, 123, 134, 0.5)',
    overlayTag: '#16192C',
    overlayText: '#FAFBFF',
    overlayMuted: '#D2D5E0',
  },
  light: {
    bg: '#FFFFFF',
    text: '#0F0F0F',
    mutedText: '#0F0F0F',
    grid: 'rgba(90, 100, 160, 0.08)',
    separator: 'rgba(74, 84, 140, 0.3)',
    axisLine: 'rgba(74, 84, 140, 0.3)',
    up: '#089981',
    down: '#F23645',
    accent: '#7C3AED',
    accentText: '#ffffff',
    crosshair: 'rgba(105, 109, 120, 0.9)',
    crosshairTagBg: '#5d606b',
    crosshairTagText: '#ffffff',
    guide: 'rgba(120, 123, 134, 0.5)',
    overlayTag: '#F4F5FB',
    overlayText: '#0F0F0F',
    overlayMuted: '#0F0F0F',
  },
}

/** A line's dash, as the settings' line styles name it. */
export type LineDash = 'solid' | 'dashed' | 'dotted'
export const LINE_DASHES: readonly LineDash[] = ['solid', 'dashed', 'dotted']

/** The canvas dash pattern for a line of `width` px drawn in `dash`. */
export function dashPattern(dash: LineDash, width = 1): number[] {
  if (dash === 'dashed') return [4 * width, 4 * width]
  if (dash === 'dotted') return [width + 1, width + 2]
  return []
}
/** When a set of buttons on the chart shows. */
export type ButtonsShown = 'hover' | 'always' | 'never'
export const BUTTONS_SHOWN: readonly ButtonsShown[] = ['hover', 'always', 'never']
/** What the status line's title reads: the market's name, its symbol, or both. */
export type LegendTitle = 'name' | 'symbol' | 'both'
export const LEGEND_TITLES: readonly LegendTitle[] = ['name', 'symbol', 'both']
export type BackgroundStyle = 'solid' | 'gradient'
/** The scales' text sizes. */
export const SCALE_TEXT_SIZES: readonly number[] = [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40]
/** Fixed decimals a chart's prices can be written with (null: the market's own). */
export const PRICE_PRECISION_MAX = 15

/** User-adjustable chart settings (persisted; null = keep theme default).
 *  Grouped as Chart settings' tabs show them. */
export interface ChartSettings {
  // ----- Symbol: how the series is drawn
  /** Up and down: the candles' bodies, and every other chart type's up and down. */
  upColor: string | null
  downColor: string | null
  candleBody: boolean
  candleBorders: boolean
  /** Null: the body's colour. */
  borderUpColor: string | null
  borderDownColor: string | null
  candleWick: boolean
  wickUpColor: string | null
  wickDownColor: string | null
  /** Bars, candles and columns coloured by the close against the previous one, not the open. */
  colorBarsOnPrevClose: boolean
  /** Bars drawn 1 px wide (else 2). */
  thinBars: boolean
  /** The Line and Area charts' line; null: the theme's accent. */
  accent: string | null
  lineWidth: number
  /** The Area chart's fill, top to bottom; null: the line's colour, faded. */
  areaTopColor: string | null
  areaBottomColor: string | null
  /** The Baseline chart's lines and fills above and below its base; null: up and down, faded. */
  baselineTopLine: string | null
  baselineTopFill1: string | null
  baselineTopFill2: string | null
  baselineBottomLine: string | null
  baselineBottomFill1: string | null
  baselineBottomFill2: string | null
  /** The Baseline chart's base level: how far up the price range shown, 0 to 1. */
  baselineLevel: number
  /** Decimals every price on the chart is written with; null: the market's own. */
  pricePrecision: number | null
  /** 'Etc/UTC', 'exchange', 'local' or a city's zone (timezones.ts). */
  timezone: string

  // ----- Status line
  legendLogo: boolean
  legendTitle: boolean
  legendTitleMode: LegendTitle
  /** The bar's open, high, low and close. */
  legendValues: boolean
  /** The bar's change from the one before. */
  legendBarChange: boolean
  legendVolume: boolean
  /** The change since the previous day's close. */
  legendDayChange: boolean
  legendIndicatorTitles: boolean
  legendIndicatorInputs: boolean
  legendIndicatorValues: boolean
  /** A background behind the status line, 0–1 opaque. */
  legendBackground: boolean
  legendBackgroundOpacity: number

  // ----- Scales and lines
  /** The price scale's mode buttons (L). */
  scaleModesButtons: ButtonsShown
  /** Tags on the price scale make way for each other. */
  noOverlappingLabels: boolean
  /** The time left on the current bar, under its price tag. */
  countdown: boolean
  /** The last price's tag on the scale, and its line across the chart. */
  lastValueLabel: boolean
  lastPriceLine: boolean
  /** Null: the bar's own colour. */
  lastPriceLineColor: string | null
  lastPriceLineWidth: number
  lastPriceLineStyle: LineDash
  /** Indicators' last values as tags on the price scale. */
  indicatorValueLabels: boolean
  /** Their names beside those tags. */
  indicatorNameLabels: boolean
  /** The symbol's name beside the last price's tag. */
  symbolNameLabel: boolean
  /** The previous day's close: its tag on the scale, its line across the chart. */
  prevCloseLabel: boolean
  prevCloseLine: boolean
  /** Null: the scale's own grey. */
  prevCloseLineColor: string | null
  /** The highest and lowest prices on screen: their tags, their lines. */
  highLowLabels: boolean
  highLowLines: boolean
  /** The ⊕ beside the crosshair's price tag, which adds an alert there. */
  plusButton: boolean
  /** "Mon" before the crosshair's date. */
  dayOfWeek: boolean
  dateFormat: DateFormat
  hour12: boolean

  // ----- Canvas
  bgStyle: BackgroundStyle
  bgColor: string | null
  /** A gradient background's bottom colour; null: the top's. */
  bgColor2: string | null
  gridVertical: boolean
  gridVerticalColor: string | null
  gridVerticalStyle: LineDash
  gridHorizontal: boolean
  gridHorizontalColor: string | null
  gridHorizontalStyle: LineDash
  /** The lines between the price chart and indicator panes. */
  paneSeparatorColor: string | null
  showCrosshair: boolean
  crosshairColor: string | null
  crosshairWidth: number
  crosshairStyle: LineDash
  /** The symbol watermark: large faint text behind the price chart, as
   *  the default draws it. Each part can be shown or not. */
  watermark: boolean
  watermarkSymbol: boolean
  watermarkInterval: boolean
  /** The market's name, e.g. "Bitcoin". */
  watermarkDescription: boolean
  /** The exchange the chart's data comes from. */
  watermarkExchange: boolean
  /** Extra text of the user's own (a name, a handle), on its own line. */
  watermarkText: string
  watermarkSize: WatermarkSize
  watermarkPosition: WatermarkPosition
  /** Null: the theme's text colour. */
  watermarkColor: string | null
  /** 0–1. */
  watermarkOpacity: number
  /** The scales' text. */
  textColor: string | null
  scaleTextSize: number
  /** The scales' edges. */
  scaleLineColor: string | null
  /** The zoom and scroll buttons at the foot of the chart. */
  navButtons: ButtonsShown
  /** Holding the mouse on a bar (or a volume bar) shows its details in a card. */
  barDetailsOnHold: boolean
  /** Room above and below the bars, in percent of the price chart's height, and right of the last bar, in bars. */
  marginTop: number
  marginBottom: number
  marginRight: number
  /** App chrome accent (violet by default), applied as the --accent CSS variable. */
  uiAccent: string | null

  // ----- Alerts
  alertLines: boolean
  /** Null: the alerts' own colour. */
  alertLineColor: string | null
  /** Only alerts still waiting to fire have a line. */
  alertLinesActiveOnly: boolean
  /** A fired alert's toast goes by itself; off, it stays until closed. */
  hideToasts: boolean
  /** How loud alert sounds are, 0 to 1. */
  alertVolume: number

  // ----- Events
  /** Where each session (day) begins. */
  showSessionLines: boolean
  sessionLineColor: string | null
  sessionLineStyle: LineDash
}

export type WatermarkSize = 'small' | 'medium' | 'large'
export type WatermarkPosition = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export const WATERMARK_SIZES: readonly WatermarkSize[] = ['small', 'medium', 'large']
export const WATERMARK_POSITIONS: readonly WatermarkPosition[] = ['center', 'top-left', 'top-right', 'bottom-left', 'bottom-right']

export const DEFAULT_CHART_SETTINGS: ChartSettings = Object.freeze({
  upColor: null,
  downColor: null,
  candleBody: true,
  candleBorders: true,
  borderUpColor: null,
  borderDownColor: null,
  candleWick: true,
  wickUpColor: null,
  wickDownColor: null,
  colorBarsOnPrevClose: false,
  thinBars: true,
  accent: null,
  lineWidth: 2,
  areaTopColor: null,
  areaBottomColor: null,
  baselineTopLine: null,
  baselineTopFill1: null,
  baselineTopFill2: null,
  baselineBottomLine: null,
  baselineBottomFill1: null,
  baselineBottomFill2: null,
  baselineLevel: 0.5,
  pricePrecision: null,
  timezone: DEFAULT_TIME_ZONE,
  legendLogo: true,
  legendTitle: true,
  legendTitleMode: 'name',
  legendValues: true,
  legendBarChange: true,
  legendVolume: true,
  legendDayChange: false,
  legendIndicatorTitles: true,
  legendIndicatorInputs: true,
  legendIndicatorValues: true,
  legendBackground: false,
  legendBackgroundOpacity: 0.5,
  scaleModesButtons: 'always',
  noOverlappingLabels: true,
  countdown: true,
  lastValueLabel: true,
  lastPriceLine: true,
  lastPriceLineColor: null,
  lastPriceLineWidth: 1,
  lastPriceLineStyle: 'dotted',
  indicatorValueLabels: true,
  indicatorNameLabels: false,
  symbolNameLabel: false,
  prevCloseLabel: false,
  prevCloseLine: false,
  prevCloseLineColor: null,
  highLowLabels: false,
  highLowLines: false,
  plusButton: true,
  dayOfWeek: true,
  dateFormat: DEFAULT_DATE_FORMAT,
  hour12: false,
  bgStyle: 'solid',
  bgColor: null,
  bgColor2: null,
  gridVertical: true,
  gridVerticalColor: null,
  gridVerticalStyle: 'dotted',
  gridHorizontal: true,
  gridHorizontalColor: null,
  gridHorizontalStyle: 'dotted',
  paneSeparatorColor: null,
  showCrosshair: true,
  crosshairColor: null,
  crosshairWidth: 1,
  crosshairStyle: 'dashed',
  watermark: false,
  watermarkSymbol: true,
  watermarkInterval: true,
  watermarkDescription: true,
  watermarkExchange: false,
  watermarkText: '',
  watermarkSize: 'medium',
  watermarkPosition: 'center',
  watermarkColor: null,
  watermarkOpacity: 0.12,
  textColor: null,
  scaleTextSize: 11,
  scaleLineColor: null,
  navButtons: 'hover',
  barDetailsOnHold: true,
  marginTop: 7,
  marginBottom: 7,
  marginRight: 4,
  uiAccent: null,
  alertLines: true,
  alertLineColor: null,
  alertLinesActiveOnly: false,
  hideToasts: true,
  alertVolume: 1,
  showSessionLines: true,
  sessionLineColor: null,
  sessionLineStyle: 'dotted',
})

const HEX = /^#[0-9a-fA-F]{6}$/
const RGBA = /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** The settings in a saved record,
 *  defaults for anything missing or invalid. Older settings with one grid
 *  switch and colour carry over: they become both directions'. */
export function sanitizeChartSettings(raw: unknown): ChartSettings {
  const d = DEFAULT_CHART_SETTINGS
  if (!isRecord(raw)) return { ...d }
  const hex = (value: unknown): string | null => (typeof value === 'string' && HEX.test(value) ? value : null)
  /** Fills can be see-through. */
  const fill = (value: unknown): string | null => (typeof value === 'string' && (HEX.test(value) || RGBA.test(value)) ? value : null)
  const flag = (key: keyof ChartSettings): boolean => (typeof raw[key] === 'boolean' ? raw[key] as boolean : d[key] as boolean)
  const oneOf = <T extends string>(value: unknown, choices: readonly T[], fallback: T): T => (choices.includes(value as T) ? value as T : fallback)
  const whole = (value: unknown, min: number, max: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback
  const share = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback
  // Older settings: one switch and one colour drew both grids.
  const oldGrid = raw.showGrid === false ? false : null
  const oldGridColour = hex(raw.gridColor)
  return {
    upColor: hex(raw.upColor),
    downColor: hex(raw.downColor),
    candleBody: flag('candleBody'),
    candleBorders: flag('candleBorders'),
    borderUpColor: hex(raw.borderUpColor),
    borderDownColor: hex(raw.borderDownColor),
    candleWick: flag('candleWick'),
    wickUpColor: hex(raw.wickUpColor),
    wickDownColor: hex(raw.wickDownColor),
    colorBarsOnPrevClose: flag('colorBarsOnPrevClose'),
    thinBars: flag('thinBars'),
    accent: hex(raw.accent),
    lineWidth: whole(raw.lineWidth, 1, 4, d.lineWidth),
    areaTopColor: fill(raw.areaTopColor),
    areaBottomColor: fill(raw.areaBottomColor),
    baselineTopLine: hex(raw.baselineTopLine),
    baselineTopFill1: fill(raw.baselineTopFill1),
    baselineTopFill2: fill(raw.baselineTopFill2),
    baselineBottomLine: hex(raw.baselineBottomLine),
    baselineBottomFill1: fill(raw.baselineBottomFill1),
    baselineBottomFill2: fill(raw.baselineBottomFill2),
    baselineLevel: share(raw.baselineLevel, d.baselineLevel),
    pricePrecision: raw.pricePrecision === null || raw.pricePrecision === undefined ? null : whole(raw.pricePrecision, 0, PRICE_PRECISION_MAX, 0),
    timezone: isTimeZoneSetting(raw.timezone) ? raw.timezone : d.timezone,
    legendLogo: flag('legendLogo'),
    legendTitle: flag('legendTitle'),
    legendTitleMode: oneOf(raw.legendTitleMode, LEGEND_TITLES, d.legendTitleMode),
    legendValues: flag('legendValues'),
    legendBarChange: flag('legendBarChange'),
    legendVolume: flag('legendVolume'),
    legendDayChange: flag('legendDayChange'),
    legendIndicatorTitles: flag('legendIndicatorTitles'),
    legendIndicatorInputs: flag('legendIndicatorInputs'),
    legendIndicatorValues: flag('legendIndicatorValues'),
    legendBackground: flag('legendBackground'),
    legendBackgroundOpacity: share(raw.legendBackgroundOpacity, d.legendBackgroundOpacity),
    scaleModesButtons: oneOf(raw.scaleModesButtons, BUTTONS_SHOWN, d.scaleModesButtons),
    noOverlappingLabels: flag('noOverlappingLabels'),
    countdown: flag('countdown'),
    lastValueLabel: flag('lastValueLabel'),
    lastPriceLine: flag('lastPriceLine'),
    lastPriceLineColor: hex(raw.lastPriceLineColor),
    lastPriceLineWidth: whole(raw.lastPriceLineWidth, 1, 4, d.lastPriceLineWidth),
    lastPriceLineStyle: oneOf(raw.lastPriceLineStyle, LINE_DASHES, d.lastPriceLineStyle),
    indicatorValueLabels: flag('indicatorValueLabels'),
    indicatorNameLabels: flag('indicatorNameLabels'),
    symbolNameLabel: flag('symbolNameLabel'),
    prevCloseLabel: flag('prevCloseLabel'),
    prevCloseLine: flag('prevCloseLine'),
    prevCloseLineColor: hex(raw.prevCloseLineColor),
    highLowLabels: flag('highLowLabels'),
    highLowLines: flag('highLowLines'),
    plusButton: flag('plusButton'),
    dayOfWeek: flag('dayOfWeek'),
    dateFormat: isDateFormat(raw.dateFormat) ? raw.dateFormat : d.dateFormat,
    hour12: flag('hour12'),
    bgStyle: oneOf(raw.bgStyle, ['solid', 'gradient'] as const, d.bgStyle),
    bgColor: hex(raw.bgColor),
    bgColor2: hex(raw.bgColor2),
    gridVertical: typeof raw.gridVertical === 'boolean' ? raw.gridVertical : oldGrid ?? d.gridVertical,
    gridVerticalColor: fill(raw.gridVerticalColor) ?? oldGridColour,
    gridVerticalStyle: oneOf(raw.gridVerticalStyle, LINE_DASHES, d.gridVerticalStyle),
    gridHorizontal: typeof raw.gridHorizontal === 'boolean' ? raw.gridHorizontal : oldGrid ?? d.gridHorizontal,
    gridHorizontalColor: fill(raw.gridHorizontalColor) ?? oldGridColour,
    gridHorizontalStyle: oneOf(raw.gridHorizontalStyle, LINE_DASHES, d.gridHorizontalStyle),
    paneSeparatorColor: fill(raw.paneSeparatorColor),
    showCrosshair: flag('showCrosshair'),
    crosshairColor: hex(raw.crosshairColor),
    crosshairWidth: whole(raw.crosshairWidth, 1, 4, d.crosshairWidth),
    crosshairStyle: oneOf(raw.crosshairStyle, LINE_DASHES, d.crosshairStyle),
    ...sanitizeWatermark(raw),
    textColor: hex(raw.textColor),
    scaleTextSize: SCALE_TEXT_SIZES.includes(raw.scaleTextSize as number) ? raw.scaleTextSize as number : d.scaleTextSize,
    scaleLineColor: fill(raw.scaleLineColor),
    navButtons: oneOf(raw.navButtons, BUTTONS_SHOWN, d.navButtons),
    barDetailsOnHold: flag('barDetailsOnHold'),
    marginTop: whole(raw.marginTop, 0, 25, d.marginTop),
    marginBottom: whole(raw.marginBottom, 0, 25, d.marginBottom),
    marginRight: whole(raw.marginRight, 0, 100, d.marginRight),
    uiAccent: hex(raw.uiAccent),
    alertLines: flag('alertLines'),
    alertLineColor: hex(raw.alertLineColor),
    alertLinesActiveOnly: flag('alertLinesActiveOnly'),
    hideToasts: flag('hideToasts'),
    alertVolume: share(raw.alertVolume, d.alertVolume),
    showSessionLines: flag('showSessionLines'),
    sessionLineColor: fill(raw.sessionLineColor),
    sessionLineStyle: oneOf(raw.sessionLineStyle, LINE_DASHES, d.sessionLineStyle),
  }
}

type WatermarkSettings = Pick<ChartSettings, 'watermark' | 'watermarkSymbol' | 'watermarkInterval' | 'watermarkDescription' | 'watermarkExchange' | 'watermarkText' | 'watermarkSize' | 'watermarkPosition' | 'watermarkColor' | 'watermarkOpacity'>

/** The watermark settings in a saved record, defaults for anything missing or invalid. */
export function sanitizeWatermark(raw: Record<string, unknown>): WatermarkSettings {
  const d = DEFAULT_CHART_SETTINGS
  return {
    watermark: raw.watermark === true,
    watermarkSymbol: raw.watermarkSymbol !== false,
    watermarkInterval: raw.watermarkInterval !== false,
    watermarkDescription: raw.watermarkDescription !== false,
    watermarkExchange: raw.watermarkExchange === true,
    watermarkText: typeof raw.watermarkText === 'string' ? raw.watermarkText.slice(0, 40) : '',
    watermarkSize: WATERMARK_SIZES.includes(raw.watermarkSize as WatermarkSize) ? raw.watermarkSize as WatermarkSize : d.watermarkSize,
    watermarkPosition: WATERMARK_POSITIONS.includes(raw.watermarkPosition as WatermarkPosition) ? raw.watermarkPosition as WatermarkPosition : d.watermarkPosition,
    watermarkColor: typeof raw.watermarkColor === 'string' && HEX.test(raw.watermarkColor) ? raw.watermarkColor : null,
    watermarkOpacity: typeof raw.watermarkOpacity === 'number' && Number.isFinite(raw.watermarkOpacity) ? Math.max(0.02, Math.min(1, raw.watermarkOpacity)) : d.watermarkOpacity,
  }
}

export function sanitizeBaselineLevel(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : DEFAULT_CHART_SETTINGS.baselineLevel
}

/** The chart's colours: the theme's, with the user's settings over them. */
export function resolvedColors(theme: Theme, s: ChartSettings): ChartColors {
  const base = THEMES[theme]
  if (!s.upColor && !s.downColor && !s.accent && !s.bgColor && !s.gridHorizontalColor && !s.gridVerticalColor
    && !s.crosshairColor && !s.textColor && !s.paneSeparatorColor && !s.scaleLineColor) return base
  return {
    ...base,
    up: s.upColor ?? base.up,
    down: s.downColor ?? base.down,
    accent: s.accent ?? base.accent,
    bg: s.bgColor ?? base.bg,
    grid: s.gridHorizontalColor ?? base.grid,
    gridVertical: s.gridVerticalColor ?? base.grid,
    separator: s.paneSeparatorColor ?? base.separator,
    axisLine: s.scaleLineColor ?? base.axisLine,
    crosshair: s.crosshairColor ?? base.crosshair,
    text: s.textColor ?? base.text,
    // "Axis text": the axes' labels are drawn in mutedText, so it sets that too.
    mutedText: s.textColor ?? base.mutedText,
  }
}

/** The page's font stack (style.css body): the canvas draws in the same family. */
export const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

/** Single font used everywhere on the canvas. */
export const FONT = `11px ${FONT_FAMILY}`

export const SMALL_FONT = `10px ${FONT_FAMILY}`

/** The scales' text at a size (Chart settings > Canvas > Scales > Text). */
export function scaleFont(size: number): string {
  return `${size}px ${FONT_FAMILY}`
}

/** The time scale's height for the scales' text size: 22 px at the default 11. */
export function timeAxisHeight(size: number): number {
  return Math.max(22, size + 11)
}

/** A price tag's height on the scale for the scales' text size: 18 px at 11. */
export function tagHeight(size: number): number {
  return Math.max(18, size + 7)
}

/** The OHLCV legend's font: the size and family of the indicator legend rows
 *  under it (.indicator-legend-row, 12px), a touch heavier to lead them. */
export const LEGEND_FONT = `500 12px ${FONT_FAMILY}`
