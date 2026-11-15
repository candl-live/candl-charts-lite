import type { DrawingLineStyle, DrawingPoint, TextHAlign, TextVAlign } from './common'
import type { DrawingBase } from './drawing-base'

export interface FibonacciRetracementDrawing extends DrawingBase {
  kind: 'fibonacci-retracement'
  a: DrawingPoint
  b: DrawingPoint
  /** 0% sits at the second point (b) and the levels are measured back from
   *  it: the usual retracement reading, on every new drawing. Absent on ones
   *  drawn before, which keep 0% at a. */
  zeroAtEnd?: boolean
  /** Per-level styling. Missing on legacy persisted drawings and normalized on use. */
  levels?: FibonacciLevel[]
  /** Legacy single-colour fields retained for persisted drawing compatibility. */
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
}

export interface FibonacciExtensionDrawing extends DrawingBase {
  kind: 'fibonacci-extension'
  /** Start and end of the measured move. */
  a: DrawingPoint
  b: DrawingPoint
  /** End of the retracement and origin of the projected levels. */
  c: DrawingPoint
  levels?: FibonacciLevel[]
  /** Legacy-compatible shared fill fields; per-level colours are stored in levels. */
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
}

export type FibonacciDrawing = FibonacciRetracementDrawing | FibonacciExtensionDrawing

export interface FibonacciLevel {
  id: string
  /** Percentage value, e.g. 23.6 means 23.6%. */
  value: number
  /** Shared by this level line and the fill leading to the next level. */
  color: string
  fillOpacity: number
  visible: boolean
}

export interface FibonacciTimeZonesDrawing extends DrawingBase {
  kind: 'fibonacci-time-zones'
  /** Origin of the sequence and end of the base (1×) interval. */
  a: DrawingPoint
  b: DrawingPoint
  /** Per-zone styling; `value` is the bar multiple, not a percentage. */
  levels?: FibonacciLevel[]
  /** Optional: drawings persisted before zones gained fills have neither. */
  fillColor?: string
  fillOpacity?: number
  multicolor?: boolean
  /** Fill bands off. Absent means on, so persisted drawings keep their fills. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
}

/** The level-table fields every Fibonacci tool past the first three shares. */
interface FibonacciLevelsBase extends DrawingBase {
  /** Per-level styling; `value` is a percentage (time extension: a time ratio). */
  levels?: FibonacciLevel[]
  fillColor: string
  fillOpacity: number
  multicolor?: boolean
  /** Fill bands off. Absent means on. */
  fillsHidden?: boolean
  /** Level lines (and their labels) off; fills keep painting. */
  linesHidden?: boolean
}

/** A Fibonacci tool's trend line through its points (the usual "Trend
 *  line" row). Absent: the faint construction line it always had. */
interface FibonacciTrendLineFields {
  trendLine?: boolean
  trendLineColor?: string
  trendLineWidth?: number
  trendLineStyle?: DrawingLineStyle
}

/** Rays from a through each level's point on the vertical at b. */
export interface FibonacciSpeedFanDrawing extends FibonacciLevelsBase {
  kind: 'fibonacci-speed-fan'
  a: DrawingPoint
  b: DrawingPoint
  /** The usual time levels: rays through points on the horizontal at b. Absent: the usual values, all off. */
  timeLevels?: FibonacciLevel[]
  /** Price-level labels on each side of the box (absent: on b's side only). */
  showLeftLabels?: boolean
  showRightLabels?: boolean
  /** Time-level labels above and below the box (absent: on). */
  showTopLabels?: boolean
  showBottomLabels?: boolean
  /** Grid lines across the a–b box at every level. */
  grid?: boolean
  gridColor?: string
  gridWidth?: number
  gridStyle?: DrawingLineStyle
  /** The fan flipped to fan out from a's time at b's price. */
  reverse?: boolean
}

/** Lines parallel to the a→b baseline, at level fractions of the channel width. */
export interface FibonacciChannelDrawing extends FibonacciLevelsBase {
  kind: 'fibonacci-channel'
  a: DrawingPoint
  b: DrawingPoint
  /** The 100% line's price offset from the baseline. */
  offsetPrice: number
  extendLeft?: boolean
  extendRight?: boolean
  /** Labels: the level's price (absent: on), its coefficient (absent: on), as a percent. */
  showPrices?: boolean
  showCoeffs?: boolean
  coeffsAsPercents?: boolean
  /** Where labels sit on their line (absent: right, top — beyond b, above the line). */
  horzLabelsAlign?: TextHAlign
  vertLabelsAlign?: TextVAlign
  /** Label font size, px (absent: 11). */
  labelFontSize?: number
}

/** Circles round a, the 100% one through b (measured on screen, so it stays round). */
export interface FibonacciCircleDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-circle'
  a: DrawingPoint
  b: DrawingPoint
  /** Ring labels (absent: on), as percents. */
  showCoeffs?: boolean
  coeffsAsPercents?: boolean
}

/** Verticals projected from c at ratios of the a→b time span. */
export interface FibonacciTimeExtensionDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-time-extension'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** Level labels (absent: on), and where they sit (absent: right of the line, at the bottom). */
  showCoeffs?: boolean
  horzLabelsAlign?: TextHAlign
  vertLabelsAlign?: TextVAlign
}

/** Half-circle arcs round a, opening toward b, the 100% one through b. */
export interface FibonacciWedgeDrawing extends FibonacciLevelsBase, FibonacciTrendLineFields {
  kind: 'fibonacci-wedge'
  a: DrawingPoint
  b: DrawingPoint
  /** Arc labels (absent: on). */
  showCoeffs?: boolean
}
