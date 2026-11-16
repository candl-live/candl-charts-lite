import { ensureContrast, fillTextWithHalo } from '../../chart/contrast'
import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLineStyle, DrawingPoint, ElliottWaveDrawing, ResolutionVisibility, WaveBadgeStyle } from '../types'
import { ELLIOTT_POINT_COUNT, isResolutionVisibility, WAVE_DEGREE_BY_ID, waveLabelsFor } from '../types'
import { pathTimeSpan } from './shapes-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance } from './shared'
import type { DrawingOf, DrawingToolModule, HandleRole } from './types'

/** Generous click box around a wave-point label's badge (circle/pill), sized
 *  wider than the badge itself so a hidden or opacity-0 line still leaves the
 *  drawing selectable via its numbers/letters. */
const ELLIOTT_LABEL_HIT_HALF_WIDTH = 16
const ELLIOTT_LABEL_HIT_HALF_HEIGHT = 12

export function elliottPointHandleIndex(role: HandleRole): number | null {
  if (!role.startsWith('point-')) return null
  const index = Number(role.slice('point-'.length))
  return Number.isInteger(index) ? index : null
}

/** Snapshot of an Elliott wave's settings-editable fields, taken when
 *  the dialog opens so Cancel can restore them in one call. */
export interface ElliottWaveSnapshot {
  id: string
  name?: string
  lineColor: string
  lineStyle: DrawingLineStyle
  /** Optional so snapshots taken before these were captured still restore. */
  lineWidth?: number
  lineOpacity?: number
  linesHidden?: boolean
  degree: ElliottWaveDrawing['degree']
  intervalVisibility: ElliottWaveDrawing['intervalVisibility']
  resolutionVisibility?: ResolutionVisibility
  points: DrawingPoint[]
}

/** Puts a snapshot's fields back on the wave it was taken from. */
export function restoreElliottSnapshot(drawing: ElliottWaveDrawing, snapshot: ElliottWaveSnapshot): void {
  drawing.name = snapshot.name
  drawing.lineColor = snapshot.lineColor
  drawing.lineStyle = snapshot.lineStyle
  if (snapshot.lineWidth !== undefined) drawing.lineWidth = snapshot.lineWidth
  if (snapshot.lineOpacity !== undefined) drawing.lineOpacity = snapshot.lineOpacity
  drawing.linesHidden = snapshot.linesHidden
  drawing.degree = snapshot.degree
  drawing.intervalVisibility = snapshot.intervalVisibility
  drawing.resolutionVisibility = snapshot.resolutionVisibility
  drawing.points = snapshot.points.map((point) => ({ ...point }))
}

/**
 * Connecting segments plus a numbered/lettered pill label near each labelled
 * point. Labels are offset off the vertex (not centred on it) because the
 * selection-handle ring (drawn in a later, separate render pass — see
 * DrawingLayer.render/drawHandles) is painted exactly at the vertex and would
 * otherwise erase a badge centred there while the drawing is selected.
 *
 * Above/below placement sits on the OUTER (convex) side of each vertex, never
 * tucked between the two connecting segments: a peak ("^") labels above,
 * continuing outward past its tip; a trough ("V") labels below, continuing
 * outward past its tip. For points 2+ the peak/trough role is a FIXED
 * alternation decided once from the point[0]->point[1] trend and never
 * re-evaluated per point: in an uptrend, odd-indexed points (1, 3, 5) are
 * peaks (label above) and even-indexed points (0, 2, 4) are troughs (label
 * below); a downtrend swaps both.
 *
 * Point 1 is the one exception, and is judged instead of assumed: wave 1
 * isn't verifiable as a real turning point until wave 2 is drawn, so once
 * point 2 exists, point 1's placement is decided by whether point 2 actually
 * retraced in the expected direction. Correct (a proper retracement) keeps
 * point 1's natural peak/trough outward position; wrong (wave 2 continuing
 * the same way instead of retracing) flips it to the opposite/inward side,
 * deliberately crowding the line/candles to flag the problem. Before point 2
 * exists (still drafting), point 1 falls back to the same fixed rule as
 * every other point.
 *
 * Point 0 (the wave origin) only gets its "0" label while the pointer is
 * hovering the drawing or the drawing is selected, per the same convention
 * the usual layout uses to avoid cluttering the chart with every wave's start
 * point permanently labelled.
 */
/**
 * Whether the label for `points[index]` (index >= 1) belongs below its
 * vertex on screen. Pure and kind-agnostic — every Elliott tool (impulse,
 * corrective, triangle, double/triple combo) shares one alternation rule:
 *
 *   - Peaks always label above the vertex, troughs always below — outside
 *     the angle formed by the two connecting segments, never tucked into
 *     the "V"/"^" between them.
 *   - Peak/trough role is fixed alternation from the overall trend
 *     (points[1] vs points[0]): odd index -> peak in an uptrend, even index
 *     -> peak in a downtrend.
 *   - Exception: point index 1 flips to the crowded/inside side when
 *     points[2] fails to retrace correctly away from it — matching
 *     the usual behaviour for an abnormally-placed wave 2.
 */
export function elliottLabelBelowScreen(points: { price: number }[], index: number): boolean {
  const uptrend = points.length > 1 ? points[1].price >= points[0].price : true
  const isEven = index % 2 === 0
  const isPeakRole = uptrend ? !isEven : isEven
  let belowScreen = !isPeakRole
  if (index === 1 && points.length > 2) {
    const retracedCorrectly = isPeakRole
      ? points[2].price < points[1].price
      : points[2].price > points[1].price
    if (!retracedCorrectly) belowScreen = !belowScreen
  }
  return belowScreen
}

function drawElliottWave(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: ElliottWaveDrawing, showPointZero: boolean): void {
  const pts = drawing.points.map((point) => ({ x: frame.timeToX(point.time), y: frame.priceToY(point.price) }))
  if (!drawing.linesHidden) {
    for (let index = 0; index < pts.length - 1; index += 1) {
      drawSegment(ctx, pts[index].x, pts[index].y, pts[index + 1].x, pts[index + 1].y)
    }
  }

  // A degree that isn't one (a hand-edited save) reads as the default: it never stops the paint.
  const degreeDef = Object.hasOwn(WAVE_DEGREE_BY_ID, drawing.degree) ? WAVE_DEGREE_BY_ID[drawing.degree] : WAVE_DEGREE_BY_ID.minor
  const labels = waveLabelsFor(drawing.kind, degreeDef.numeralStyle)
  ctx.save()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  ctx.font = waveLabelFont(degreeDef.fontSizePx)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let index = 0; index < pts.length; index += 1) {
    const rawLabel = index === 0 ? (showPointZero ? '0' : null) : labels[index - 1]
    if (!rawLabel) continue
    const point = pts[index]
    const belowScreen = elliottLabelBelowScreen(drawing.points, index)
    const labelY = belowScreen ? point.y + 18 : point.y - 18
    drawWaveLabel(ctx, point.x, labelY, rawLabel, degreeDef.badgeStyle, degreeDef.fontSizePx, drawing.lineColor, frame.colors.bg)
  }
  ctx.restore()
}

/** A circled badge holding a wider glyph (roman "III"/"IV"/"iii"/"iv") shrinks
 * its font down to this floor before it's allowed to stretch the circle into
 * an oval — keeps every circled degree a true circle, matching the usual layout
 * table where circled multi-character numerals stay round. */
const WAVE_LABEL_MIN_FONT_SIZE = 8.5
const WAVE_LABEL_CIRCLE_RADIUS = 10

function waveLabelFont(sizePx: number): string {
  return `600 ${sizePx}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
}

/**
 * Renders one wave-point label per the degree's badge style — see
 * WaveBadgeStyle. 'circled' draws an outlined circle (stroke only, in the
 * wave's line color) behind the glyph, matching the Elliott degree chart
 * convention — an outline keeps the number legible when the line color is
 * white/light, unlike a solid fill with white text. 'plain' and
 * 'parenthesized' paint no background at all — just the glyph in the wave's
 * line color, directly on the chart.
 *
 * 'circled' also holds its radius fixed and scales the font down for wider
 * glyphs instead of growing the circle into an oval, so every circled degree
 * (single-char "1"/"A" or multi-char "III"/"iii") reads as a proper circle.
 */
function drawWaveLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rawLabel: string,
  badgeStyle: WaveBadgeStyle,
  fontSizePx: number,
  color: string,
  bgColor: string,
): void {
  const text = badgeStyle === 'parenthesized' ? `(${rawLabel})` : rawLabel
  // The wave's colour, shaded until it reads on the badge (or chart) behind it.
  const ink = ensureContrast(color, bgColor)
  ctx.fillStyle = bgColor
  if (badgeStyle === 'circled') {
    const maxTextWidth = WAVE_LABEL_CIRCLE_RADIUS * 2 - 6
    let textWidth = ctx.measureText(text).width
    if (textWidth > maxTextWidth) {
      const scaledSize = Math.max(WAVE_LABEL_MIN_FONT_SIZE, fontSizePx * (maxTextWidth / textWidth))
      ctx.font = waveLabelFont(scaledSize)
      textWidth = ctx.measureText(text).width
    }
    ctx.beginPath()
    ctx.arc(x, y, WAVE_LABEL_CIRCLE_RADIUS, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 1.25
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.fillStyle = ink
    ctx.fillText(text, x, y + 0.5)
    ctx.font = waveLabelFont(fontSizePx)
    return
  }
  // No badge: the label sits on the chart itself, over candles as often as not.
  ctx.fillStyle = ink
  fillTextWithHalo(ctx, text, x, y + 0.5, bgColor)
}

/**
 * The Elliott wave tools: one module per pattern, identical but for how many
 * points they take (ELLIOTT_POINT_COUNT) and how those points are labelled
 * (waveLabelsFor). Placement is click-only: each press fixes the point being
 * placed and, unless that was the last, starts the next.
 */
export function createElliottTool<K extends ElliottWaveDrawing['kind']>(
  kind: K,
  label: string,
  icon: string,
): DrawingToolModule<DrawingOf<K>> {
  const tool: DrawingToolModule<ElliottWaveDrawing> = {
    kind,
    label,
    icon,
    placement: 'draft',

    create(base, point, context) {
      return {
        ...base,
        kind,
        points: [point, { ...point }],
        degree: 'minor',
        intervalVisibility: 'all',
        createdIntervalMs: context.intervalMs,
      } as ElliottWaveDrawing
    },

    // Click-only placement (no drag-release): each click fixes the
    // in-progress point and, unless that was the last one required,
    // appends a new tracking point for the next click.
    draft: {
      initialStage: null,
      press(draft, stage, context) {
        if (context.hasSize(draft)) {
          const maxPoints = ELLIOTT_POINT_COUNT[draft.kind]
          if (draft.points.length < maxPoints) {
            draft.points.push({ ...draft.points[draft.points.length - 1] })
          } else {
            return { stage, commit: true }
          }
        }
        return { stage, commit: false }
      },
      // pointerDown advances/commits; a release (even after a small
      // accidental drag) must not auto-advance here.
      release(_draft, stage) {
        return stage
      },
    },

    updateDraft(drawing, point) {
      drawing.points[drawing.points.length - 1] = point
    },

    hasSize(drawing, frame) {
      // Gate on the LAST segment only — earlier points are already fixed.
      const last = drawing.points[drawing.points.length - 1]
      const prev = drawing.points[drawing.points.length - 2]
      if (!prev) return true
      return pointsDistance(frame, prev, last) >= 4
    },

    render(ctx, frame, drawing, context) {
      const hovered = context.isHovered()
      const selected = context.isSelected()
      drawElliottWave(ctx, frame, drawing, hovered || selected)
    },

    // Its labels sit a few px from its points.
    timeSpan(drawing) {
      return pathTimeSpan(drawing.points)
    },

    handles(drawing, frame) {
      return drawing.points.map((point, index) => ({
        x: frame.timeToX(point.time),
        y: frame.priceToY(point.price),
        role: `point-${index}` as HandleRole,
      }))
    },

    dragHandle(drawing, _original, role, point) {
      const index = elliottPointHandleIndex(role)
      if (index !== null && drawing.points[index]) drawing.points[index] = point
    },

    move(drawing, original, deltaTime, deltaPrice) {
      drawing.points = original.points.map((point) => ({ time: point.time + deltaTime, price: point.price + deltaPrice }))
    },

    hitTest(drawing, frame, x, y) {
      const pts = drawing.points.map((point) => ({ x: frame.timeToX(point.time), y: frame.priceToY(point.price) }))
      const lineHit = !drawing.linesHidden && pts.slice(0, -1).some((point, index) => (
        pointSegmentDistance(x, y, point.x, point.y, pts[index + 1].x, pts[index + 1].y) <= LINE_HIT_RADIUS
      ))
      // A hidden (or opacity-0) line leaves only the point labels on
      // screen — clicking one of those glyphs (numbers/letters) must still
      // select the drawing, so test each label's badge box too, not just
      // line proximity. Point 0 is skipped: its "0" label only renders
      // while hovered/selected, so there's nothing visible there to hit
      // before the drawing is already reachable via a later point's label.
      const labelHit = pts.slice(1).some((point, pointsIndex) => {
        const index = pointsIndex + 1
        const belowScreen = elliottLabelBelowScreen(drawing.points, index)
        const labelY = belowScreen ? point.y + 18 : point.y - 18
        return Math.abs(x - point.x) <= ELLIOTT_LABEL_HIT_HALF_WIDTH && Math.abs(y - labelY) <= ELLIOTT_LABEL_HIT_HALF_HEIGHT
      })
      return lineHit || labelHit
    },

    applyStylePatch(drawing, patch) {
      if (patch.degree !== undefined) drawing.degree = patch.degree
      if (patch.intervalVisibility !== undefined) {
        drawing.intervalVisibility = patch.intervalVisibility
        // The quick enum picker and the settings dialog's band editor are two
        // writers to the same concept — whichever was touched last wins.
        drawing.resolutionVisibility = undefined
      }
      if (patch.resolutionVisibility !== undefined) drawing.resolutionVisibility = patch.resolutionVisibility
      if (patch.linesHidden !== undefined) drawing.linesHidden = patch.linesHidden
    },

    // Only fully-placed drawings are ever persisted (in-progress drafts commit
    // only once they reach their required point count — see the draft press).
    isPersisted(value) {
      return Array.isArray(value.points)
        && value.points.length === ELLIOTT_POINT_COUNT[kind]
        && value.points.every(isPoint)
        && (value.degree === undefined || (typeof value.degree === 'string' && Object.hasOwn(WAVE_DEGREE_BY_ID, value.degree)))
        && (value.resolutionVisibility === undefined || isResolutionVisibility(value.resolutionVisibility))
    },

    /** Backfills defaults on waves persisted before degree/interval-visibility existed. */
    normalize(drawing) {
      return {
        ...drawing,
        degree: drawing.degree ?? 'minor',
        intervalVisibility: drawing.intervalVisibility ?? 'all',
        createdIntervalMs: drawing.createdIntervalMs ?? 0,
      }
    },
  }
  return tool as unknown as DrawingToolModule<DrawingOf<K>>
}
