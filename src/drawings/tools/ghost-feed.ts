import type { Candle } from '../../core/types'
import type { GhostFeedDrawing } from '../types'
import { dropInvalidFields, inRange, isBoolean, isColorString } from './optional-fields'
import { drawTag } from './patterns-shared'
import {
  barsBetween,
  drawStyledGhostCandles,
  GHOST_OPACITY,
  type GhostCandleStyle,
  hashString,
  inBox,
  moveAB,
  screenBox,
  seededNoise,
} from './projection-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance } from './shared'
import type { DrawingToolModule, SettingsField } from './types'

/** Most candles one feed draws, spread across its span, so a huge span can't stall a frame. */
const MAX_GHOSTS = 1000

/**
 * Synthetic candles walking from a to b, one per bar of the span: each opens
 * on the last close and closes on the straight line a→b, with wicks a little
 * past the body so the feed reads as candles rather than a ramp. The usual
 * inputs: with an average high–low (in `minTick`s) each candle spans about
 * that much; Variance (%) varies each candle's span by up to that share,
 * the same way every frame (seeded by the drawing's id).
 */
export function ghostFeedCandles(drawing: GhostFeedDrawing, intervalMs: number, minTick = 0.01): Candle[] {
  if (!(intervalMs > 0)) return []
  const span = Math.max(1, barsBetween(drawing.a.time, drawing.b.time, intervalMs))
  const direction = drawing.b.time >= drawing.a.time ? 1 : -1
  const count = Math.min(span, MAX_GHOSTS)
  const move = drawing.b.price - drawing.a.price
  const ghosts: Candle[] = []
  const averageHL = (drawing.averageHL ?? 0) > 0 ? (drawing.averageHL as number) * minTick : null
  const variance = Math.max(0, Math.min(100, drawing.variance ?? 0)) / 100
  const noise = seededNoise(hashString(drawing.id))
  let open = drawing.a.price
  for (let index = 1; index <= count; index += 1) {
    const fraction = index / count
    const close = drawing.a.price + move * fraction
    const vary = variance > 0 ? 1 + variance * noise() : 1
    const body = Math.abs(close - open)
    const wick = averageHL !== null
      ? Math.max(0, averageHL * vary - body) / 2
      : (body * 0.6 + Math.abs(move) / count / 4) * 0.8 * vary
    ghosts.push({
      time: drawing.a.time + direction * Math.round(fraction * span) * intervalMs,
      open,
      high: Math.max(open, close) + wick,
      low: Math.min(open, close) - wick,
      close,
      volume: 0,
    })
    open = close
  }
  return ghosts
}

/** A dotted guide a→b with ghost candles along it, labelled with its length in bars. */
export const ghostFeedTool: DrawingToolModule<GhostFeedDrawing> = {
  kind: 'ghost-feed',
  label: 'Ghost Feed',
  icon: '<g opacity="0.6"><path d="M12.5 6.5V8.5M12.5 14.5V16.5M18.5 3.5V5.5M18.5 11.5V13.5"/><rect x="11.5" y="8.5" width="2" height="6"/><rect x="17.5" y="5.5" width="2" height="6"/></g><path d="M6.5 9.5V11.5M6.5 17.5V19.5"/><rect x="5.5" y="11.5" width="2" height="6"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'ghost-feed', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const ax = frame.timeToX(drawing.a.time)
    const ay = frame.priceToY(drawing.a.price)
    const bx = frame.timeToX(drawing.b.time)
    const by = frame.priceToY(drawing.b.price)
    ctx.save()
    ctx.globalAlpha = drawing.lineOpacity * 0.6
    ctx.lineWidth = 1
    ctx.setLineDash([2, 3])
    drawSegment(ctx, ax, ay, bx, by)
    ctx.restore()
    const ghosts = ghostFeedCandles(drawing, frame.ts.intervalMs, 10 ** -context.precision)
    const opacity = drawing.lineOpacity * (drawing.transparency === undefined ? GHOST_OPACITY : 1 - drawing.transparency / 100)
    drawStyledGhostCandles(ctx, frame, ghosts, ghostCandleStyle(drawing), opacity)
    drawTag(ctx, `${barsBetween(drawing.a.time, drawing.b.time, frame.ts.intervalMs)} bars`, bx, by + (by <= ay ? -14 : 14), drawing.lineColor)
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move: moveAB,

  hitTest(drawing, frame, x, y) {
    return inBox(screenBox(frame, drawing.a, drawing.b), x, y, LINE_HIT_RADIUS)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  normalize(drawing) {
    return dropInvalidFields(drawing, {
      averageHL: inRange(0, 1_000_000),
      variance: inRange(0, 100),
      upColor: isColorString,
      downColor: isColorString,
      drawBorder: isBoolean,
      borderUpColor: isColorString,
      borderDownColor: isColorString,
      drawWick: isBoolean,
      wickUpColor: isColorString,
      wickDownColor: isColorString,
      transparency: inRange(0, 100),
    })
  },

  // The usual Ghost feed: Inputs, then the candles' style.
  settings: {
    inputs: [
      { type: 'number', id: 'average-hl', label: 'Avg HL in minticks', value: 'averageHL', min: 0, max: 1_000_000, step: 1, unit: '(0: from the move)', default: 0 },
      { type: 'number', id: 'variance', label: 'Variance', value: 'variance', min: 0, max: 100, step: 1, unit: '%', default: 0 },
    ],
    style: [
      { type: 'group', label: 'Candles' },
      { type: 'color', id: 'candles-up', label: 'Body up', color: colorField('upColor') },
      { type: 'color', id: 'candles-down', label: 'Body down', color: colorField('downColor') },
      { type: 'color', id: 'borders', label: 'Borders', color: colorField('borderUpColor'), toggle: onField('drawBorder') },
      { type: 'color', id: 'borders-down', label: 'Borders down', color: colorField('borderDownColor') },
      { type: 'color', id: 'wick', label: 'Wick', color: colorField('wickUpColor'), toggle: onField('drawWick') },
      { type: 'color', id: 'wick-down', label: 'Wick down', color: colorField('wickDownColor') },
      { type: 'number', id: 'transparency', label: 'Transparency', value: 'transparency', min: 0, max: 100, step: 1, unit: '%', default: (1 - GHOST_OPACITY) * 100 },
    ],
  },
}

type GhostColorKey = 'upColor' | 'downColor' | 'borderUpColor' | 'borderDownColor' | 'wickUpColor' | 'wickDownColor'

/** The candles' colours, each defaulting as the usual do: bodies to the
 *  line colour, borders and wicks to their direction's body. */
export function ghostColor(drawing: GhostFeedDrawing, key: GhostColorKey): string {
  const own = drawing[key]
  if (own !== undefined) return own
  if (key === 'upColor' || key === 'downColor') return drawing.lineColor
  return ghostColor(drawing, key.endsWith('UpColor') ? 'upColor' : 'downColor')
}

/** The candle style, each part as its row reads it (unset: the line colour
 *  throughout, borders and wicks on), so a first edit changes only its part. */
export function ghostCandleStyle(drawing: GhostFeedDrawing): GhostCandleStyle {
  return {
    upColor: ghostColor(drawing, 'upColor'),
    downColor: ghostColor(drawing, 'downColor'),
    drawBorder: drawing.drawBorder !== false,
    borderUpColor: ghostColor(drawing, 'borderUpColor'),
    borderDownColor: ghostColor(drawing, 'borderDownColor'),
    drawWick: drawing.drawWick !== false,
    wickUpColor: ghostColor(drawing, 'wickUpColor'),
    wickDownColor: ghostColor(drawing, 'wickDownColor'),
  }
}

function colorField(key: GhostColorKey): SettingsField<GhostFeedDrawing, string> {
  return { get: (drawing) => ghostColor(drawing, key), set: (drawing, value) => { drawing[key] = value } }
}

function onField(key: 'drawBorder' | 'drawWick'): SettingsField<GhostFeedDrawing, boolean> {
  return { get: (drawing) => drawing[key] !== false, set: (drawing, on) => { drawing[key] = on } }
}
