import { readableTextOn } from '../../chart/contrast'
import type { SurfaceFrame } from '../../surface/types'
import type { ChartPatternDrawing, DrawingPoint } from '../types'
import { elliottPointHandleIndex } from './elliott-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, roundedRect } from './shared'
import { dropInvalidFields, inRange, isBoolean, isColorString } from './optional-fields'
import type { DrawingOf, DrawingToolModule, HandleRole, SettingsRow, ToolSettings } from './types'

// The chart and harmonic patterns: polylines of a fixed number of points,
// placed one press at a time like the Elliott waves, with lettered vertices
// and Fibonacci ratios on their legs.

export type ChartPatternKind = ChartPatternDrawing['kind']

/** How many points each pattern takes. */
export const PATTERN_POINT_COUNT: Record<ChartPatternKind, number> = {
  'abcd-pattern': 4,
  'xabcd-pattern': 5,
  'cypher-pattern': 5,
  'head-and-shoulders': 7,
  'three-drives': 7,
  'triangle-pattern': 4,
}

export interface Pt {
  x: number
  y: number
}

/** How far (px) a vertex label sits from its point, away from the pattern. */
const LABEL_OFFSET = 16
const TAG_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const TAG_FONT = `600 11px ${TAG_FAMILY}`
/** Opacity of a pattern's fill, relative to its line. */
export const PATTERN_FILL_ALPHA = 0.15
/** The labels' size, px, and weight, as they always were (the usual layout: 12, regular). */
export const PATTERN_LABEL_SIZE = 11
export const PATTERN_LABEL_BOLD = true

/** Which patterns shade their areas (the usual Background row); absent: no Background row. */
export const PATTERN_BACKGROUND: Partial<Record<ChartPatternKind, boolean>> = {
  'xabcd-pattern': true,
  'cypher-pattern': true,
  'triangle-pattern': true,
  // The usual layout has one; the default's never shaded, so it starts off.
  'head-and-shoulders': false,
}

/** A label pill's look: its fill, and optionally its text colour, font and border. */
export interface TagStyle {
  fill: string
  text?: string
  font?: string
  border?: string
}

/** The label style a pattern's Label row sets: pills in the line colour, text as chosen. */
export function patternLabelStyle(drawing: ChartPatternDrawing): TagStyle {
  const size = drawing.fontSize ?? PATTERN_LABEL_SIZE
  const bold = drawing.bold ?? PATTERN_LABEL_BOLD
  return {
    fill: drawing.lineColor,
    text: drawing.textColor,
    font: `${drawing.italic === true ? 'italic ' : ''}${bold ? '600' : '400'} ${size}px ${TAG_FAMILY}`,
  }
}

/** The pattern's shading, or null when its Background is off (or it has none). */
export function patternFill(drawing: ChartPatternDrawing): { color: string; alpha: number } | null {
  const on = drawing.fillBackground ?? PATTERN_BACKGROUND[drawing.kind] ?? false
  if (!on) return null
  return { color: drawing.fillColor ?? drawing.lineColor, alpha: drawing.lineOpacity * (drawing.fillOpacity ?? PATTERN_FILL_ALPHA) }
}

export function screenPoints(frame: SurfaceFrame, points: readonly DrawingPoint[]): Pt[] {
  return points.map((point) => ({ x: frame.timeToX(point.time), y: frame.priceToY(point.price) }))
}

/** |price move| of the leg from points[from] to points[to]. */
export function legSize(points: readonly DrawingPoint[], from: number, to: number): number {
  return Math.abs(points[to].price - points[from].price)
}

/** One leg's size over another's, or null when either is missing or the second is flat. */
export function legRatio(points: readonly DrawingPoint[], leg: [number, number], of: [number, number]): number | null {
  if (Math.max(...leg, ...of) >= points.length) return null
  const base = legSize(points, of[0], of[1])
  return base > 1e-12 ? legSize(points, leg[0], leg[1]) / base : null
}

export function formatRatio(ratio: number): string {
  return ratio.toFixed(3)
}

/** A small filled pill in `style`'s colour (a colour: that colour), its text
 *  in the style's text colour or whichever of light/dark reads on it. */
export function drawTag(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, style: string | TagStyle): void {
  const tag: TagStyle = typeof style === 'string' ? { fill: style } : style
  const font = tag.font ?? TAG_FONT
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 11)
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = font
  const width = ctx.measureText(text).width + 8
  const height = Math.max(16, Math.round(size + 5))
  roundedRect(ctx, cx - width / 2, cy - height / 2, width, height, 3)
  ctx.fillStyle = tag.fill
  ctx.fill()
  if (tag.border !== undefined) {
    ctx.strokeStyle = tag.border
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.fillStyle = tag.text ?? readableTextOn(tag.fill)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, cy + 0.5)
  ctx.restore()
}

function centroid(pts: readonly Pt[]): Pt {
  const sum = pts.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 })
  return { x: sum.x / pts.length, y: sum.y / pts.length }
}

/** Where a vertex's label goes: pushed outward from the pattern's centre (up when they coincide). */
export function vertexLabelAt(pts: readonly Pt[], index: number): Pt {
  const centre = centroid(pts)
  const point = pts[index]
  let dx = point.x - centre.x
  let dy = point.y - centre.y
  const length = Math.hypot(dx, dy)
  if (length < 1) {
    dx = 0
    dy = -1
  } else {
    dx /= length
    dy /= length
  }
  return { x: point.x + dx * LABEL_OFFSET, y: point.y + dy * LABEL_OFFSET }
}

/** Labels the placed points, `labels[i]` at points[i] (an empty label skips it). */
export function drawVertexLabels(ctx: CanvasRenderingContext2D, pts: readonly Pt[], labels: readonly string[], color: string | TagStyle): void {
  for (let index = 0; index < pts.length; index += 1) {
    const label = labels[index]
    if (!label) continue
    const at = vertexLabelAt(pts, index)
    drawTag(ctx, label, at.x, at.y, color)
  }
}

/** A ratio chip at the middle of the leg pts[from]→pts[to], when the ratio exists. */
export function drawLegRatio(
  ctx: CanvasRenderingContext2D, pts: readonly Pt[], from: number, to: number, ratio: number | null, color: string | TagStyle,
): void {
  if (ratio === null || to >= pts.length) return
  drawTag(ctx, formatRatio(ratio), (pts[from].x + pts[to].x) / 2, (pts[from].y + pts[to].y) / 2, color)
}

/** A translucent triangle in the background colour, once its three points exist (and the Background is on). */
export function fillTriangle(ctx: CanvasRenderingContext2D, pts: readonly Pt[], corners: [number, number, number], drawing: ChartPatternDrawing): void {
  if (Math.max(...corners) >= pts.length) return
  fillPolygon(ctx, corners.map((corner) => pts[corner]), drawing)
}

/** A translucent polygon in the background colour, when the Background is on. */
export function fillPolygon(ctx: CanvasRenderingContext2D, corners: readonly Pt[], drawing: ChartPatternDrawing): void {
  const fill = patternFill(drawing)
  if (!fill || corners.length < 3) return
  ctx.save()
  ctx.globalAlpha = fill.alpha
  ctx.fillStyle = fill.color
  ctx.beginPath()
  ctx.moveTo(corners[0].x, corners[0].y)
  for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

export function strokePolyline(ctx: CanvasRenderingContext2D, pts: readonly Pt[]): void {
  for (let index = 0; index < pts.length - 1; index += 1) {
    drawSegment(ctx, pts[index].x, pts[index].y, pts[index + 1].x, pts[index + 1].y)
  }
}

/** The polyline's legs as segments (the default hit area). */
export function polylineSegments(pts: readonly Pt[]): [Pt, Pt][] {
  return pts.slice(0, -1).map((point, index) => [point, pts[index + 1]])
}

export interface PatternSpec<K extends ChartPatternKind> {
  kind: K
  label: string
  icon: string
  /** Paints the pattern from its (possibly still partial) points. */
  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: ChartPatternDrawing, pts: Pt[]): void
  /** The segments a press can pick it by; default: the polyline's legs. */
  segments?(pts: Pt[], frame: SurfaceFrame): [Pt, Pt][]
}

/**
 * The usual pattern Style tab: Label (text colour, size, bold, italic),
 * Border (colour and width), and, for the patterns that shade, Background.
 * Its toolbar: line colour, background colour (if any), text colour, width.
 */
export function patternSettings(kind: ChartPatternKind): ToolSettings<ChartPatternDrawing> {
  const style: SettingsRow<ChartPatternDrawing>[] = [
    {
      type: 'textStyle',
      id: 'text-style',
      label: 'Label',
      fields: {
        color: { get: (drawing) => drawing.textColor ?? readableTextOn(drawing.lineColor), set: (drawing, value) => { drawing.textColor = value } },
        size: { get: (drawing) => drawing.fontSize ?? PATTERN_LABEL_SIZE, set: (drawing, value) => { drawing.fontSize = value } },
        bold: { get: (drawing) => drawing.bold ?? PATTERN_LABEL_BOLD, set: (drawing, value) => { drawing.bold = value } },
        italic: 'italic',
      },
      toolbar: ['color'],
    },
    { type: 'line', id: 'line', label: 'Border', toolbar: ['color', 'width'] },
  ]
  const background = PATTERN_BACKGROUND[kind]
  if (background !== undefined) {
    style.push({
      type: 'fill',
      id: 'background',
      label: 'Background',
      toggle: { get: (drawing) => drawing.fillBackground ?? background, set: (drawing, on) => { drawing.fillBackground = on } },
      fields: {
        color: { get: (drawing) => drawing.fillColor ?? drawing.lineColor, set: (drawing, value) => { drawing.fillColor = value } },
        opacity: { get: (drawing) => drawing.fillOpacity ?? PATTERN_FILL_ALPHA, set: (drawing, value) => { drawing.fillOpacity = value } },
      },
    })
  }
  return { style }
}

/**
 * A pattern tool: click-only placement (each press fixes the point being
 * placed and starts the next, until PATTERN_POINT_COUNT are down), a
 * `point-${n}` handle per point, and the spec's own render.
 */
export function createPatternTool<K extends ChartPatternKind>(spec: PatternSpec<K>): DrawingToolModule<DrawingOf<K>> {
  const segmentsOf = (drawing: ChartPatternDrawing, frame: SurfaceFrame): [Pt, Pt][] => {
    const pts = screenPoints(frame, drawing.points)
    return spec.segments ? spec.segments(pts, frame) : polylineSegments(pts)
  }
  const tool: DrawingToolModule<ChartPatternDrawing> = {
    kind: spec.kind,
    label: spec.label,
    icon: spec.icon,
    placement: 'draft',

    create(base, point) {
      return { ...base, kind: spec.kind, points: [point, { ...point }] }
    },

    draft: {
      initialStage: null,
      press(draft, stage, context) {
        if (!context.hasSize(draft)) return { stage, commit: false }
        if (draft.points.length >= PATTERN_POINT_COUNT[draft.kind]) return { stage, commit: true }
        draft.points.push({ ...draft.points[draft.points.length - 1] })
        return { stage, commit: false }
      },
      // Presses place points; a release (even after a small drag) doesn't.
      release(_draft, stage) {
        return stage
      },
    },

    updateDraft(drawing, point) {
      drawing.points[drawing.points.length - 1] = point
    },

    hasSize(drawing, frame) {
      // Only the leg being placed: the earlier points are fixed.
      const last = drawing.points[drawing.points.length - 1]
      const previous = drawing.points[drawing.points.length - 2]
      return !previous || pointsDistance(frame, previous, last) >= 4
    },

    render(ctx, frame, drawing) {
      spec.render(ctx, frame, drawing, screenPoints(frame, drawing.points))
    },

    handles(drawing, frame) {
      return screenPoints(frame, drawing.points).map((point, index) => ({ ...point, role: `point-${index}` as HandleRole }))
    },

    dragHandle(drawing, _original, role, point) {
      const index = elliottPointHandleIndex(role)
      if (index !== null && drawing.points[index]) drawing.points[index] = point
    },

    move(drawing, original, deltaTime, deltaPrice) {
      drawing.points = original.points.map((point) => ({ time: point.time + deltaTime, price: point.price + deltaPrice }))
    },

    hitTest(drawing, frame, x, y) {
      return segmentsOf(drawing, frame).some(([a, b]) => pointSegmentDistance(x, y, a.x, a.y, b.x, b.y) <= LINE_HIT_RADIUS)
    },

    // Only placed patterns are stored: a draft commits once it has all its points.
    isPersisted(value) {
      return Array.isArray(value.points)
        && value.points.length === PATTERN_POINT_COUNT[spec.kind]
        && value.points.every(isPoint)
    },

    normalize(drawing) {
      return dropInvalidFields(drawing, {
        textColor: isColorString,
        fontSize: inRange(6, 72),
        bold: isBoolean,
        italic: isBoolean,
        fillBackground: isBoolean,
        fillColor: isColorString,
        fillOpacity: inRange(0, 1),
      })
    },

    settings: patternSettings(spec.kind),
  }
  return tool as unknown as DrawingToolModule<DrawingOf<K>>
}
