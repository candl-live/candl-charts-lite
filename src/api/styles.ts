import { DEFAULT_CHART_SETTINGS, sanitizeChartSettings, THEMES, type ChartSettings } from '../chart/themes'

/** How the bars are drawn. */
export type ChartType =
  | 'candles' | 'hollow' | 'volcandles' | 'heikin' | 'bars' | 'hlcbars' | 'highlow'
  | 'line' | 'linemarkers' | 'step' | 'area' | 'hlcarea' | 'baseline' | 'columns'
  | 'renko' | 'kagi' | 'linebreak' | 'pnf' | 'range'

export const CHART_TYPES: readonly ChartType[] = [
  'candles', 'hollow', 'volcandles', 'heikin', 'bars', 'hlcbars', 'highlow',
  'line', 'linemarkers', 'step', 'area', 'hlcarea', 'baseline', 'columns',
  'renko', 'kagi', 'linebreak', 'pnf', 'range',
]

/** Other common names for chart types. */
const TYPE_ALIASES: Readonly<Record<string, ChartType>> = {
  candle_solid: 'candles',
  candle_stroke: 'hollow',
  candle_up_stroke: 'hollow',
  ohlc: 'bars',
}

/** Chart types built from price moves rather than time: indicators are off on them. */
export const REBINNED_TYPES: ReadonlySet<ChartType> = new Set(['renko', 'kagi', 'linebreak', 'pnf', 'range'])

export type LineStyle = 'solid' | 'dashed' | 'dotted'

/**
 * How the chart looks. setStyles takes any part of it; getStyles returns all of it.
 * A colour of null means the theme's own.
 */
export interface ChartStyles {
  grid: {
    show: boolean
    horizontal: { show: boolean; color: string | null; style: LineStyle }
    vertical: { show: boolean; color: string | null; style: LineStyle }
  }
  candle: {
    type: ChartType
    bar: {
      /** What a bar is up or down against: its own open, or the previous close. */
      compareRule: 'current_open' | 'previous_close'
      upColor: string | null
      downColor: string | null
      /** Null: the body's colour. */
      upBorderColor: string | null
      downBorderColor: string | null
      upWickColor: string | null
      downWickColor: string | null
      showBody: boolean
      showBorder: boolean
      showWick: boolean
      /** Bars (OHLC) 1 px wide instead of 2. */
      thin: boolean
    }
    /** Line, Area and Step charts. */
    area: {
      lineSize: number
      lineColor: string | null
      /** The fill, bottom (offset 0) to top (offset 1). */
      backgroundColor: Array<{ offset: number; color: string | null }>
    }
    /** The legend at the price chart's top left: the market's title, then the bar's values. */
    tooltip: {
      /** 'always' (default) or 'none'. */
      showRule: 'always' | 'none'
      title: { show: boolean }
      /** Open, high, low and close. */
      values: { show: boolean }
      /** The bar's change from the one before. */
      change: { show: boolean }
      volume: { show: boolean }
    }
    priceMark: {
      show: boolean
      /** The highest and lowest prices on screen (tags; `line` adds lines across). */
      high: { show: boolean }
      low: { show: boolean }
      highLowLines: boolean
      last: {
        show: boolean
        line: { show: boolean; style: LineStyle; size: number; color: string | null }
        text: { show: boolean }
        /** The time left in the current bar, under the tag. */
        countdown: boolean
      }
    }
  }
  indicator: {
    /** Each indicator's last value as a tag on its axis. */
    lastValueMark: { show: boolean }
  }
  xAxis: {
    tickText: { color: string | null; size: number }
    axisLine: { color: string | null }
  }
  yAxis: {
    tickText: { color: string | null; size: number }
    axisLine: { color: string | null }
  }
  /** The lines between the price chart and indicator panes. */
  separator: { color: string | null }
  crosshair: {
    show: boolean
    horizontal: { line: { style: LineStyle; size: number; color: string | null } }
    vertical: { line: { style: LineStyle; size: number; color: string | null } }
  }
  background: {
    color: string | null
    /** Set for a top-to-bottom gradient ending in this colour. */
    gradientTo: string | null
  }
  watermark: {
    show: boolean
    /** Your own line of text (a name, a handle). */
    text: string
    /** Show the symbol and the period. */
    symbol: boolean
    period: boolean
    color: string | null
    /** 0 to 1. */
    opacity: number
    size: 'small' | 'medium' | 'large'
    position: 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  }
  /** Room above and below the bars (percent of the price chart's height) and right of the last bar (in bars). */
  margins: { top: number; bottom: number; right: number }
  /** A line where each session begins (bars under a day). */
  sessionBreaks: { show: boolean; color: string | null; size: number; style: LineStyle }
  /** 'Etc/UTC' (default), 'local', or an IANA zone such as 'Europe/London'. */
  timezone: string
  dateFormat: string
  hour12: boolean
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends Array<infer U> ? Array<DeepPartial<U>> : T[K] extends object ? DeepPartial<T[K]> : T[K] }
export type ChartStylesInput = DeepPartial<ChartStyles>

/** The chart's settings as the package starts them: no countdown. */
export function initialSettings(): ChartSettings {
  // The chart's own legend draws the bar's values: the drawing layer's copy of them stays off.
  return { ...DEFAULT_CHART_SETTINGS, countdown: false, legendValues: false, legendBarChange: false, legendVolume: false, legendDayChange: false }
}

/** The settings and chart type as ChartStyles. */
export function stylesOf(s: ChartSettings, type: ChartType): ChartStyles {
  const axis = { tickText: { color: s.textColor, size: s.scaleTextSize }, axisLine: { color: s.scaleLineColor } }
  const cross = { style: s.crosshairStyle, size: s.crosshairWidth, color: s.crosshairColor }
  return {
    grid: {
      show: s.gridHorizontal || s.gridVertical,
      horizontal: { show: s.gridHorizontal, color: s.gridHorizontalColor, style: s.gridHorizontalStyle },
      vertical: { show: s.gridVertical, color: s.gridVerticalColor, style: s.gridVerticalStyle },
    },
    candle: {
      type,
      bar: {
        compareRule: s.colorBarsOnPrevClose ? 'previous_close' : 'current_open',
        upColor: s.upColor,
        downColor: s.downColor,
        upBorderColor: s.borderUpColor,
        downBorderColor: s.borderDownColor,
        upWickColor: s.wickUpColor,
        downWickColor: s.wickDownColor,
        showBody: s.candleBody,
        showBorder: s.candleBorders,
        showWick: s.candleWick,
        thin: s.thinBars,
      },
      area: {
        lineSize: s.lineWidth,
        lineColor: s.accent,
        backgroundColor: [{ offset: 0, color: s.areaBottomColor }, { offset: 1, color: s.areaTopColor }],
      },
      tooltip: {
        showRule: s.legendTitle || s.legendValues || s.legendBarChange || s.legendVolume ? 'always' : 'none',
        title: { show: s.legendTitle },
        values: { show: s.legendValues },
        change: { show: s.legendBarChange },
        volume: { show: s.legendVolume },
      },
      priceMark: {
        show: s.highLowLabels || s.lastValueLabel || s.lastPriceLine,
        high: { show: s.highLowLabels },
        low: { show: s.highLowLabels },
        highLowLines: s.highLowLines,
        last: {
          show: s.lastValueLabel || s.lastPriceLine,
          line: { show: s.lastPriceLine, style: s.lastPriceLineStyle, size: s.lastPriceLineWidth, color: s.lastPriceLineColor },
          text: { show: s.lastValueLabel },
          countdown: s.countdown,
        },
      },
    },
    indicator: { lastValueMark: { show: s.indicatorValueLabels } },
    xAxis: axis,
    yAxis: { tickText: { ...axis.tickText }, axisLine: { ...axis.axisLine } },
    separator: { color: s.paneSeparatorColor },
    crosshair: { show: s.showCrosshair, horizontal: { line: { ...cross } }, vertical: { line: { ...cross } } },
    background: { color: s.bgColor, gradientTo: s.bgStyle === 'gradient' ? s.bgColor2 : null },
    watermark: {
      show: s.watermark,
      text: s.watermarkText,
      symbol: s.watermarkSymbol,
      period: s.watermarkInterval,
      color: s.watermarkColor,
      opacity: s.watermarkOpacity,
      size: s.watermarkSize,
      position: s.watermarkPosition,
    },
    margins: { top: s.marginTop, bottom: s.marginBottom, right: s.marginRight },
    sessionBreaks: { show: s.showSessionLines, color: s.sessionLineColor, size: s.sessionLineWidth, style: s.sessionLineStyle },
    timezone: s.timezone,
    dateFormat: s.dateFormat,
    hour12: s.hour12,
  }
}

type Settings = Record<string, unknown>
/** Where a style path goes in the settings: one key, or a function for anything more. */
type Target = keyof ChartSettings | ((value: unknown, next: Settings) => void)

const both = (a: keyof ChartSettings, b: keyof ChartSettings): Target => (value, next) => {
  next[a] = value
  next[b] = value
}

/** Every style the engine can apply, by its path. */
const TARGETS: Readonly<Record<string, Target>> = {
  'grid.show': both('gridHorizontal', 'gridVertical'),
  'grid.horizontal.show': 'gridHorizontal',
  'grid.horizontal.color': 'gridHorizontalColor',
  'grid.horizontal.style': 'gridHorizontalStyle',
  'grid.vertical.show': 'gridVertical',
  'grid.vertical.color': 'gridVerticalColor',
  'grid.vertical.style': 'gridVerticalStyle',
  'candle.bar.compareRule': (value, next) => {
    if (value === 'previous_close' || value === 'current_open') next.colorBarsOnPrevClose = value === 'previous_close'
    else next.colorBarsOnPrevClose = value
  },
  'candle.bar.upColor': 'upColor',
  'candle.bar.downColor': 'downColor',
  'candle.bar.upBorderColor': 'borderUpColor',
  'candle.bar.downBorderColor': 'borderDownColor',
  'candle.bar.upWickColor': 'wickUpColor',
  'candle.bar.downWickColor': 'wickDownColor',
  'candle.bar.showBody': 'candleBody',
  'candle.bar.showBorder': 'candleBorders',
  'candle.bar.showWick': 'candleWick',
  'candle.bar.thin': 'thinBars',
  'candle.area.lineSize': 'lineWidth',
  'candle.area.lineColor': 'accent',
  'candle.area.backgroundColor': (value, next) => {
    if (!Array.isArray(value) || value.length === 0) {
      next.areaTopColor = value
      return
    }
    const stops = [...value].sort((a, b) => Number(a?.offset ?? 0) - Number(b?.offset ?? 0))
    next.areaBottomColor = stops[0]?.color ?? null
    next.areaTopColor = stops[stops.length - 1]?.color ?? null
  },
  // The legend's parts are setLegend's (the chart applies them); here they only count as known.
  'candle.tooltip.showRule': () => undefined,
  'candle.tooltip.title.show': () => undefined,
  'candle.tooltip.values.show': () => undefined,
  'candle.tooltip.change.show': () => undefined,
  'candle.tooltip.volume.show': () => undefined,
  'candle.priceMark.show': (value, next) => {
    if (value === false) {
      next.highLowLabels = false
      next.highLowLines = false
      next.lastValueLabel = false
      next.lastPriceLine = false
    } else if (value !== true) next.highLowLabels = value
  },
  'candle.priceMark.high.show': 'highLowLabels',
  'candle.priceMark.low.show': 'highLowLabels',
  'candle.priceMark.highLowLines': 'highLowLines',
  'candle.priceMark.last.show': both('lastValueLabel', 'lastPriceLine'),
  'candle.priceMark.last.line.show': 'lastPriceLine',
  'candle.priceMark.last.line.style': 'lastPriceLineStyle',
  'candle.priceMark.last.line.size': 'lastPriceLineWidth',
  'candle.priceMark.last.line.color': 'lastPriceLineColor',
  'candle.priceMark.last.text.show': 'lastValueLabel',
  'candle.priceMark.last.countdown': 'countdown',
  'indicator.lastValueMark.show': 'indicatorValueLabels',
  'xAxis.tickText.color': 'textColor',
  'xAxis.tickText.size': 'scaleTextSize',
  'xAxis.axisLine.color': 'scaleLineColor',
  'yAxis.tickText.color': 'textColor',
  'yAxis.tickText.size': 'scaleTextSize',
  'yAxis.axisLine.color': 'scaleLineColor',
  'separator.color': 'paneSeparatorColor',
  'crosshair.show': 'showCrosshair',
  'crosshair.horizontal.line.style': 'crosshairStyle',
  'crosshair.horizontal.line.size': 'crosshairWidth',
  'crosshair.horizontal.line.color': 'crosshairColor',
  'crosshair.vertical.line.style': 'crosshairStyle',
  'crosshair.vertical.line.size': 'crosshairWidth',
  'crosshair.vertical.line.color': 'crosshairColor',
  'background.color': 'bgColor',
  'background.gradientTo': (value, next) => {
    next.bgStyle = value === null ? 'solid' : 'gradient'
    next.bgColor2 = value
  },
  'watermark.show': 'watermark',
  'watermark.text': 'watermarkText',
  'watermark.symbol': 'watermarkSymbol',
  'watermark.period': 'watermarkInterval',
  'watermark.color': 'watermarkColor',
  'watermark.opacity': 'watermarkOpacity',
  'watermark.size': 'watermarkSize',
  'watermark.position': 'watermarkPosition',
  'margins.top': 'marginTop',
  'margins.bottom': 'marginBottom',
  'margins.right': 'marginRight',
  'sessionBreaks.show': 'showSessionLines',
  'sessionBreaks.color': 'sessionLineColor',
  'sessionBreaks.size': 'sessionLineWidth',
  'sessionBreaks.style': 'sessionLineStyle',
  'timezone': 'timezone',
  'dateFormat': 'dateFormat',
  'hour12': 'hour12',
}

/** Paths whose value is handled whole (an array, not walked into). */
const WHOLE = new Set(['candle.area.backgroundColor'])

/** Every leaf of a style object, as [path, value]. */
function leaves(input: unknown, prefix = ''): Array<[string, unknown]> {
  if (typeof input !== 'object' || input === null || Array.isArray(input) || WHOLE.has(prefix)) return prefix ? [[prefix, input]] : []
  return Object.entries(input).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key))
}

export interface AppliedStyles {
  settings: ChartSettings
  type: ChartType
  /** Paths given that the chart has no style for. */
  unsupported: string[]
}

/**
 * The settings with a style object applied, and the chart type. A value of the
 * wrong kind or out of range keeps its current value, with a console warning.
 */
export function applyStyles(current: ChartSettings, currentType: ChartType, input: ChartStylesInput): AppliedStyles {
  const next: Settings = { ...current }
  const unsupported: string[] = []
  let type = currentType
  for (const [path, value] of leaves(input)) {
    if (value === undefined) continue
    if (path === 'candle.type') {
      const wanted = typeof value === 'string' ? (TYPE_ALIASES[value] ?? value) : value
      if (CHART_TYPES.includes(wanted as ChartType)) type = wanted as ChartType
      else console.warn(`[candl-charts] setStyles: no chart type is called "${String(value)}"; they are: ${CHART_TYPES.join(', ')}`)
      continue
    }
    // Only the styles listed: never a member every object has (constructor, toString…).
    const target = Object.hasOwn(TARGETS, path) ? TARGETS[path] : undefined
    if (!target) {
      unsupported.push(path)
      continue
    }
    if (typeof target === 'function') target(value, next)
    else next[target] = value
  }
  // The engine's own check: a value of the wrong kind or out of range comes back as its default…
  const checked = sanitizeChartSettings(next) as unknown as Settings
  // …and here as what it was, so a typo never undoes an earlier setStyles.
  const settings: Settings = { ...checked }
  for (const key of Object.keys(next)) {
    if (JSON.stringify(next[key]) === JSON.stringify(checked[key])) continue
    if (JSON.stringify(next[key]) === JSON.stringify((current as unknown as Settings)[key])) continue
    settings[key] = (current as unknown as Settings)[key]
    console.warn(`[candl-charts] setStyles: ${key} can't be ${JSON.stringify(next[key])}; it stays ${JSON.stringify(settings[key])}`)
  }
  return { settings: settings as unknown as ChartSettings, type, unsupported }
}

/** `#rrggbb` at an opacity, as rgba(). */
function faded(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return color
  return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${alpha})`
}

/**
 * Every style a new chart starts with in a theme, with the theme's colours
 * written out (where setStyles and getStyles use null for "the theme's own").
 * The last price's line stays null: it takes the last bar's colour.
 */
export function defaultStyles(theme: 'light' | 'dark'): ChartStyles {
  const colors = THEMES[theme]
  const styles = stylesOf(initialSettings(), 'candles')
  const bar = styles.candle.bar
  bar.upColor = colors.up
  bar.downColor = colors.down
  bar.upBorderColor = colors.up
  bar.downBorderColor = colors.down
  bar.upWickColor = colors.up
  bar.downWickColor = colors.down
  styles.candle.area.lineColor = colors.accent
  styles.candle.area.backgroundColor = [{ offset: 0, color: faded(colors.accent, 0.02) }, { offset: 1, color: faded(colors.accent, 0.38) }]
  styles.grid.horizontal.color = colors.grid
  styles.grid.vertical.color = colors.gridVertical ?? colors.grid
  for (const axis of [styles.xAxis, styles.yAxis]) {
    axis.tickText.color = colors.mutedText
    axis.axisLine.color = colors.axisLine
  }
  styles.separator.color = colors.separator
  styles.crosshair.horizontal.line.color = colors.crosshair
  styles.crosshair.vertical.line.color = colors.crosshair
  styles.background.color = colors.bg
  styles.watermark.color = colors.text
  styles.sessionBreaks.color = colors.axisLine
  return styles
}
