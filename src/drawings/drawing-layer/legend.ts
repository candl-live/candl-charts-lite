// The OHLCV legend line and its change since the day began.
import { ensureContrast, fillTextWithHalo } from '../../chart/contrast'
import { formatCompact, formatPrice } from '../../chart/scales'
import { LEGEND_FONT } from '../../chart/themes'
import { UTC_CLOCK } from '../../chart/timezones'
import type { SurfaceFrame } from '../../surface/types'
import { roundedRect } from '../tools/shared'
import type { DrawingLayer } from './index'
import { type LegendPart, DAY_MS, changeText } from './model'

export function drawCandleLegend(layer: DrawingLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, index: number): void {
  const candles = layer.getCandles()
  const candle = candles[index]
  if (!candle) return
  const style = layer.legendStyle
  const settings = frame.settings
  const up = candle.close >= candle.open
  const value = ensureContrast(up ? frame.colors.up : frame.colors.down, frame.colors.bg)
  const tone = (change: number): string => ensureContrast(change >= 0 ? frame.colors.up : frame.colors.down, frame.colors.bg)
  // The status line (Chart settings > Status line): the bar's values, its
  // change, its volume and the change since the previous day's close.
  const parts: LegendPart[] = []
  if (settings.legendValues) {
    parts.push(
      { key: 'O', label: 'O', text: formatPrice(candle.open, layer.pricePrecision), color: value },
      { key: 'H', label: 'H', text: formatPrice(candle.high, layer.pricePrecision), color: value },
      { key: 'L', label: 'L', text: formatPrice(candle.low, layer.pricePrecision), color: value },
      { key: 'C', label: 'C', text: formatPrice(candle.close, layer.pricePrecision), color: value },
    )
  }
  if (settings.legendBarChange) {
    const base = index > 0 ? candles[index - 1].close : candle.open
    parts.push({ key: 'change', label: '', text: changeText(candle.close - base, base, layer.pricePrecision), color: tone(candle.close - base) })
  }
  if (style.volume && settings.legendVolume) parts.push({ key: 'Vol', label: 'Vol', text: formatCompact(candle.volume), color: value })
  if (settings.legendDayChange) {
    const day = layer.dayChange(frame)
    if (day) parts.push({ key: 'day', label: 'Day', text: changeText(day.change, day.base, layer.pricePrecision), color: tone(day.change) })
  }
  if (parts.length === 0) return
  const piece = (part: LegendPart): string => (part.label ? `${part.label} ${part.text}` : part.text)
  const line = (): string => parts.map(piece).join('   ')
  ctx.save()
  ctx.globalAlpha = 1
  ctx.font = LEGEND_FONT
  // On a narrow chart it would run under the market tag: parts make way,
  // the day's change and Vol first, then O, H and L; the close stays.
  const left = (style.left ?? layer.legendInset + 8) + (layer.legendTitleWidth > 0 ? layer.legendTitleWidth + 4 : 0)
  const room = frame.plotWidth - left - layer.legendReserve
  for (const key of ['day', 'Vol', 'O', 'H', 'L', 'change']) {
    if (parts.length <= 1 || ctx.measureText(line()).width <= room) break
    const at = parts.findIndex((part) => part.key === key)
    if (at >= 0) parts.splice(at, 1)
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const y = frame.plotTop + style.top
  if (settings.legendBackground) {
    // A see-through backdrop in the chart's colour, as the setting's opacity says.
    ctx.globalAlpha = settings.legendBackgroundOpacity
    ctx.fillStyle = frame.colors.bg
    roundedRect(ctx, left - 4, y - 10, ctx.measureText(line()).width + 8, 20, 4)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  // Straight on the chart: a halo in the chart's colour around the letters
  // keeps it readable over candles and lines. The candle colours are too
  // light to read as text on a white chart.
  let x = left
  for (const part of parts) {
    if (part.label && style.labelColor !== null) {
      // The letters in their own colour, the values in theirs.
      ctx.fillStyle = style.labelColor
      fillTextWithHalo(ctx, `${part.label} `, x, y, frame.colors.bg)
      x += ctx.measureText(`${part.label} `).width
      ctx.fillStyle = part.color
      fillTextWithHalo(ctx, part.text, x, y, frame.colors.bg)
      x += ctx.measureText(`${part.text}   `).width
    } else {
      ctx.fillStyle = part.color
      fillTextWithHalo(ctx, piece(part), x, y, frame.colors.bg)
      x += ctx.measureText(`${piece(part)}   `).width
    }
  }
  ctx.restore()
}

export function dayChange(layer: DrawingLayer, frame: SurfaceFrame): { change: number; base: number } | null {
  const candles = layer.getCandles()
  const last = candles[candles.length - 1]
  if (!last || candles.length < 2) return null
  let cached = layer.dayChangeCache
  if (!cached || cached.count !== candles.length || cached.last !== last.time) {
    let base: number | null = null
    if (frame.ts.intervalMs >= DAY_MS) base = candles[candles.length - 2].close
    else {
      const clock = frame.sessionClock ?? UTC_CLOCK
      const dayOf = (time: number): number => Math.floor((time + clock.offsetMs(time)) / DAY_MS)
      const today = dayOf(last.time)
      for (let i = candles.length - 2; i >= 0; i -= 1) {
        if (dayOf(candles[i].time) < today) {
          base = candles[i].close
          break
        }
      }
    }
    cached = { count: candles.length, last: last.time, base }
    layer.dayChangeCache = cached
  }
  return cached.base === null ? null : { change: last.close - cached.base, base: cached.base }
}
