import type { IntervalVisibility } from '../../chart/interval-visibility'
import type { ResolutionVisibility } from '../../chart/resolution-visibility'
import type { AnnotationDrawing } from './annotations'
import type { DrawingKind, DrawingLineStyle, DrawingTool } from './common'
import type { ElliottCorrectiveDrawing, ElliottDoubleComboDrawing, ElliottImpulseDrawing, ElliottTriangleDrawing, ElliottTripleComboDrawing, ElliottWaveDrawing, WaveDegree } from './elliott'
import type { FibonacciChannelDrawing, FibonacciCircleDrawing, FibonacciDrawing, FibonacciExtensionDrawing, FibonacciRetracementDrawing, FibonacciSpeedFanDrawing, FibonacciTimeExtensionDrawing, FibonacciTimeZonesDrawing, FibonacciWedgeDrawing } from './fibonacci'
import type { CrossLineDrawing, DisjointChannelDrawing, ExtendedLineDrawing, FlatChannelDrawing, GannBoxDrawing, GannFanDrawing, HorizontalLineDrawing, HorizontalRayDrawing, InfoLineDrawing, ParallelChannelDrawing, PitchforkDrawing, RayDrawing, RegressionChannelDrawing, TrendAngleDrawing, TrendLineDrawing, VerticalLineDrawing } from './lines'
import type { BarsPatternDrawing, ChartPatternDrawing, ForecastDrawing, GhostFeedDrawing } from './patterns'
import type { MeasureRangeDrawing, PositionDrawing } from './position-measure'
import type { FilledShapeDrawing, ShapeDrawing } from './shapes'
import { isFilledShapeDrawing } from './shapes'
import type { AnchoredVwapDrawing, SmartLevelDrawing, VolumeXRayDrawing } from './volume'

export type Drawing =
  | TrendLineDrawing
  | ParallelChannelDrawing
  | FibonacciRetracementDrawing
  | FibonacciExtensionDrawing
  | FibonacciTimeZonesDrawing
  | ElliottImpulseDrawing
  | ElliottCorrectiveDrawing
  | ElliottTriangleDrawing
  | ElliottDoubleComboDrawing
  | ElliottTripleComboDrawing
  | PositionDrawing
  | VerticalLineDrawing
  | HorizontalLineDrawing
  | MeasureRangeDrawing
  | AnchoredVwapDrawing
  | SmartLevelDrawing
  | VolumeXRayDrawing
  | RayDrawing
  | ExtendedLineDrawing
  | HorizontalRayDrawing
  | InfoLineDrawing
  | CrossLineDrawing
  | TrendAngleDrawing
  | DisjointChannelDrawing
  | FlatChannelDrawing
  | RegressionChannelDrawing
  | PitchforkDrawing
  | GannFanDrawing
  | GannBoxDrawing
  | ShapeDrawing
  | FibonacciSpeedFanDrawing
  | FibonacciChannelDrawing
  | FibonacciCircleDrawing
  | FibonacciTimeExtensionDrawing
  | FibonacciWedgeDrawing
  | ChartPatternDrawing
  | ForecastDrawing
  | BarsPatternDrawing
  | GhostFeedDrawing
  | AnnotationDrawing

export interface DrawingStylePatch {
  name?: string
  lineColor?: string
  lineOpacity?: number
  lineWidth?: number
  lineStyle?: DrawingLineStyle
  locked?: boolean
  fillColor?: string
  fillOpacity?: number
  midline?: boolean
  /** Fibonacci fill bands off — per-level opacities are preserved either way. */
  fillsHidden?: boolean
  /** Fibonacci level lines off. */
  linesHidden?: boolean
  extendLeft?: boolean
  extendRight?: boolean
  degree?: WaveDegree
  intervalVisibility?: IntervalVisibility
  resolutionVisibility?: ResolutionVisibility
  /** earlier port: shapes — a shape's fill on or off (ShapeFill.background). */
  background?: boolean
  textColor?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** Text tool: its box's background and border on or off. */
  boxed?: boolean
}

export function isDrawingKind(tool: DrawingTool): tool is DrawingKind {
  return tool !== 'crosshair' && tool !== 'arrow' && tool !== 'measure'
}

export function isFilledDrawing(
  drawing: Drawing,
): drawing is ParallelChannelDrawing | FibonacciDrawing | FilledShapeDrawing {
  return drawing.kind === 'parallel-channel'
    || drawing.kind === 'fibonacci-retracement'
    || drawing.kind === 'fibonacci-extension'
    || isFilledShapeDrawing(drawing)
}

export function isFibonacciDrawing(drawing: Drawing): drawing is FibonacciDrawing {
  return drawing.kind === 'fibonacci-retracement' || drawing.kind === 'fibonacci-extension'
}

export function isPositionDrawing(drawing: Drawing): drawing is PositionDrawing {
  return drawing.kind === 'long-position' || drawing.kind === 'short-position'
}

export function isElliottWaveDrawing(drawing: Drawing): drawing is ElliottWaveDrawing {
  return drawing.kind === 'elliott-impulse'
    || drawing.kind === 'elliott-corrective'
    || drawing.kind === 'elliott-triangle'
    || drawing.kind === 'elliott-double-combo'
    || drawing.kind === 'elliott-triple-combo'
}
