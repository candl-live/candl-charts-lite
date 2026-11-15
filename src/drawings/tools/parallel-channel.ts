import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import type { DrawingLineStyle, ParallelChannelDrawing } from '../types'
import { drawLineText } from './drawing-text'
import {
  drawEndPrices,
  dropInvalid,
  type FieldCheck,
  inRange,
  isBoolean,
  isColorString,
  isLineStyleValue,
  strokeStyled,
  TEXT_CHECKS,
  withDefault,
} from './line-settings'
import { EXTEND_OPTIONS, extendField, textTabRows } from './settings-kit'
import {
  applyFillPatch,
  drawSegment,
  extendedSegment,
  isPoint,
  LINE_HIT_RADIUS,
  midpoint,
  pointsDistance,
  pointSegmentDistance,
  priceOnLineAtTime,
  setLineStyle,
  shiftPoint,
} from './shared'
import type { DraftContext, DrawingToolModule } from './types'
import { isColor as isStrictColor } from '../../core/color'

const PARALLEL_CHECKS: Record<string, FieldCheck> = {
  midColor: isColorString,
  midWidth: inRange(1, 4),
  midStyle: isLineStyleValue,
  extendLeft: isBoolean,
  extendRight: isBoolean,
  priceLabels: isBoolean,
}

function channelGeometry(drawing: ParallelChannelDrawing, frame: SurfaceFrame) {
  const topA = { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price) }
  const topB = { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price) }
  const bottomA = { x: topA.x, y: frame.priceToY(drawing.a.price + drawing.offsetPrice) }
  const bottomB = { x: topB.x, y: frame.priceToY(drawing.b.price + drawing.offsetPrice) }
  const topMid = midpoint(topA, topB)
  const bottomMid = midpoint(bottomA, bottomB)
  return {
    topA,
    topB,
    topMid,
    bottomA,
    bottomB,
    bottomMid,
    midA: midpoint(topA, bottomA),
    midB: midpoint(topB, bottomB),
  }
}

function pointInQuad(x: number, y: number, points: readonly { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]
    const b = points[j]
    const intersects = ((a.y > y) !== (b.y > y)) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1) + a.x
    if (intersects) inside = !inside
  }
  return inside
}

/** The channel's three lines as painted: Extend runs each on to the plot's edges. */
function channelRuns(drawing: ParallelChannelDrawing, frame: SurfaceFrame) {
  const geometry = channelGeometry(drawing, frame)
  const left = drawing.extendLeft === true
  const right = drawing.extendRight === true
  const run = (p: { x: number; y: number }, q: { x: number; y: number }) => {
    const seg = extendedSegment(p.x, p.y, q.x, q.y, left, right, frame.plotWidth)
    return { p: { x: seg.x1, y: seg.y1 }, q: { x: seg.x2, y: seg.y2 } }
  }
  return { geometry, top: run(geometry.topA, geometry.topB), bottom: run(geometry.bottomA, geometry.bottomB), mid: run(geometry.midA, geometry.midB) }
}

/** The second stage of placement: the channel is wide enough to keep. */
function parallelChannelHasWidth(drawing: ParallelChannelDrawing, context: DraftContext): boolean {
  const frame = context.frame
  if (!frame || !context.hasSize(drawing)) return false
  return Math.abs(
    frame.priceToY(drawing.a.price + drawing.offsetPrice) - frame.priceToY(drawing.a.price),
  ) >= 4
}

export const parallelChannelTool: DrawingToolModule<ParallelChannelDrawing> = {
  kind: 'parallel-channel',
  label: 'Parallel Channel',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="5.5,18.5 18.5,11.5 18.5,4.5 5.5,11.5"/></g><path d="M5.5 11.5L18.5 4.5M7.26 17.55L16.74 12.45"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="11.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'parallel-channel',
      a: point,
      b: { ...point },
      offsetPrice: 0,
      ...DEFAULT_DRAWING_FILL,
      midline: true,
    }
  },

  // The baseline first (a drag, or two presses), then a press for the width.
  draft: {
    initialStage: 'baseline',
    press(draft, stage, context) {
      if (stage === 'baseline') {
        return { stage: context.hasSize(draft) ? 'width' : stage, commit: false }
      }
      return { stage, commit: stage === 'width' && parallelChannelHasWidth(draft, context) }
    },
    release(draft, stage, moved, context) {
      if (stage === 'baseline' && moved && context.hasSize(draft)) return 'width'
      return stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'width') {
      drawing.offsetPrice = point.price - priceOnLineAtTime(drawing.a, drawing.b, point.time)
    } else {
      drawing.b = point
    }
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    // Extend runs every line on to the plot's edges (off: the points themselves).
    const { geometry, top, bottom, mid } = channelRuns(drawing, frame)
    ctx.globalAlpha = drawing.fillOpacity
    ctx.fillStyle = drawing.fillColor
    ctx.beginPath()
    ctx.moveTo(top.p.x, top.p.y)
    ctx.lineTo(top.q.x, top.q.y)
    ctx.lineTo(bottom.q.x, bottom.q.y)
    ctx.lineTo(bottom.p.x, bottom.p.y)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = drawing.lineOpacity
    ctx.strokeStyle = drawing.lineColor
    setLineStyle(ctx, drawing.lineStyle)
    drawSegment(ctx, top.p.x, top.p.y, top.q.x, top.q.y)
    drawSegment(ctx, bottom.p.x, bottom.p.y, bottom.q.x, bottom.q.y)
    // The middle line: the dialog's defaults (the line's colour and width,
    // dashed) drawn exactly as if they'd been set.
    if (drawing.midline) strokeStyled(ctx, mid.p, mid.q, drawing.midColor ?? drawing.lineColor, drawing.midWidth ?? drawing.lineWidth, drawing.midStyle ?? 'dashed')
    // The Style and Text tabs' extras: off on a new channel.
    if (drawing.priceLabels === true) {
      drawEndPrices(ctx, drawing.a, drawing.b, geometry.topA, geometry.topB, drawing.lineColor, context.precision)
      const bottomA = { time: drawing.a.time, price: drawing.a.price + drawing.offsetPrice }
      const bottomB = { time: drawing.b.time, price: drawing.b.price + drawing.offsetPrice }
      drawEndPrices(ctx, bottomA, bottomB, geometry.bottomA, geometry.bottomB, drawing.lineColor, context.precision)
    }
    drawLineText(ctx, geometry.topA.x, geometry.topA.y, geometry.topB.x, geometry.topB.y, drawing, { vertical: 'top', horizontal: 'left' })
  },

  handles(drawing, frame) {
    const geometry = channelGeometry(drawing, frame)
    return [
      { ...geometry.topA, role: 'top-start' },
      { ...geometry.topMid, role: 'top-mid' },
      { ...geometry.topB, role: 'top-end' },
      { ...geometry.bottomA, role: 'bottom-start' },
      { ...geometry.bottomMid, role: 'bottom-mid' },
      { ...geometry.bottomB, role: 'bottom-end' },
    ]
  },

  dragHandle(drawing, original, role, point, start) {
    if (role === 'top-start') drawing.a = point
    else if (role === 'bottom-start') {
      drawing.a = { time: point.time, price: point.price - original.offsetPrice }
    } else if (role === 'top-end') drawing.b = point
    else if (role === 'bottom-end') {
      drawing.b = { time: point.time, price: point.price - original.offsetPrice }
    }
    else if (role === 'top-mid') {
      const dp = point.price - start.price
      drawing.a = { time: original.a.time, price: original.a.price + dp }
      drawing.b = { time: original.b.time, price: original.b.price + dp }
      drawing.offsetPrice = original.offsetPrice - dp
    } else {
      const basePrice = (drawing.a.price + drawing.b.price) / 2
      drawing.offsetPrice = point.price - basePrice
    }
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  // What's painted is what's picked: the lines as far as Extend runs them,
  // and the inside only while its background shows.
  hitTest(drawing, frame, x, y) {
    const { top, bottom, mid } = channelRuns(drawing, frame)
    const near = (run: { p: { x: number; y: number }; q: { x: number; y: number } }) => pointSegmentDistance(x, y, run.p.x, run.p.y, run.q.x, run.q.y) <= LINE_HIT_RADIUS
    if (near(top) || near(bottom) || (drawing.midline && near(mid))) return true
    return drawing.fillOpacity > 0 && pointInQuad(x, y, [top.p, top.q, bottom.q, bottom.p])
  },

  applyStylePatch(drawing, patch) {
    applyFillPatch(drawing, patch)
    if (patch.midline !== undefined) drawing.midline = patch.midline
  },

  normalize(drawing) {
    return dropInvalid(drawing, PARALLEL_CHECKS, TEXT_CHECKS)
  },

  // The usual Parallel channel. The row ids the stand-in had (line,
  // fill, midline) are kept so templates saved before still apply.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      { type: 'fill', id: 'fill', label: 'Background' },
      { type: 'checkbox', id: 'midline', label: 'Midline', value: 'midline', toolbar: true },
      {
        type: 'line', id: 'midline-style', label: 'Middle line', toolbar: false,
        fields: {
          color: withDefault<ParallelChannelDrawing, string>('midColor', (drawing) => drawing.lineColor),
          width: withDefault<ParallelChannelDrawing, number>('midWidth', (drawing) => drawing.lineWidth),
          style: withDefault<ParallelChannelDrawing, DrawingLineStyle>('midStyle', () => 'dashed'),
        },
      },
      { type: 'select', id: 'extend', label: 'Extend', value: extendField(), options: EXTEND_OPTIONS },
      { type: 'checkbox', id: 'price-labels', label: 'Price labels', value: 'priceLabels' },
    ],
    text: textTabRows({ vertical: 'top', horizontal: 'left' }),
  },

  isPersisted(value) {
    return isPoint(value.a)
      && isPoint(value.b)
      && typeof value.offsetPrice === 'number'
      && Number.isFinite(value.offsetPrice)
      && isStrictColor(value.fillColor)
      && typeof value.fillOpacity === 'number'
      && typeof value.midline === 'boolean'
  },
}
