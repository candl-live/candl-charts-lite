import type { SurfaceFrame } from '../../surface/types'
import type { DrawingPoint, FlatChannelDrawing } from '../types'
import { CHANNEL_CHECKS, channelEdgeOnScreen, channelStyleRows, drawChannel } from './channel-settings'
import { isTwoPointPersisted, pointInPolygon, toScreen } from './line-shared'
import { dropInvalid, TEXT_CHECKS } from './line-settings'
import { textTabRows } from './settings-kit'
import { drawSegment, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'

const FILL_ALPHA = 0.08

function flatGeometry(drawing: FlatChannelDrawing, frame: SurfaceFrame) {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const flatY = frame.priceToY(drawing.flatPrice)
  return { a, b, flatA: { x: a.x, y: flatY }, flatB: { x: b.x, y: flatY } }
}

/** The flat edge as two points, under a and b. */
function flatEdge(drawing: FlatChannelDrawing): [DrawingPoint, DrawingPoint] {
  return [{ time: drawing.a.time, price: drawing.flatPrice }, { time: drawing.b.time, price: drawing.flatPrice }]
}

export const flatChannelTool: DrawingToolModule<FlatChannelDrawing> = {
  kind: 'flat-channel',
  label: 'Flat Channel',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="5.5,6.5 18.5,6.5 18.5,12.5 5.5,18.5"/></g><path d="M7.5 6.5H18.5M7.32 17.66L16.68 13.34"/><circle cx="5.5" cy="6.5" r="2"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="12.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'flat-channel', a: point, b: { ...point }, flatPrice: point.price }
  },

  // The sloped baseline first (a drag, or two presses), then a press for the flat edge.
  draft: {
    initialStage: 'baseline',
    press(draft, stage, context) {
      if (stage === 'baseline') return { stage: context.hasSize(draft) ? 'flat' : stage, commit: false }
      const frame = context.frame
      if (!frame) return { stage, commit: false }
      // Kept once the flat edge stands clear of the baseline at either end.
      const flatY = frame.priceToY(draft.flatPrice)
      const clear = Math.max(Math.abs(flatY - frame.priceToY(draft.a.price)), Math.abs(flatY - frame.priceToY(draft.b.price)))
      return { stage, commit: clear >= 4 }
    },
    release(draft, stage, moved, context) {
      if (stage === 'baseline' && moved && context.hasSize(draft)) return 'flat'
      return stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'flat') drawing.flatPrice = point.price
    else {
      drawing.b = point
      drawing.flatPrice = point.price
    }
  },

  renderDraft(ctx, frame, drawing, stage) {
    if (stage !== 'baseline') return false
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
      [[drawing.a, drawing.b], flatEdge(drawing)],
      ([a, b], [flatA, flatB]) => [a, b, flatB, flatA],
      FILL_ALPHA,
    )
  },

  handles(drawing, frame) {
    const { a, b, flatA, flatB } = flatGeometry(drawing, frame)
    return [
      { ...a, role: 'a' },
      { ...b, role: 'b' },
      { x: (flatA.x + flatB.x) / 2, y: flatA.y, role: 'horizontal' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
    else if (role === 'horizontal') drawing.flatPrice = point.price
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    drawing.flatPrice = original.flatPrice + deltaPrice
  },

  hitTest(drawing, frame, x, y) {
    const [a, b] = channelEdgeOnScreen(frame, drawing, [drawing.a, drawing.b])
    const [flatA, flatB] = channelEdgeOnScreen(frame, drawing, flatEdge(drawing))
    return Math.min(
      pointSegmentDistance(x, y, a.x, a.y, b.x, b.y),
      pointSegmentDistance(x, y, flatA.x, flatA.y, flatB.x, flatB.y),
    ) <= LINE_HIT_RADIUS || pointInPolygon(x, y, [a, b, flatB, flatA])
  },

  isPersisted(value) {
    return isTwoPointPersisted(value) && typeof value.flatPrice === 'number' && Number.isFinite(value.flatPrice)
  },

  normalize(drawing) {
    return dropInvalid(drawing, CHANNEL_CHECKS, TEXT_CHECKS)
  },

  // The usual Flat top/bottom; the label runs along the sloped edge.
  settings: {
    style: channelStyleRows<FlatChannelDrawing>(FILL_ALPHA),
    text: textTabRows({ vertical: 'top', horizontal: 'left' }),
    // Three points, as is usual: it lists them: a, b and the flat edge's price.
    coordinates: {
      get: (drawing) => [{ ...drawing.a }, { ...drawing.b }, { price: drawing.flatPrice }],
      set: (drawing, index, point) => {
        if (index === 2) {
          if (point.price !== undefined) drawing.flatPrice = point.price
          return
        }
        const key = index === 0 ? 'a' : index === 1 ? 'b' : null
        if (!key) return
        drawing[key] = {
          time: point.time ?? drawing[key].time,
          price: point.price ?? drawing[key].price,
        }
      },
    },
  },
}
