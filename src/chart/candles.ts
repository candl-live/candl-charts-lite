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
      ctx.fillStyle = color
      ctx.fillRect(wx, yH, 1, Math.max(1, yL - yH))
      // fill only — stroking the body with its own fill colour was a redundant
      // second pass per candle (and widened bodies by 1px)
      ctx.fillRect(bx, top, bodyW, bodyH)
      continue
    }
    if (style.wick) {
      // Above and below the body only: with the body off, no wick runs through it.
      ctx.fillStyle = override ?? (up ? style.wickUp : style.wickDown)
      if (top > yH) ctx.fillRect(wx, yH, 1, top - yH)
      if (yL > top + bodyH) ctx.fillRect(wx, top + bodyH, 1, yL - top - bodyH)
    }
    if (style.body) {
      ctx.fillStyle = color
      ctx.fillRect(bx, top, bodyW, bodyH)
    }
    const border = override ?? (up ? style.borderUp : style.borderDown)
    if (style.borders && (!style.body || border !== color)) {
      ctx.fillStyle = border
      if (bodyW >= 3 && bodyH >= 3) {
        ctx.fillRect(bx, top, bodyW, 1)
        ctx.fillRect(bx, top + bodyH - 1, bodyW, 1)
        ctx.fillRect(bx, top, 1, bodyH)
        ctx.fillRect(bx + bodyW - 1, top, 1, bodyH)
      } else ctx.fillRect(bx, top, bodyW, bodyH)
    }
  }
}
