import type { Candle } from '../core/types'
import type { ScriptRequest } from './scripting/engine'
import type { NoTradesReason, StrategyConfig, StrategyStats, Trade, TradeFill } from './scripting/strategy'

/** 'overlay' renders on the price pane; 'pane' gets its own sub-pane below. */
export type IndicatorPlacement = 'overlay' | 'pane'

/**
 * - line / stepline: connected (stepline: horizontal then vertical)
 * - area: a line with the space under it shaded down to the pane's bottom
 * - histogram: bars from zero; columns: bars from the pane's bottom
 * - circles / cross: a mark at each value, not connected (Parabolic SAR)
 * - fill: shaded between `values` and `fillTo`
 * - barcolor: no drawing of its own; `colors` recolor the candles
 * - bgcolor: no line either; `colors` tint the background behind each bar (the classic bgcolor)
 */
export type PlotStyle = 'line' | 'stepline' | 'area' | 'histogram' | 'columns' | 'circles' | 'cross' | 'fill' | 'barcolor' | 'bgcolor'

/** An output that is a color for each bar (the candles', the background's), not values to draw or read. */
export const isColorsOnly = (style: PlotStyle | undefined): boolean => style === 'barcolor' || style === 'bgcolor'

/**
 * One value a bar. A plain array marks a bar without a value with null; a Float64Array (what a script's run
 * comes back as) marks it with NaN. Readers take a value only when it is a finite number, which covers both.
 */
export type Series = readonly (number | null)[] | Float64Array

export interface IndicatorOutput {
  name: string // e.g. "basis", "upper", "signal"
  /** Aligned 1:1 with the candles; a positive offset may extend it past the
   *  last candle (Ichimoku's cloud), and the renderer draws into future bars. */
  values: Series
  color: string // CSS color (line stroke / histogram fill) — the default
  style?: PlotStyle // default 'line'
  lineWidth?: number // line plots; defaults to 1.5 when absent
  /** line / stepline dash pattern. */
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  upColor?: string // histogram bars >= 0 (falls back to `color`)
  downColor?: string // histogram bars < 0 (falls back to `color`)
  // Histogram whose values cross zero (MACD hist, AO) — its bars split by sign,
  // so the style UI offers separate up/down colors. Single-signed histograms
  // (e.g. volume magnitude) leave this false and get one color swatch.
  signed?: boolean
  /** Per-bar stroke/fill color (aligned 1:1); null falls back to `color`. Lets a
   *  custom plot recolor by bar (regime shading, gradient lines, etc.). */
  colors?: (string | null)[]
  /** style:'fill' — the opposite edge of the band (filled between `values` and this). */
  fillTo?: Series
  /** style:'fill' — fill opacity 0–1 (default 0.15). */
  fillOpacity?: number
  /** line / stepline / area: join the points either side of a gap (no value)
   *  instead of breaking there. Set by the Style tab's "Line" (vs "Line with breaks"). */
  bridgeGaps?: boolean
  /** stepline: a diamond where the value steps ("Step line with diamonds"). */
  diamonds?: boolean
  /** A line across the chart at the last value ("Price line"). */
  priceLine?: boolean
}

/** A horizontal level line (RSI 70/30, CCI ±100…), declared by a script's hline(). */
export interface IndicatorLevel {
  value: number
  name?: string
  /** Default: the theme's muted text color. */
  color?: string
  dash: 'solid' | 'dashed' | 'dotted'
}

/** A shaded band between two levels (RSI's 70–30 background), from bgfill(). */
export interface IndicatorLevelFill {
  from: number
  to: number
  color: string
  opacity: number
}

/** How big a script's text is drawn: 'normal' is the size shapes always had. */
export type TextSize = 'tiny' | 'small' | 'normal' | 'large' | 'huge'

export type MarkerShape = 'triangleUp' | 'triangleDown' | 'arrowUp' | 'arrowDown' | 'circle' | 'cross' | 'diamond' | 'square' | 'labelUp' | 'labelDown' | 'flag' | 'char'

/** A mark on one bar: above/below the candle, or at a price. */
export interface IndicatorMarker {
  index: number
  position: 'above' | 'below' | 'price'
  price?: number
  shape: MarkerShape
  color: string
  text?: string
  textColor?: string
  /** At a price, an arrow whose tip is on it (an up arrow below, a down arrow above), its text beyond the tail: a fill. */
  tip?: boolean
  /** The 'char' shape's character (plotchar): one or two of them. */
  char?: string
  textSize?: TextSize
}

/** A segment between two (bar, price) points; bar indices may be past the last candle. */
export interface IndicatorLine {
  i1: number
  p1: number
  i2: number
  p2: number
  color: string
  width: number
  dash: 'solid' | 'dashed' | 'dotted'
  extend: 'none' | 'left' | 'right' | 'both'
}

export interface IndicatorLabel {
  index: number
  price: number
  text: string
  color: string
  textColor: string
  /** Where the label sits relative to its point. */
  anchor: 'above' | 'below' | 'center' | 'left' | 'right'
  textSize?: TextSize
}

export interface IndicatorBox {
  i1: number
  p1: number
  i2: number
  p2: number
  border?: string
  fill?: string
  fillOpacity: number
  text?: string
  textColor?: string
  textSize?: TextSize
  /** Where the text sits in the box; unset: top left, as it always did. */
  textAlign?: 'left' | 'center' | 'right'
  textValign?: 'top' | 'middle' | 'bottom'
}

export type TablePosition =
  | 'top_left' | 'top_center' | 'top_right'
  | 'middle_left' | 'middle_center' | 'middle_right'
  | 'bottom_left' | 'bottom_center' | 'bottom_right'

export interface IndicatorTableCell {
  text: string
  textColor?: string
  /** The cell's background; unset: the table's. */
  bg?: string
  /** How many columns the cell takes (a header across the table). */
  span: number
  align: 'left' | 'center' | 'right'
}

/** A table pinned to a place on the pane: it stays there while the chart scrolls and zooms. */
export interface IndicatorTable {
  position: TablePosition
  rows: IndicatorTableCell[][]
  bg?: string
  border?: string
  textColor?: string
  textSize: TextSize
}

/** Drawings an indicator places on the chart (zig zag lines, fractal markers, pivot labels…). */
export interface IndicatorShapes {
  markers: IndicatorMarker[]
  lines: IndicatorLine[]
  labels: IndicatorLabel[]
  boxes: IndicatorBox[]
  /** Tables pinned to the pane (screen space, not price and bars). */
  tables?: IndicatorTable[]
}

/** A condition a script raises with alertcondition(): the bars on which it holds. */
export interface IndicatorAlertCondition {
  title: string
  message: string
  /** One flag for each candle. */
  when: boolean[]
  /** A strategy's order fills (order-fills.ts), not an alertcondition of its script. */
  fills?: true
}

/** The backtest of a script that places orders: what the report shows, and (as shapes) what the chart does. */
export interface IndicatorStrategy {
  /** The settings it ran with: the script's own, or the user's over them. */
  config: StrategyConfig
  stats: StrategyStats
  /** The closed trades, oldest first. */
  trades: Trade[]
  /** The trades still open at the last bar. */
  open: Array<{ id: string; direction: 'long' | 'short'; qty: number; entryBar: number; entryPrice: number }>
  /** The equity after each bar. */
  equity: (number | null)[]
  /** Each order that filled, oldest first: what an alert on the strategy's fills says. */
  fills: TradeFill[]
  /** Why it made no trade at all; absent or null when it made one. */
  noTrades?: NoTradesReason | null
}

/** Everything one run of an indicator produces. */
export interface IndicatorResult {
  outputs: IndicatorOutput[]
  levels: IndicatorLevel[]
  levelFills: IndicatorLevelFill[]
  shapes?: IndicatorShapes
  /** The other markets and time frames the script asked for with request(): a first run names them, a second has them. */
  requests?: ScriptRequest[]
  /** The conditions the script raised (alertcondition, alert). */
  alerts?: IndicatorAlertCondition[]
  /** The backtest, when the script places orders. */
  strategy?: IndicatorStrategy
}

/**
 * A user's visual override for one thing an indicator draws (a plot, a level
 * or a level's fill), stored on an indicator INSTANCE and keyed as
 * indicators/style.ts keys them. Each set field wins over what the script
 * draws, so two RSIs on the same chart can look different.
 */
export interface PlotStyleOverride {
  /** Not drawn, and not in the legend or on the price scale. */
  hidden?: boolean
  /** The colour without its opacity (a palette colour, or the script's). */
  color?: string
  /** 0–1. */
  opacity?: number
  /** 1–4 px. */
  lineWidth?: number
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  /** How a plot is drawn, as the Style tab names it (see style.ts PLOT_TYPES). */
  plotType?: PlotType
  /** A histogram's bars at or above zero, and below it. */
  upColor?: string
  downColor?: string
  /** A line across the chart at the plot's last value. */
  priceLine?: boolean
  /** A level's value. */
  value?: number
}

/** The plot types the Style tab offers, in its order. */
export type PlotType =
  | 'line' | 'line-breaks' | 'stepline' | 'stepline-breaks' | 'stepline-diamonds'
  | 'histogram' | 'cross' | 'area' | 'area-breaks' | 'columns' | 'circles'

export interface IndicatorParam {
  key: string
  label: string
  default: number
  min?: number
  max?: number
  step?: number
  /** Optional enumerated values. Values stay numeric so persisted indicator
   * instances remain backward compatible with the existing runtime contract. */
  options?: readonly { label: string; value: number }[]
  /** A price source (Close, Open, High…): the settings offer it, the legend leaves it out. */
  source?: boolean
  /** False: a setting the legend leaves out (display.none). */
  legend?: boolean
}

export interface IndicatorDef {
  id: string // e.g. "rsi"
  label: string // e.g. "Relative Strength Index"
  shortLabel: string // e.g. "RSI"
  placement: IndicatorPlacement
  params: IndicatorParam[]
  /** Fixed y-range for pane indicators (e.g. [0, 100] for RSI). Omit for auto. */
  range?: [number, number]
  /** Set when the def comes from a script (see scripting/). The layer runs it
   *  in the worker pool; `compute` is the same script run in-process. */
  script?: { source: string; hash: string }
  /** For an indicator made from a function (createCustomIndicator): that function's text, shown by the legend's { }. */
  source?: string
  /** Menu section (from `//@category`). */
  category?: string
  /** Needs real volume (from `//@needs volume`): skipped, with a legend notice, on feeds without it. */
  needsVolume?: boolean
  /** The plotted series only. */
  compute(candles: Candle[], params: Record<string, number>): IndicatorOutput[]
  /** The full result, with level lines and fills. Script defs provide it. */
  run?(candles: Candle[], params: Record<string, number>): IndicatorResult
}
