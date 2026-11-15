import type { DrawingLineStyle, DrawingPoint, DrawingTextFields, LineEnd, LineStat, TextHAlign } from './common'
import type { Drawing } from './drawing'
import type { DrawingBase } from './drawing-base'

/**
 * The fill of a shape that encloses an area. The fill colour and opacity are
 * the same fields parallel channels and Fibonacci drawings use (the editor's
 * Fill control); `background` is the shape's own on/off toggle, so turning
 * the fill off keeps the colour for when it comes back on.
 */
export interface ShapeFill {
  fillColor: string
  fillOpacity: number
  background: boolean
}

/** A box between two opposite corners. */
export interface RectangleDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'rectangle'
  a: DrawingPoint
  b: DrawingPoint
  /** A line across the box at its middle price, in its own style. */
  midline?: boolean
  midlineColor?: string
  midlineWidth?: number
  midlineStyle?: DrawingLineStyle
  /** The box runs on to the plot's left / right edge. */
  extendLeft?: boolean
  extendRight?: boolean
}

/** A rectangle at any angle: a→b is one side, c lies on the opposite side
 *  (its distance from a→b, measured on screen, is the width). */
export interface RotatedRectangleDrawing extends DrawingBase, ShapeFill {
  kind: 'rotated-rectangle'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** The ellipse inscribed in the box between two opposite corners. */
export interface EllipseDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'ellipse'
  a: DrawingPoint
  b: DrawingPoint
}

/** A circle about `a` through `b` (round on screen at any zoom). */
export interface CircleDrawing extends DrawingBase, ShapeFill, DrawingTextFields {
  kind: 'circle'
  a: DrawingPoint
  b: DrawingPoint
}

export interface TriangleDrawing extends DrawingBase, ShapeFill {
  kind: 'triangle'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** The circular arc from `a` to `b` through `c`; the fill is the segment
 *  between the arc and its chord. */
export interface ArcDrawing extends DrawingBase, ShapeFill {
  kind: 'arc'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
}

/** A quadratic curve from `a` to `b` whose midpoint is `c` (the control
 *  point is 2c − (a + b)/2, so the handle sits on the curve). */
export interface CurveDrawing extends DrawingBase, ShapeFill {
  kind: 'curve'
  a: DrawingPoint
  b: DrawingPoint
  c: DrawingPoint
  /** The curve runs on past a (left) / b (right) along its tangent there,
   *  to the plot's edge. */
  extendLeft?: boolean
  extendRight?: boolean
  /** How the a (left) and b (right) ends are drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
}

/** Any number of vertices; `closed` joins the last back to the first. */
export interface PolylineDrawing extends DrawingBase, ShapeFill {
  kind: 'polyline'
  points: DrawingPoint[]
  closed: boolean
}

/** A freehand stroke, captured while the pointer was held. */
export interface BrushDrawing extends DrawingBase, ShapeFill {
  kind: 'brush'
  points: DrawingPoint[]
  /** How the first (left) and last (right) ends are drawn (absent: plain). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  /** Smoothing, 0 (absent: the stroke as captured) to BRUSH_MAX_SMOOTH. */
  smooth?: number
}

/** A line from `a` with an arrowhead at `b`: the usual Arrow, a trend
 *  line whose right end is an arrow, so it takes the trend line's settings. */
export interface ArrowLineDrawing extends DrawingBase, DrawingTextFields {
  kind: 'arrow-line'
  a: DrawingPoint
  b: DrawingPoint
  extendLeft?: boolean
  extendRight?: boolean
  middlePoint?: boolean
  priceLabels?: boolean
  /** How each end is drawn (absent: plain at a, an arrow at b). */
  leftEnd?: LineEnd
  rightEnd?: LineEnd
  stats?: LineStat[]
  statsPosition?: TextHAlign
  alwaysShowStats?: boolean
}

export type FilledShapeDrawing =
  | RectangleDrawing
  | RotatedRectangleDrawing
  | EllipseDrawing
  | CircleDrawing
  | TriangleDrawing
  | ArcDrawing
  | CurveDrawing
  | PolylineDrawing
  | BrushDrawing

export type ShapeDrawing = FilledShapeDrawing | ArrowLineDrawing

const FILLED_SHAPE_KINDS: ReadonlySet<string> = new Set<FilledShapeDrawing['kind']>([
  'rectangle', 'rotated-rectangle', 'ellipse', 'circle', 'triangle', 'arc', 'curve', 'polyline', 'brush',
])

/** A shape with a fill and a Background toggle (every shape but the arrow). */
export function isFilledShapeDrawing(drawing: Drawing): drawing is FilledShapeDrawing {
  return FILLED_SHAPE_KINDS.has(drawing.kind)
}
