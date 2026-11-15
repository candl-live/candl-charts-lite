import type { SurfaceFrame } from '../../surface/types'
import type { DisjointChannelDrawing } from '../types'
import { CHANNEL_CHECKS, channelEdgeOnScreen, channelStyleRows, drawChannel } from './channel-settings'
import { pointInPolygon, toScreen, type ScreenPoint } from './line-shared'
import { dropInvalid, TEXT_CHECKS } from './line-settings'
import { textTabRows } from './settings-kit'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'

const FILL_ALPHA = 0.08

/**
 * The band between edges p–q and r–s, each ordered left to right, so it's a
 * simple quad (never a bow tie) whichever way each edge was drawn.
 */
export function bandPolygon(p: ScreenPoint, q: ScreenPoint, r: ScreenPoint, s: ScreenPoint): ScreenPoint[] {
  const [left1, right1] = p.x <= q.x ? [p, q] : [q, p]
  const [left2, right2] = r.x <= s.x ? [r, s] : [s, r]
  return [left1, right1, right2, left2]
}

function disjointGeometry(drawing: DisjointChannelDrawing, frame: SurfaceFrame) {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const c = toScreen(frame, drawing.c)
  const d = toScreen(frame, drawing.d)
  return { a, b, c, d, band: bandPolygon(a, b, c, d) }
}

/** Both edges as drawn (Extend included) and the band between them. */
function drawnEdges(drawing: DisjointChannelDrawing, frame: SurfaceFrame) {
  const [a, b] = channelEdgeOnScreen(frame, drawing, [drawing.a, drawing.b])
  const [c, d] = channelEdgeOnScreen(frame, drawing, [drawing.c, drawing.d])
  return { a, b, c, d, band: bandPolygon(a, b, c, d) }
}

export const disjointChannelTool: DrawingToolModule<DisjointChannelDrawing> = {
  kind: 'disjoint-channel',
  label: 'Disjoint Channel',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="5.5,5.5 18.5,9.5 18.5,14.5 5.5,18.5"/></g><path d="M7.41 6.09L16.59 8.91M7.41 17.91L18.5 14.5"/><circle cx="5.5" cy="5.5" r="2"/><circle cx="18.5" cy="9.5" r="2"/><circle cx="5.5" cy="18.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'disjoint-channel', a: point, b: { ...point }, c: { ...point }, d: { ...point } }
  },

  // The first edge (a drag, or two presses), then a press for each end of the second.
  draft: {
    initialStage: 'first',
    press(draft, stage, context) {
      if (stage === 'first') return { stage: context.hasSize(draft) ? 'second-start' : stage, commit: false }
      if (stage === 'second-start') return { stage: 'second-end', commit: false }
      return { stage, commit: context.frame !== null && pointsDistance(context.frame, draft.c, draft.d) >= 4 }
    },
    release(draft, stage, moved, context) {
      if (stage === 'first' && moved && context.hasSize(draft)) return 'second-start'
      return stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'second-end') {
      drawing.d = point
    } else if (stage === 'second-start') {
      // The second edge starts where the pointer is, parallel to the first until its end is placed.
      drawing.c = point
      drawing.d = shiftPoint(point, drawing.b.time - drawing.a.time, drawing.b.price - drawing.a.price)
    } else {
      drawing.b = point
      drawing.c = { ...point }
      drawing.d = { ...point }
    }
  },

  // While the first edge is being drawn, it's all there is.
  renderDraft(ctx, frame, drawing, stage) {
    if (stage !== 'first') return false
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    drawSegment(ctx, a.x, a.y, b.x, b.y)
    return true
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    drawChannel(
      ctx, frame, drawing, context,
      [[drawing.a, drawing.b], [drawing.c, drawing.d]],
      ([a, b], [c, d]) => bandPolygon(a, b, c, d),
      FILL_ALPHA,
    )
  },

  handles(drawing, frame) {
    const geometry = disjointGeometry(drawing, frame)
    return [
      { ...geometry.a, role: 'top-start' },
      { ...geometry.b, role: 'top-end' },
      { ...geometry.c, role: 'bottom-start' },
      { ...geometry.d, role: 'bottom-end' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'top-start') drawing.a = point
    else if (role === 'top-end') drawing.b = point
    else if (role === 'bottom-start') drawing.c = point
    else if (role === 'bottom-end') drawing.d = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
    drawing.d = shiftPoint(original.d, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const { a, b, c, d, band } = drawnEdges(drawing, frame)
    return Math.min(
      pointSegmentDistance(x, y, a.x, a.y, b.x, b.y),
      pointSegmentDistance(x, y, c.x, c.y, d.x, d.y),
    ) <= LINE_HIT_RADIUS || pointInPolygon(x, y, band)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b) && isPoint(value.c) && isPoint(value.d)
  },

  normalize(drawing) {
    return dropInvalid(drawing, CHANNEL_CHECKS, TEXT_CHECKS)
  },

  // The usual Disjoint channel; the label runs along the first edge.
  settings: {
    style: channelStyleRows<DisjointChannelDrawing>(FILL_ALPHA),
    text: textTabRows({ vertical: 'top', horizontal: 'left' }),
  },
}
