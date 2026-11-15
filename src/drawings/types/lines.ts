import type { DrawingLineStyle, DrawingPoint, DrawingTextFields, LineEnd, LineStat, TextHAlign } from './common'
import type { DrawingBase } from './drawing-base'

export interface TrendLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'trend-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
  /** A dot at the line's middle. */
  middlePoint?: boolean
  /** Each end's price in a tag beside it. */
  priceLabels?: boolean
  /** How each end is drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** What the stats box beside the line reads (absent or empty: no box). */
  stats?: LineStat[]
  /** Where along the line the stats box sits (absent: right). */
  statsPosition?: TextHAlign
  /** Stats show without hovering or selecting the line. */
  alwaysShowStats?: boolean
}

export interface ParallelChannelDrawing extends DrawingBase, DrawingTextFields {
  kind: 'parallel-channel'
  a: DrawingPoint
  b: DrawingPoint
  offsetPrice: number
  fillColor: string
  fillOpacity: number
  midline: boolean
  // Settings extras, absent on a new channel.
  /** The middle line's own style (absent: the line's colour and width, dashed). */
  midColor?: string
  midWidth?: number
  midStyle?: DrawingLineStyle
  extendLeft?: boolean
  extendRight?: boolean
  /** Each edge's end prices in tags. */
  priceLabels?: boolean
}

export interface VerticalLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'vertical-line'
  time: number
  /** Its time in a tag at the plot's bottom edge (settings dialog; absent: off). */
  timeLabel?: boolean
}

export interface HorizontalLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'horizontal-line'
  price: number
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
}

//
// Every field below the points is a setting from the tool's settings dialog
// (the usual, see). They're optional
// and absent on a new drawing, which then renders exactly as before the
// dialogs existed; an absent field reads as the default its tool declares.

/** A line tool's Style-tab extras (the trend line's set). */
export interface LineToolExtras {
  /** A dot at the line's middle. */
  middlePoint?: boolean
  /** Each end's price in a tag beside it. */
  priceLabels?: boolean
  /** How each end is drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** What the stats box beside the line reads. */
  stats?: LineStat[]
  /** Where along the line the stats box sits. */
  statsPosition?: TextHAlign
  /** Stats show without hovering or selecting the line. */
  alwaysShowStats?: boolean
}

/** One row of a pitchfork's or Gann tool's level table (the settings kit's
 *  LevelSetting): on/off, its coefficient, colour, and optionally width,
 *  style and a read-only name. */
export interface DrawingLevel {
  on: boolean
  value: number
  color: string
  width?: number
  style?: DrawingLineStyle
  label?: string
}

/** A fill's own colour and opacity, and whether it's drawn. */
export interface LineToolFill {
  /** Absent: on. */
  background?: boolean
  /** Absent: the line colour. */
  fillColor?: string
  /** Absent: the tool's legacy faint fill. */
  fillOpacity?: number
}

/** A trend line that runs on past b to the plot's edge. */
export interface RayDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'ray'
  a: DrawingPoint
  b: DrawingPoint
  /** Preset at creation (right on); the trend-line extend semantics. */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A trend line that runs on to both edges of the plot. */
export interface ExtendedLineDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'extended-line'
  a: DrawingPoint
  b: DrawingPoint
  /** Preset at creation (both on). */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A horizontal line from `a` to the plot's right edge. */
export interface HorizontalRayDrawing extends DrawingBase, DrawingTextFields {
  kind: 'horizontal-ray'
  a: DrawingPoint
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
}

/** A trend line labelled with its price change, %, bars and angle. Once any
 *  of its stats fields is set, the stats box replaces the legacy chip. */
export interface InfoLineDrawing extends DrawingBase, LineToolExtras, DrawingTextFields {
  kind: 'info-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
}

/** A horizontal and a vertical line through one point. */
export interface CrossLineDrawing extends DrawingBase {
  kind: 'cross-line'
  a: DrawingPoint
  /** Its price in a tag at the plot's right edge. */
  priceLabel?: boolean
  /** Its time in a tag at the plot's bottom edge. */
  timeLabel?: boolean
}

/** A trend line labelled with its angle from the horizontal. */
export interface TrendAngleDrawing extends DrawingBase, LineToolExtras {
  kind: 'trend-angle'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
}

/** A channel's extras: its edges' ends, extend, price labels, stats and a label. */
export interface ChannelExtras extends LineToolFill, DrawingTextFields {
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  extendLeft?: boolean
  extendRight?: boolean
  /** Each edge's end prices in tags. */
  priceLabels?: boolean
  /** The stats box under the first edge (price range, date range, bars). */
  stats?: LineStat[]
}

/** Two independent edges, a→b and c→d, filled between. */
export interface DisjointChannelDrawing extends DrawingBase, ChannelExtras {
  kind: 'disjoint-channel'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  d: DrawingPoint
}

/** A sloped baseline a→b and a flat edge at `flatPrice`, filled between. */
export interface FlatChannelDrawing extends DrawingBase, ChannelExtras {
  kind: 'flat-channel'
  a: DrawingPoint
  b: DrawingPoint
  flatPrice: number
}

/** The price a regression fits (the usual Source input). */
export type RegressionSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4'

/** A least-squares fit of the closes between a's and b's times, with ±2σ bands. */
export interface RegressionChannelDrawing extends DrawingBase, LineToolFill {
  kind: 'regression-channel'
  /** Only their times count: they bound the bars fitted. */
  a: DrawingPoint
  b: DrawingPoint
  /** Inputs: the bands' distance in standard deviations (absent: 2 each). */
  upperDeviation?: number
  lowerDeviation?: number
  /** Inputs: each band on (absent: on). */
  useUpperDeviation?: boolean
  useLowerDeviation?: boolean
  /** Inputs: the price fitted (absent: close). */
  source?: RegressionSource
  /** The band lines' own style (absent: the line colour, 1px solid, 60%). */
  upColor?: string
  upWidth?: number
  upStyle?: DrawingLineStyle
  upOpacity?: number
  downColor?: string
  downWidth?: number
  downStyle?: DrawingLineStyle
  downOpacity?: number
  /** All three lines run on to the plot's right edge. */
  extendLines?: boolean
  /** Pearson's R printed under the channel. */
  pearsonR?: boolean
}

/** Andrews' pitchfork and its variants: a is the handle, b and c the tines'
 *  anchors; each variant moves the median's origin or the tines. */
export interface PitchforkDrawing extends DrawingBase {
  kind: 'pitchfork' | 'schiff-pitchfork' | 'modified-schiff-pitchfork' | 'inside-pitchfork'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** The level table (absent: only the tines, level 1, as always drawn). */
  pitchforkLevels?: DrawingLevel[]
  /** Fill between the levels (absent: on). */
  background?: boolean
  /** The fill's transparency, 0–100 (absent: 94, the legacy faint fill). */
  transparency?: number
  /** The tines and levels also run back past the base, to the plot's edge. */
  extendLines?: boolean
}

/** Gann angles from a, scaled so the 1×1 runs through b. */
export interface GannFanDrawing extends DrawingBase {
  kind: 'gann-fan'
  a: DrawingPoint
  b: DrawingPoint
  /** The nine angles (absent: the seven always drawn, 1×3 and 3×1 off). */
  gannLevels?: DrawingLevel[]
  /** Fill between neighbouring angles (absent: off). */
  background?: boolean
  /** The fill's transparency, 0–100 (absent: 80). */
  transparency?: number
  /** Each angle's name along it (absent: on). */
  labels?: boolean
}

/** The box a–b divided at the Gann ratios, with both diagonals. */
export interface GannBoxDrawing extends DrawingBase {
  kind: 'gann-box'
  a: DrawingPoint
  b: DrawingPoint
  /** Price levels, fractions of the height from a's price (absent: 0, 0.25,
   *  0.382, 0.5, 0.618, 0.75, 1, all on). */
  priceLevels?: DrawingLevel[]
  /** Time levels, fractions of the width from a's time (same default). */
  timeLevels?: DrawingLevel[]
  leftLabels?: boolean
  rightLabels?: boolean
  topLabels?: boolean
  bottomLabels?: boolean
  /** Bands between the price levels (absent: on) and the time levels (absent: off). */
  priceBackground?: boolean
  timeBackground?: boolean
  /** Their transparency, 0–100 (absent: 95). */
  priceTransparency?: number
  timeTransparency?: number
  /** Every level in `oneColorValue` (absent: the line colour). */
  oneColor?: boolean
  oneColorValue?: string
  /** The two diagonals (absent: on). */
  angles?: boolean
  /** Levels counted from b instead of a. */
  reverse?: boolean
}
