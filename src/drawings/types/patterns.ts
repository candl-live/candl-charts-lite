import type { DrawingPoint } from './common'
import type { DrawingBase } from './drawing-base'

/** A chart or harmonic pattern: a fixed number of points (PATTERN_POINT_COUNT),
 *  placed one press at a time like the Elliott waves. */
export interface ChartPatternDrawing extends DrawingBase {
  kind: 'abcd-pattern' | 'xabcd-pattern' | 'cypher-pattern' | 'head-and-shoulders' | 'three-drives' | 'triangle-pattern'
  points: DrawingPoint[]
  /** The labels' text (absent: whichever of light/dark reads on the line colour), size and weight. */
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** The shaded areas (absent: on where the pattern has them, off for head and shoulders). */
  fillBackground?: boolean
  fillColor?: string
  fillOpacity?: number
}

/** A label box's colours (Position forecast's source, target and outcome). */
export interface ForecastLabelColors {
  text?: string
  background?: string
  border?: string
}

/** A projected move from a to b with its outcome cone. */
export interface ForecastDrawing extends DrawingBase {
  kind: 'forecast'
  a: DrawingPoint
  b: DrawingPoint
  /** The usual label colours; absent parts follow the line colour. */
  source?: ForecastLabelColors
  target?: ForecastLabelColors
  success?: ForecastLabelColors
  failure?: ForecastLabelColors
}

/** The candles between a and b, copied after the last candle as ghosts. */
export interface BarsPatternDrawing extends DrawingBase {
  kind: 'bars-pattern'
  a: DrawingPoint
  b: DrawingPoint
  /** How the copy draws (absent: candles). */
  mode?: BarsPatternMode
  /** The copy reflected upside down. */
  mirrored?: boolean
  /** The copy reversed in time. */
  flipped?: boolean
}

export type BarsPatternMode = 'candles' | 'hl-bars' | 'oc-bars' | 'line-close' | 'line-open' | 'line-high' | 'line-low' | 'line-hl2'

/** Synthetic ghost candles walking from a to b. */
export interface GhostFeedDrawing extends DrawingBase {
  kind: 'ghost-feed'
  a: DrawingPoint
  b: DrawingPoint
  /** Inputs: each candle's average high–low in minimum ticks, and how much it varies (%). Absent: wicks sized from the move. */
  averageHL?: number
  variance?: number
  /** Candle colours by direction (absent: the line colour). */
  upColor?: string
  downColor?: string
  /** Borders and wicks: on/off (absent: on) and colours by direction (absent: the body's). */
  drawBorder?: boolean
  borderUpColor?: string
  borderDownColor?: string
  drawWick?: boolean
  wickUpColor?: string
  wickDownColor?: string
  /** Transparency, % (absent: 50). */
  transparency?: number
}
