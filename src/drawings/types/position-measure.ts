import type { DrawingLineStyle, DrawingPoint } from './common'
import type { DrawingBase } from './drawing-base'

export interface PositionDrawing extends DrawingBase {
  kind: 'long-position' | 'short-position'
  /** Ends of the entry line — same price, different times (the box width). */
  a: DrawingPoint
  b: DrawingPoint
  /** Take-profit price (above entry for long, below for short). */
  target: number
  /** Stop-loss price (opposite side of entry). */
  stop: number
  // The settings dialog's (the usual Long/Short Position); each absent
  // until set, reading as the default noted.
  /** Account size, money (10,000). */
  accountSize?: number
  /** Units per lot: the quantity is counted in lots (1). */
  lotSize?: number
  /** Risked per trade, in `riskMode` units (1, i.e. 1%). */
  risk?: number
  /** Whether `risk` is a percentage of the account or money ('percent'). */
  riskMode?: PositionRiskMode
  /** Decimals the quantity prints with (absent: 3 significant, whole from 100). */
  qtyPrecision?: number
  /** Target and stop line / text colours (absent: the theme's up and down). */
  targetColor?: string
  stopColor?: string
  /** Their zones' fills (absent: the line colours) and opacity at rest (0.13). */
  targetFillColor?: string
  targetFillOpacity?: number
  stopFillColor?: string
  stopFillOpacity?: number
  /** Shorter stats chips. */
  compactStats?: boolean
  /** Stats chips shown when not selected too. */
  alwaysShowStats?: boolean
  /** Entry, target and stop prices in tags at the box's left edge. */
  priceLabels?: boolean
}

export type PositionRiskMode = 'percent' | 'money'

/** What a measuring tape's label can read (its Stats checklist). */
export type RangeStat =
  | 'price-range'
  | 'percent-change'
  | 'pips'
  | 'bars'
  | 'date-range'
  | 'volume'
  // Sigma Tape's own.
  | 'sigma'
  | 'atr'
  | 'percentile'

/**
 * The persisted measuring tapes: a box from a to b that reads what's between.
 * The settings dialog's fields (the usual Price / Date / Date and price
 * range) are absent until set; absent, a part takes the tape's colour (by
 * direction for the price tapes, else the line colour) and the look it always had.
 */
export interface MeasureRangeDrawing extends DrawingBase {
  kind: 'price-range' | 'date-range' | 'date-price-range' | 'sigma-tape'
  a: DrawingPoint
  b: DrawingPoint
  /** The Line colour was picked: the tape stops colouring itself by direction. */
  customColor?: boolean
  /** What the label reads (absent: the tool's defaults; empty: no label). */
  stats?: RangeStat[]
  /** Background (absent: on, the tape's colour at 16%). */
  fillBackground?: boolean
  fillColor?: string
  fillOpacity?: number
  /** Border, Date and price range and Sigma Tape (absent: on, dashed, 1px, 72%). */
  drawBorder?: boolean
  borderColor?: string
  borderWidth?: number
  borderStyle?: DrawingLineStyle
  borderOpacity?: number
  /** Price Range: the box runs on to the plot's left / right edge. */
  extendLeft?: boolean
  extendRight?: boolean
  /** Date Range: the box runs on to the plot's top / bottom edge. */
  extendTop?: boolean
  extendBottom?: boolean
  /** The label's text (absent: white, 12px, regular). */
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The label's chip (absent: on, the tape's colour darkened for white text, opaque). */
  fillLabelBackground?: boolean
  labelBackgroundColor?: string
  labelBackgroundOpacity?: number
  /** Custom text, on the label above the stats. */
  text?: string
}
