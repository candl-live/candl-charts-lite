import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { BarsPatternDrawing, BarsPatternMode } from '../types'
import { dropInvalidFields, isBoolean, oneOf } from './optional-fields'
import { drawTag } from './patterns-shared'
import { candlesBox, drawGhostCandles, GHOST_OPACITY, inBox, moveAB, screenBox } from './projection-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS } from './shared'
import type { DrawingToolModule, SettingsOption } from './types'

/** How the copy draws: the default's candles (its default), or one of the usual modes. */
export const BARS_PATTERN_MODES: readonly SettingsOption<BarsPatternMode>[] = [
  { value: 'candles', label: 'Candles' },
  { value: 'hl-bars', label: 'HL bars' },
  { value: 'oc-bars', label: 'OC bars' },
  { value: 'line-close', label: 'Line – close' },
  { value: 'line-open', label: 'Line – open' },
  { value: 'line-high', label: 'Line – high' },
  { value: 'line-low', label: 'Line – low' },
  { value: 'line-hl2', label: 'Line – HL/2' },
]

/** The price a line mode traces through each ghost. */
export function barsPatternLineValue(candle: Candle, mode: BarsPatternMode): number {
  if (mode === 'line-open') return candle.open
  if (mode === 'line-high') return candle.high
  if (mode === 'line-low') return candle.low
  if (mode === 'line-hl2') return (candle.high + candle.low) / 2
  return candle.close
}

/**
 * The source bars reshaped: flipped, reversed in time (each bar opening where
 * it closed); mirrored, reflected upside down about the first bar's open
 * (highs become lows).
 */
export function transformBars(source: readonly Candle[], mirrored: boolean, flipped: boolean): Candle[] {
  let bars = source.map((candle) => ({ ...candle }))
  if (flipped) bars = bars.reverse().map((candle) => ({ ...candle, open: candle.close, close: candle.open }))
  if (mirrored && bars.length > 0) {
    const pivot = bars[0].open
    bars = bars.map((candle) => ({
      ...candle,
      open: 2 * pivot - candle.open,
      close: 2 * pivot - candle.close,
      high: 2 * pivot - candle.low,
      low: 2 * pivot - candle.high,
    }))
  }
  return bars
}

/** The copy in a bar or line mode, in the line colour. */
function drawBarsMode(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, ghosts: readonly Candle[], mode: BarsPatternMode, color: string, opacity: number): void {
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.strokeStyle = color
  ctx.setLineDash([])
  if (mode === 'hl-bars' || mode === 'oc-bars') {
    ctx.lineWidth = 2
    for (const ghost of ghosts) {
      const x = frame.timeToX(ghost.time)
      const [from, to] = mode === 'hl-bars' ? [ghost.high, ghost.low] : [ghost.open, ghost.close]
      drawSegment(ctx, x, frame.priceToY(from), x, frame.priceToY(to))
    }
  } else {
    ctx.lineWidth = 2
    ctx.beginPath()
    ghosts.forEach((ghost, index) => {
      const x = frame.timeToX(ghost.time)
      const y = frame.priceToY(barsPatternLineValue(ghost, mode))
      if (index === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
  ctx.restore()
}

/** First candle opening at or after `time`. */
function firstAtOrAfter(candles: readonly Candle[], time: number): number {
  let low = 0
  let high = candles.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (candles[middle].time < time) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * The candles between a and b, copied to start one bar after the last
 * candle, shifted in price so the copy's first open sits on the last close.
 */
export function barsPatternGhosts(drawing: BarsPatternDrawing, candles: readonly Candle[], intervalMs: number): Candle[] {
  if (candles.length === 0 || !(intervalMs > 0)) return []
  const from = Math.min(drawing.a.time, drawing.b.time)
  const to = Math.max(drawing.a.time, drawing.b.time)
  const source = candles.slice(firstAtOrAfter(candles, from), firstAtOrAfter(candles, to + 1))
  if (source.length === 0) return []
  const last = candles[candles.length - 1]
  const bars = transformBars(source, drawing.mirrored === true, drawing.flipped === true)
  const shift = last.close - bars[0].open
  return bars.map((candle, index) => ({
    time: last.time + (index + 1) * intervalMs,
    open: candle.open + shift,
    high: candle.high + shift,
    low: candle.low + shift,
    close: candle.close + shift,
    volume: candle.volume,
  }))
}

/** A dashed box over the source bars; their copy continues the chart as ghost candles. */
export const barsPatternTool: DrawingToolModule<BarsPatternDrawing> = {
  kind: 'bars-pattern',
  label: 'Bars Pattern',
  icon: '<path d="M6.5 9.5V11.5M6.5 17.5V19.5M12.5 6.5V8.5M12.5 14.5V16.5M18.5 3.5V5.5M18.5 11.5V13.5"/><rect x="5.5" y="11.5" width="2" height="6"/><rect x="11.5" y="8.5" width="2" height="6"/><rect x="17.5" y="5.5" width="2" height="6"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'bars-pattern', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    // The source is a run of bars: a purely vertical drag picks none.
    return Math.abs(frame.timeToX(drawing.b.time) - frame.timeToX(drawing.a.time)) >= 4
  },

  render(ctx, frame, drawing, context) {
    const box = screenBox(frame, drawing.a, drawing.b)
    ctx.save()
    ctx.globalAlpha = drawing.lineOpacity * 0.6
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top)
    ctx.restore()
    const ghosts = barsPatternGhosts(drawing, context.candles, frame.ts.intervalMs)
    if (ghosts.length === 0) return
    const mode = drawing.mode ?? 'candles'
    if (mode === 'candles') drawGhostCandles(ctx, frame, ghosts, drawing.lineColor, drawing.lineOpacity * GHOST_OPACITY)
    else drawBarsMode(ctx, frame, ghosts, mode, drawing.lineColor, drawing.lineOpacity * GHOST_OPACITY)
    const end = ghosts[ghosts.length - 1]
    drawTag(ctx, `${ghosts.length} bars`, frame.timeToX(end.time), frame.priceToY(end.high) - 12, drawing.lineColor)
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

  // The source box picks it; so does the copy.
  hitTest(drawing, frame, x, y, data) {
    if (inBox(screenBox(frame, drawing.a, drawing.b), x, y, LINE_HIT_RADIUS)) return true
    const ghosts = data ? barsPatternGhosts(drawing, data.candles, frame.ts.intervalMs) : []
    return ghosts.length > 0 && inBox(candlesBox(frame, ghosts), x, y, LINE_HIT_RADIUS)
  },

  isPersisted(value) {
    return isPoint(value.a) && isPoint(value.b)
  },

  normalize(drawing) {
    return dropInvalidFields(drawing, { mode: oneOf(BARS_PATTERN_MODES.map((option) => option.value)), mirrored: isBoolean, flipped: isBoolean })
  },

  // The usual Bars pattern: Style and Visibility tabs only. Its colour is
  // the drawing's line colour (the id 'line' keeps older templates applying).
  settings: {
    style: [
      { type: 'fill', id: 'line', label: 'Color', fields: { color: 'lineColor', opacity: 'lineOpacity' } },
      { type: 'select', id: 'mode', label: 'Mode', value: 'mode', options: BARS_PATTERN_MODES, default: 'candles' },
      { type: 'checkbox', id: 'mirrored', label: 'Mirrored', value: 'mirrored' },
      { type: 'checkbox', id: 'flipped', label: 'Flipped', value: 'flipped' },
    ],
    coordinates: false,
  },
}
