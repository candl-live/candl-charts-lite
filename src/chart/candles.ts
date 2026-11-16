/**
 * Candle renderer: the candlestick path and its helpers (wick-centred drawing),
 * kept apart from the profile and indicator code.
 */
import type { Candle } from '../core/types'
import type { ChartColors } from './themes'
import type { PriceScale, TimeScaleView } from './scales'

/** Width of a candle body for the given bar spacing, >= 1px. */
export function barBodyWidth(spacing: number): number {
  const byGap = Math.floor(spacing) - 1
  return Math.max(1, Math.min(Math.floor(spacing * 0.8), byGap > 0 ? byGap : 1))
}

/** Round a body width DOWN to odd so a 1px wick sits on the exact centre column. */
function oddBodyWidth(w: number): number {
  return w % 2 === 0 ? Math.max(1, w - 1) : w
}

/** How candles are drawn (Chart settings > Symbol): which parts, in which
 *  colours, and whether a bar is up against its open or the previous close. */
export interface CandleStyle {
  body: boolean
  borders: boolean
  wick: boolean
  borderUp: string
  borderDown: string
  wickUp: string
  wickDown: string
  byPrevClose: boolean
}

/** The rectangles waiting to be filled, by colour: x, y, width, height, one after the other. */
type Fills = Map<string, number[]>

// A canvas takes a run of rectangles in one colour in its stride; changing the
// colour between every two is what costs. So a pass collects its candles'
// parts by colour, the wicks, the bodies and the borders apart, and fills
// each colour's in one run: the wicks first, the bodies over them, the borders
// over those, as each candle on its own is drawn.
const wickFills: Fills = new Map()
const bodyFills: Fills = new Map()
const borderFills: Fills = new Map()
/** An indicator's bar colours can be many: past this the lists start over. */
const MOST_COLOURS = 64

function put(fills: Fills, colour: string, x: number, y: number, w: number, h: number): void {
  let list = fills.get(colour)
  if (!list) {
    list = []
    fills.set(colour, list)
  }
  list.push(x, y, w, h)
}

function fill(ctx: CanvasRenderingContext2D, fills: Fills): void {
  for (const [colour, list] of fills) {
    if (list.length === 0) continue
    ctx.fillStyle = colour
    for (let i = 0; i < list.length; i += 4) ctx.fillRect(list[i], list[i + 1], list[i + 2], list[i + 3])
    list.length = 0
  }
  if (fills.size > MOST_COLOURS) fills.clear()
}

export function drawCandles(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  ts: TimeScaleView,
  scale: PriceScale,
  colors: ChartColors,
  /** Per-bar override (an indicator's barcolor); null keeps the up/down color. */
  colorAt?: (index: number) => string | null,
  /** Unset: bodies and wicks in the up and down colours, the default. */
  style?: CandleStyle,
): void {
  const spacing = ts.barSpacing()
  const bodyW = oddBodyWidth(barBodyWidth(spacing))
  for (let i = from; i <= to; i++) {
    const c = candles[i]
    const reference = style?.byPrevClose ? (i > 0 ? candles[i - 1].close : c.open) : c.open
    const up = c.close >= reference
    const override = colorAt?.(i) ?? null
    const color = override ?? (up ? colors.up : colors.down)
    const xc = ts.centerX(i)
    const bx = Math.round(xc - bodyW / 2) // body left edge
    const wx = bx + ((bodyW - 1) >> 1) // wick: dead-centre column of the body
    const yH = Math.round(scale.priceToY(c.high))
    const yL = Math.round(scale.priceToY(c.low))
    const yO = Math.round(scale.priceToY(c.open))
    const yC = Math.round(scale.priceToY(c.close))
    const top = Math.min(yO, yC)
    const bodyH = Math.max(1, Math.abs(yC - yO))
    if (!style) {
      put(wickFills, color, wx, yH, 1, Math.max(1, yL - yH))
      // fill only — stroking the body with its own fill colour was a redundant
      // second pass per candle (and widened bodies by 1px)
      put(bodyFills, color, bx, top, bodyW, bodyH)
      continue
    }
    if (style.wick) {
      // Above and below the body only: with the body off, no wick runs through it.
      const wick = override ?? (up ? style.wickUp : style.wickDown)
      if (top > yH) put(wickFills, wick, wx, yH, 1, top - yH)
      if (yL > top + bodyH) put(wickFills, wick, wx, top + bodyH, 1, yL - top - bodyH)
    }
    if (style.body) put(bodyFills, color, bx, top, bodyW, bodyH)
    const border = override ?? (up ? style.borderUp : style.borderDown)
    if (style.borders && (!style.body || border !== color)) {
      if (bodyW >= 3 && bodyH >= 3) {
        put(borderFills, border, bx, top, bodyW, 1)
        put(borderFills, border, bx, top + bodyH - 1, bodyW, 1)
        put(borderFills, border, bx, top, 1, bodyH)
        put(borderFills, border, bx + bodyW - 1, top, 1, bodyH)
      } else put(borderFills, border, bx, top, bodyW, bodyH)
    }
  }
  fill(ctx, wickFills)
  fill(ctx, bodyFills)
  fill(ctx, borderFills)
}
