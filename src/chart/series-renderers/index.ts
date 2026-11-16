import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import { barBodyWidth, drawCandles, type CandleStyle } from '../candles'
import type { SeriesModel } from '../series-model'
import { drawFootprint, drawSessionVolume, drawTpo } from './profiles'

export function drawSeries(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
  /** Per-bar candle color from an indicator (barcolor); plain candles only. */
  colorAt?: (index: number) => string | null,
  /** The Baseline chart's base level, 0 (bottom of the range shown) to 1 (top). */
  baselineLevel = 0.5,
): void {
  switch (model.type) {
    case 'candles':
      drawCandles(ctx, model.candles, from, to, frame.ts, frame.priceScale, frame.colors, colorAt, candleStyle(frame))
      return
    case 'heikin':
      drawCandles(ctx, model.candles, from, to, frame.ts, frame.priceScale, frame.colors, undefined, candleStyle(frame))
      return
    case 'volcandles':
      drawVolumeCandles(ctx, model.candles, from, to, frame)
      return
    case 'hollow':
      drawHollowCandles(ctx, model.candles, from, to, frame)
      return
    case 'bars':
      drawBars(ctx, model.candles, from, to, frame, true, true)
      return
    case 'hlcbars':
      drawBars(ctx, model.candles, from, to, frame, false, true)
      return
    case 'highlow':
      drawBars(ctx, model.candles, from, to, frame, false, false)
      return
    case 'line':
      drawLine(ctx, model.candles, from, to, frame, false, false)
      return
    case 'linemarkers':
      drawLine(ctx, model.candles, from, to, frame, true, false)
      return
    case 'step':
      drawLine(ctx, model.candles, from, to, frame, false, true)
      return
    case 'area':
      drawArea(ctx, model.candles, from, to, frame)
      return
    case 'hlcarea':
      drawHlcArea(ctx, model.candles, from, to, frame)
      return
    case 'baseline':
      drawBaseline(ctx, model.candles, from, to, frame, baselineLevel)
      return
    case 'columns':
      drawColumns(ctx, model.candles, from, to, frame)
      return
    case 'renko':
    case 'linebreak':
      drawBodies(ctx, model.candles, from, to, frame)
      return
    case 'range':
      drawCandles(ctx, model.candles, from, to, frame.ts, frame.priceScale, frame.colors, undefined, candleStyle(frame))
      return
    case 'kagi':
      drawKagi(ctx, model, from, to, frame)
      return
    case 'pnf':
      drawPointFigure(ctx, model, from, to, frame)
      return
    case 'footprint':
      drawFootprint(ctx, model, from, to, frame)
      return
    case 'tpo':
      drawTpo(ctx, model, from, to, frame)
      return
    case 'sessionvol':
      drawSessionVolume(ctx, model, from, to, frame)
      return
  }
}

/** The settings' candles: which parts are drawn, and their colours. */
export function candleStyle(frame: SurfaceFrame): CandleStyle {
  const s = frame.settings
  return {
    body: s.candleBody,
    borders: s.candleBorders,
    wick: s.candleWick,
    borderUp: s.borderUpColor ?? frame.colors.up,
    borderDown: s.borderDownColor ?? frame.colors.down,
    wickUp: s.wickUpColor ?? frame.colors.up,
    wickDown: s.wickDownColor ?? frame.colors.down,
    byPrevClose: s.colorBarsOnPrevClose,
  }
}

/** Whether bar `i` is up: its close against its open, or the previous close (a chart setting). */
function isUp(candles: Candle[], i: number, frame: SurfaceFrame): boolean {
  const candle = candles[i]
  const reference = frame.settings.colorBarsOnPrevClose ? (i > 0 ? candles[i - 1].close : candle.open) : candle.open
  return candle.close >= reference
}

function drawVolumeCandles(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  let maxVolume = 0
  for (let i = from; i <= to; i += 1) maxVolume = Math.max(maxVolume, candles[i].volume)
  const slot = Math.max(1, frame.ts.barSpacing())
  const style = candleStyle(frame)
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const ratio = maxVolume > 0 ? candle.volume / maxVolume : 0.5
    const bodyWidth = odd(Math.max(1, Math.min(slot - 1, Math.round(slot * (0.28 + 0.68 * Math.sqrt(ratio))))))
    const center = frame.ts.centerX(i)
    const left = Math.round(center - bodyWidth / 2)
    const wickX = left + ((bodyWidth - 1) >> 1)
    const up = isUp(candles, i, frame)
    const yHigh = Math.round(frame.priceToY(candle.high))
    const yLow = Math.round(frame.priceToY(candle.low))
    const yOpen = Math.round(frame.priceToY(candle.open))
    const yClose = Math.round(frame.priceToY(candle.close))
    const top = Math.min(yOpen, yClose)
    const height = Math.max(1, Math.abs(yClose - yOpen))
    if (style.wick) {
      ctx.fillStyle = up ? style.wickUp : style.wickDown
      ctx.fillRect(wickX, yHigh, 1, Math.max(1, yLow - yHigh))
    }
    if (style.body) {
      ctx.fillStyle = up ? frame.colors.up : frame.colors.down
      ctx.fillRect(left, top, bodyWidth, height)
    }
    if (style.borders) strokeBody(ctx, left, top, bodyWidth, height, up ? style.borderUp : style.borderDown, style.body && (up ? style.borderUp === frame.colors.up : style.borderDown === frame.colors.down))
  }
}

function drawHollowCandles(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  const width = odd(barBodyWidth(frame.ts.barSpacing()))
  const background = frame.colors.bg
  const style = candleStyle(frame)
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const previousClose = i > 0 ? candles[i - 1].close : candle.open
    const up = candle.close >= previousClose
    const color = up ? frame.colors.up : frame.colors.down
    const hollow = candle.close >= candle.open
    const center = frame.ts.centerX(i)
    const left = Math.round(center - width / 2)
    const wickX = left + ((width - 1) >> 1)
    const yHigh = Math.round(frame.priceToY(candle.high))
    const yLow = Math.round(frame.priceToY(candle.low))
    const yOpen = Math.round(frame.priceToY(candle.open))
    const yClose = Math.round(frame.priceToY(candle.close))
    const top = Math.min(yOpen, yClose)
    const height = Math.max(1, Math.abs(yClose - yOpen))
    if (style.wick) {
      ctx.fillStyle = up ? style.wickUp : style.wickDown
      ctx.fillRect(wickX, yHigh, 1, Math.max(1, yLow - yHigh))
    }
    const border = style.borders ? (up ? style.borderUp : style.borderDown) : color
    if (hollow && width >= 3 && height >= 3) {
      if (style.borders || style.body) strokeBody(ctx, left, top, width, height, border, false)
      ctx.fillStyle = background
      ctx.fillRect(left + 1, top + 1, width - 2, height - 2)
    } else if (style.body) {
      ctx.fillStyle = color
      ctx.fillRect(left, top, width, height)
      if (style.borders && border !== color) strokeBody(ctx, left, top, width, height, border, false)
    } else if (style.borders) strokeBody(ctx, left, top, width, height, border, false)
  }
}

/** A body's 1px border inside its edges; `same`: it matches the fill, nothing to draw. */
function strokeBody(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, color: string, same: boolean): void {
  if (same) return
  ctx.fillStyle = color
  if (width < 3 || height < 3) {
    ctx.fillRect(left, top, width, height)
    return
  }
  ctx.fillRect(left, top, width, 1)
  ctx.fillRect(left, top + height - 1, width, 1)
  ctx.fillRect(left, top, 1, height)
  ctx.fillRect(left + width - 1, top, 1, height)
}

function drawBars(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
  showOpen: boolean,
  showClose: boolean,
): void {
  const tick = Math.max(2, Math.min(6, Math.floor(frame.ts.barSpacing() * 0.35)))
  // Thin bars are a pixel wide; otherwise two, where the bars have room.
  const thick = !frame.settings.thinBars && frame.ts.barSpacing() >= 4
  ctx.lineWidth = thick ? 2 : 1
  const half = thick ? 0 : 0.5
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const center = Math.round(frame.ts.centerX(i)) + half
    const color = isUp(candles, i, frame) ? frame.colors.up : frame.colors.down
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(center, Math.round(frame.priceToY(candle.high)) + half)
    ctx.lineTo(center, Math.round(frame.priceToY(candle.low)) + half)
    if (showOpen) {
      const yOpen = Math.round(frame.priceToY(candle.open)) + half
      ctx.moveTo(center - tick, yOpen)
      ctx.lineTo(center, yOpen)
    }
    if (showClose) {
      const yClose = Math.round(frame.priceToY(candle.close)) + half
      ctx.moveTo(center, yClose)
      ctx.lineTo(center + tick, yClose)
    }
    ctx.stroke()
  }
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
  markers: boolean,
  stepped: boolean,
): void {
  if (to < from) return
  ctx.strokeStyle = frame.colors.accent
  ctx.lineWidth = frame.settings.lineWidth
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let previousY = 0
  for (let i = from; i <= to; i += 1) {
    const x = frame.ts.centerX(i)
    const y = frame.priceToY(candles[i].close)
    if (i === from) ctx.moveTo(x, y)
    else if (stepped) {
      ctx.lineTo(x, previousY)
      ctx.lineTo(x, y)
    } else ctx.lineTo(x, y)
    previousY = y
  }
  ctx.stroke()
  if (!markers) return
  const radius = Math.max(1.5, Math.min(3, frame.ts.barSpacing() * 0.14))
  ctx.fillStyle = frame.colors.bg
  ctx.strokeStyle = frame.colors.accent
  ctx.lineWidth = 1.5
  for (let i = from; i <= to; i += 1) {
    ctx.beginPath()
    ctx.arc(frame.ts.centerX(i), frame.priceToY(candles[i].close), radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

function drawArea(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  if (to < from) return
  const firstX = frame.ts.centerX(from)
  const lastX = frame.ts.centerX(to)
  const bottom = frame.plotTop + frame.plotHeight
  const gradient = ctx.createLinearGradient(0, frame.plotTop, 0, bottom)
  gradient.addColorStop(0, frame.settings.areaTopColor ?? withAlpha(frame.colors.accent, 0.38))
  gradient.addColorStop(1, frame.settings.areaBottomColor ?? withAlpha(frame.colors.accent, 0.02))
  ctx.beginPath()
  ctx.moveTo(firstX, bottom)
  for (let i = from; i <= to; i += 1) ctx.lineTo(frame.ts.centerX(i), frame.priceToY(candles[i].close))
  ctx.lineTo(lastX, bottom)
  ctx.closePath()
  ctx.fillStyle = gradient
  ctx.fill()
  drawLine(ctx, candles, from, to, frame, false, false)
}

function drawHlcArea(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  if (to < from) return
  ctx.beginPath()
  for (let i = from; i <= to; i += 1) {
    const x = frame.ts.centerX(i)
    const y = frame.priceToY(candles[i].high)
    if (i === from) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  for (let i = to; i >= from; i -= 1) ctx.lineTo(frame.ts.centerX(i), frame.priceToY(candles[i].low))
  ctx.closePath()
  ctx.fillStyle = frame.settings.areaTopColor ?? withAlpha(frame.colors.accent, 0.18)
  ctx.fill()
  ctx.strokeStyle = withAlpha(frame.colors.accent, 0.55)
  ctx.lineWidth = 1
  ctx.stroke()
  drawLine(ctx, candles, from, to, frame, false, false)
}

/** Above the base level green, below it red. The level sits at a fixed height
 *  of the price range shown (half way up by default, a chart setting), so it
 *  doesn't jump with the first bar on screen as the chart pans. */
function drawBaseline(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
  level: number,
): void {
  if (to < from) return
  const yBase = frame.plotTop + frame.plotHeight * (1 - Math.max(0, Math.min(1, level)))
  const baseline = frame.yToPrice(yBase)
  const firstX = frame.ts.centerX(from)
  const lastX = frame.ts.centerX(to)
  ctx.beginPath()
  ctx.moveTo(firstX, yBase)
  for (let i = from; i <= to; i += 1) ctx.lineTo(frame.ts.centerX(i), frame.priceToY(candles[i].close))
  ctx.lineTo(lastX, yBase)
  ctx.closePath()
  const s = frame.settings
  const topLine = s.baselineTopLine ?? frame.colors.up
  const bottomLine = s.baselineBottomLine ?? frame.colors.down
  ctx.save()
  ctx.clip()
  // Each side's fill fades from its first colour by the line to its second by the base.
  const above = ctx.createLinearGradient(0, frame.plotTop, 0, yBase)
  above.addColorStop(0, s.baselineTopFill1 ?? withAlpha(topLine, 0.23))
  above.addColorStop(1, s.baselineTopFill2 ?? withAlpha(topLine, 0.23))
  ctx.fillStyle = above
  ctx.fillRect(0, frame.plotTop, frame.plotWidth, yBase - frame.plotTop)
  const below = ctx.createLinearGradient(0, yBase, 0, frame.plotTop + frame.plotHeight)
  below.addColorStop(0, s.baselineBottomFill1 ?? withAlpha(bottomLine, 0.23))
  below.addColorStop(1, s.baselineBottomFill2 ?? withAlpha(bottomLine, 0.23))
  ctx.fillStyle = below
  ctx.fillRect(0, yBase, frame.plotWidth, frame.plotTop + frame.plotHeight - yBase)
  ctx.restore()
  ctx.strokeStyle = withAlpha(frame.colors.mutedText, 0.45)
  ctx.setLineDash([3, 4])
  ctx.beginPath()
  ctx.moveTo(firstX, Math.round(yBase) + 0.5)
  ctx.lineTo(lastX, Math.round(yBase) + 0.5)
  ctx.stroke()
  ctx.setLineDash([])
  for (let i = from + 1; i <= to; i += 1) {
    ctx.strokeStyle = candles[i].close >= baseline ? topLine : bottomLine
    ctx.lineWidth = frame.settings.lineWidth
    ctx.beginPath()
    ctx.moveTo(frame.ts.centerX(i - 1), frame.priceToY(candles[i - 1].close))
    ctx.lineTo(frame.ts.centerX(i), frame.priceToY(candles[i].close))
    ctx.stroke()
  }
}

function drawColumns(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  let baseline = Infinity
  for (let i = from; i <= to; i += 1) baseline = Math.min(baseline, candles[i].close)
  const yBase = frame.priceToY(baseline)
  const width = Math.max(1, Math.min(14, Math.floor(frame.ts.barSpacing() * 0.72)))
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const y = frame.priceToY(candle.close)
    ctx.fillStyle = isUp(candles, i, frame) ? frame.colors.up : frame.colors.down
    ctx.fillRect(Math.round(frame.ts.centerX(i) - width / 2), Math.min(y, yBase), width, Math.max(1, Math.abs(yBase - y)))
  }
}

function drawBodies(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  const width = Math.max(1, Math.min(24, Math.floor(frame.ts.barSpacing() * 0.86)))
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const yOpen = frame.priceToY(candle.open)
    const yClose = frame.priceToY(candle.close)
    const up = candle.close >= candle.open
    ctx.fillStyle = withAlpha(up ? frame.colors.up : frame.colors.down, 0.82)
    ctx.strokeStyle = up ? frame.colors.up : frame.colors.down
    ctx.lineWidth = 1
    const x = Math.round(frame.ts.centerX(i) - width / 2)
    const y = Math.min(yOpen, yClose)
    const height = Math.max(1, Math.abs(yClose - yOpen))
    ctx.fillRect(x, y, width, height)
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, width - 1), Math.max(0, height - 1))
  }
}

function drawKagi(ctx: CanvasRenderingContext2D, model: SeriesModel, from: number, to: number, frame: SurfaceFrame): void {
  const points = model.kagi
  if (points.length < 2 || to < from) return
  const start = Math.max(1, from)
  const end = Math.min(to, points.length - 1)
  for (let i = start; i <= end; i += 1) {
    const previous = points[i - 1]
    const current = points[i]
    const x0 = frame.ts.centerX(i - 1)
    const x1 = frame.ts.centerX(i)
    const y0 = frame.priceToY(previous.price)
    const y1 = frame.priceToY(current.price)
    ctx.strokeStyle = current.direction === 'up' ? frame.colors.up : frame.colors.down
    ctx.lineWidth = current.strong ? 3 : 1.4
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }
}

function drawPointFigure(ctx: CanvasRenderingContext2D, model: SeriesModel, from: number, to: number, frame: SurfaceFrame): void {
  const columns = model.pointFigure
  const spacing = frame.ts.barSpacing()
  const half = Math.max(2, Math.min(7, spacing * 0.34))
  ctx.lineWidth = Math.max(1, Math.min(2, spacing * 0.08))
  for (let i = from; i <= to; i += 1) {
    const column = columns[i]
    if (!column) continue
    const x = frame.ts.centerX(i)
    const boxes = Math.max(1, Math.round((column.high - column.low) / column.boxSize))
    ctx.strokeStyle = column.direction === 'up' ? frame.colors.up : frame.colors.down
    for (let box = 0; box <= boxes; box += 1) {
      const price = column.low + box * column.boxSize
      const y = frame.priceToY(price)
      if (spacing < 4) {
        ctx.fillStyle = ctx.strokeStyle
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1)
      } else if (column.direction === 'up') {
        ctx.beginPath()
        ctx.moveTo(x - half, y - half)
        ctx.lineTo(x + half, y + half)
        ctx.moveTo(x + half, y - half)
        ctx.lineTo(x - half, y + half)
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(x, y, half, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }
}


function odd(value: number): number {
  return value % 2 === 0 ? Math.max(1, value - 1) : value
}

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    const expanded = color.length === 4
      ? color.slice(1).split('').map((part) => part + part).join('')
      : color.slice(1)
    const red = Number.parseInt(expanded.slice(0, 2), 16)
    const green = Number.parseInt(expanded.slice(2, 4), 16)
    const blue = Number.parseInt(expanded.slice(4, 6), 16)
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`
  }
  return color
}
