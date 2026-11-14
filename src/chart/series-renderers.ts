import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { barBodyWidth, drawCandles, type CandleStyle } from './candles'
import { buildProfile, groupSessions, priceExtent, type Profile } from './profile'
import type { SeriesModel } from './series-model'
import { SMALL_FONT } from './themes'
import { blend, ensureContrast, readableTextOn } from './contrast'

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

function drawFootprint(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  const candles = model.candles
  const spacing = frame.ts.barSpacing()
  const micro = model.microBars.length > 0 ? model.microBars : null
  if (!micro || spacing < 3.5) {
    drawCandles(ctx, candles, from, to, frame.ts, frame.priceScale, frame.colors)
    return
  }
  if (spacing >= 72 && drawNumericFootprint(ctx, candles, from, to, frame, micro)) return

  const columnWidth = Math.max(2, Math.min(Math.floor(spacing) - 1, Math.round(spacing * 0.86)))
  let microIndex = 0
  while (microIndex < micro.length && micro[microIndex].time < candles[from].time) microIndex += 1
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const color = candle.close >= candle.open ? frame.colors.up : frame.colors.down
    const highY = frame.priceToY(candle.high)
    const lowY = frame.priceToY(candle.low)
    const height = Math.abs(lowY - highY)
    const centerX = frame.ts.centerX(i)
    const left = Math.round(centerX - columnWidth / 2)
    const nextRaw = i + 1 < candles.length ? candles[i + 1].time : candle.time + frame.ts.intervalMs
    const nextOpen = Number.isFinite(nextRaw) ? nextRaw : candle.time + frame.ts.intervalMs
    const microStart = microIndex
    while (microIndex < micro.length && micro[microIndex].time < nextOpen) microIndex += 1
    const microEnd = microIndex - 1

    if (microEnd >= microStart) {
      const rowCount = Math.max(1, Math.min(24, Math.floor(height / 5)))
      const profile = buildProfile(micro, microStart, microEnd, candle.low, candle.high, rowCount, 'volume')
      if (profile.max > 0 && profile.rowH > 0) {
        const gap = height > 50 ? 1 : 0
        for (let row = 0; row < rowCount; row += 1) {
          const volume = profile.rows[row]
          if (volume <= 0) continue
          const topY = frame.priceToY(candle.low + (row + 1) * profile.rowH)
          const bottomY = frame.priceToY(candle.low + row * profile.rowH)
          const y = Math.round(Math.min(topY, bottomY))
          const rowHeight = Math.max(1, Math.round(Math.abs(bottomY - topY)) - gap)
          ctx.fillStyle = profile.buyRows[row] >= profile.sellRows[row] ? frame.colors.up : frame.colors.down
          ctx.globalAlpha = 0.18 + 0.66 * (volume / profile.max)
          ctx.fillRect(left, y, columnWidth, rowHeight)
        }
        ctx.globalAlpha = 1
      }
    } else {
      drawCandles(ctx, candles, i, i, frame.ts, frame.priceScale, frame.colors)
      continue
    }

    const wickX = Math.round(centerX)
    ctx.globalAlpha = 0.92
    ctx.fillStyle = color
    ctx.fillRect(wickX, Math.round(highY), 1, Math.max(1, Math.round(lowY - highY)))
    const tick = Math.max(2, Math.round(columnWidth / 2))
    ctx.fillRect(wickX - tick, Math.round(frame.priceToY(candle.open)), tick, 1)
    ctx.fillRect(wickX, Math.round(frame.priceToY(candle.close)), tick, 1)
    ctx.globalAlpha = 1
  }
}

const FP_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

function fpNum(value: number): string {
  const absolute = Math.abs(value)
  if (absolute >= 1e9) return `${(value / 1e9).toFixed(2)}B`
  if (absolute >= 1e6) return `${(value / 1e6).toFixed(2)}M`
  if (absolute >= 1e3) return `${(value / 1e3).toFixed(2)}K`
  if (absolute >= 100) return value.toFixed(0)
  if (absolute >= 1) return value.toFixed(1)
  if (absolute > 0) return value.toFixed(2)
  return '0'
}

function fpDelta(value: number): string {
  return `${value > 0 ? '+' : ''}${fpNum(value)}`
}

function fpRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const actualRadius = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + actualRadius, y)
  ctx.arcTo(x + width, y, x + width, y + height, actualRadius)
  ctx.arcTo(x + width, y + height, x, y + height, actualRadius)
  ctx.arcTo(x, y + height, x, y, actualRadius)
  ctx.arcTo(x, y, x + width, y, actualRadius)
  ctx.closePath()
}

function fpCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  volume: number,
  maxCell: number,
  isPoc: boolean,
  frame: SurfaceFrame,
  font: string,
): void {
  const fraction = maxCell > 0 ? volume / maxCell : 0
  const alpha = isPoc ? 0.95 : fraction > 0 ? 0.1 + 0.5 * fraction : 0
  if (alpha > 0) {
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.fillRect(x, y, width, height)
  }
  ctx.globalAlpha = 1
  // The number's ink comes from the cell it sits on, so it reads on any fill.
  const behind = blend(color, frame.colors.bg, alpha)
  if (height >= 10 && volume > 0) {
    ctx.font = font
    ctx.fillStyle = isPoc ? readableTextOn(behind) : ensureContrast(frame.colors.text, behind)
    ctx.textAlign = 'center'
    ctx.fillText(fpNum(volume), x + width / 2, y + height / 2 + 0.5)
  }
}

function fpFooter(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  lowY: number,
  width: number,
  delta: number,
  total: number,
  frame: SurfaceFrame,
): void {
  const height = 30
  const x = Math.round(centerX - width / 2)
  const y = Math.round(lowY) + 7
  fpRoundRectPath(ctx, x, y, width, height, 5)
  ctx.globalAlpha = 0.96
  ctx.fillStyle = frame.colors.crosshairTagBg
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.lineWidth = 1
  ctx.strokeStyle = frame.colors.grid
  ctx.stroke()
  const paddingX = 9
  ctx.textBaseline = 'middle'
  ctx.font = SMALL_FONT
  ctx.textAlign = 'left'
  // The footer as drawn (96% over the chart) is what its text has to read on.
  const tag = blend(frame.colors.crosshairTagBg, frame.colors.bg, 0.96)
  ctx.fillStyle = ensureContrast(blend('#ffffff', tag, 0.55), tag)
  ctx.fillText('Delta', x + paddingX, y + 9)
  ctx.fillText('Total', x + paddingX, y + 21)
  ctx.font = `500 ${SMALL_FONT}`
  ctx.textAlign = 'right'
  ctx.fillStyle = ensureContrast(delta >= 0 ? frame.colors.up : frame.colors.down, tag)
  ctx.fillText(fpDelta(delta), x + width - paddingX, y + 9)
  ctx.fillStyle = frame.colors.crosshairTagText
  ctx.fillText(fpNum(total), x + width - paddingX, y + 21)
}

function drawNumericFootprint(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
  micro: Candle[],
): boolean {
  const spacing = frame.ts.barSpacing()
  const blockWidth = Math.min(spacing - 4, 240)
  const bodyWidth = Math.max(5, Math.min(18, Math.round(blockWidth * 0.12)))
  const columnWidth = Math.floor((blockWidth - bodyWidth - 8) / 2)
  if (columnWidth < 30) return false
  const cellFont = `9px ${FP_FAMILY}`
  ctx.save()
  let microIndex = 0
  while (microIndex < micro.length && micro[microIndex].time < candles[from].time) microIndex += 1
  for (let i = from; i <= to; i += 1) {
    const candle = candles[i]
    const centerX = frame.ts.centerX(i)
    const highY = frame.priceToY(candle.high)
    const lowY = frame.priceToY(candle.low)
    const nextRaw = i + 1 < candles.length ? candles[i + 1].time : candle.time + frame.ts.intervalMs
    const nextOpen = Number.isFinite(nextRaw) ? nextRaw : candle.time + frame.ts.intervalMs
    const microStart = microIndex
    while (microIndex < micro.length && micro[microIndex].time < nextOpen) microIndex += 1
    const microEnd = microIndex - 1
    if (microEnd < microStart) {
      drawCandles(ctx, candles, i, i, frame.ts, frame.priceScale, frame.colors)
      continue
    }
    const pixelRange = Math.abs(lowY - highY)
    const rowCount = Math.max(1, Math.min(46, Math.floor(pixelRange / 13)))
    const profile = buildProfile(micro, microStart, microEnd, candle.low, candle.high, rowCount, 'volume')
    if (profile.rowH <= 0 || profile.max <= 0) {
      drawCandles(ctx, candles, i, i, frame.ts, frame.priceScale, frame.colors)
      continue
    }
    let maxCell = 0
    let pocRow = -1
    let pocValue = 0
    for (let row = 0; row < rowCount; row += 1) {
      maxCell = Math.max(maxCell, profile.buyRows[row], profile.sellRows[row])
      if (profile.rows[row] > pocValue) {
        pocValue = profile.rows[row]
        pocRow = row
      }
    }
    const leftX = Math.round(centerX - bodyWidth / 2 - 5 - columnWidth)
    const rightX = Math.round(centerX + bodyWidth / 2 + 5)
    for (let row = 0; row < rowCount; row += 1) {
      const topY = frame.priceToY(candle.low + (row + 1) * profile.rowH)
      const bottomY = frame.priceToY(candle.low + row * profile.rowH)
      const y = Math.round(Math.min(topY, bottomY))
      const rowHeight = Math.max(1, Math.round(Math.abs(bottomY - topY)) - 1)
      fpCell(ctx, leftX, y, columnWidth, rowHeight, frame.colors.down, profile.sellRows[row], maxCell, row === pocRow, frame, cellFont)
      fpCell(ctx, rightX, y, columnWidth, rowHeight, frame.colors.up, profile.buyRows[row], maxCell, row === pocRow, frame, cellFont)
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = candle.close >= candle.open ? frame.colors.up : frame.colors.down
    ctx.fillRect(Math.round(centerX), Math.round(highY), 1, Math.max(1, Math.round(lowY - highY)))
    const openY = frame.priceToY(candle.open)
    const closeY = frame.priceToY(candle.close)
    ctx.fillRect(
      Math.round(centerX - bodyWidth / 2),
      Math.round(Math.min(openY, closeY)),
      bodyWidth,
      Math.max(1, Math.round(Math.abs(closeY - openY))),
    )
    fpFooter(ctx, centerX, lowY, Math.min(blockWidth, 152), profile.buyTotal - profile.sellTotal, profile.total, frame)
  }
  ctx.restore()
  return true
}

function drawPocLine(
  ctx: CanvasRenderingContext2D,
  profile: Profile,
  frame: SurfaceFrame,
  left: number,
  right: number,
): void {
  if (profile.pocIndex < 0) return
  const price = profile.pLo + (profile.pocIndex + 0.5) * profile.rowH
  const y = Math.round(frame.priceToY(price)) + 0.5
  ctx.save()
  ctx.globalAlpha = 0.9
  ctx.strokeStyle = frame.colors.accent
  ctx.lineWidth = 1
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  ctx.moveTo(left, y)
  ctx.lineTo(right, y)
  ctx.stroke()
  ctx.restore()
}

function drawProfileRows(
  ctx: CanvasRenderingContext2D,
  profile: Profile,
  frame: SurfaceFrame,
  left: number,
  maxWidth: number,
  mode: 'bars' | 'blocks',
): void {
  const { rows, buyRows, rowH, pLo, max, pocIndex, vaLow, vaHigh, hasSides } = profile
  if (!(max > 0) || !(rowH > 0)) return
  const cell = mode === 'blocks' ? Math.max(3, Math.min(8, maxWidth / max)) : 0
  const split = mode === 'bars' && hasSides
  for (let row = 0; row < rows.length; row += 1) {
    const volume = rows[row]
    if (volume <= 0) continue
    const topY = frame.priceToY(pLo + (row + 1) * rowH)
    const bottomY = frame.priceToY(pLo + row * rowH)
    const y = Math.round(Math.min(topY, bottomY))
    const rowHeight = Math.max(1, Math.round(Math.abs(bottomY - topY)) - 1)
    const inValueArea = row >= vaLow && row <= vaHigh
    ctx.globalAlpha = row === pocIndex ? 0.92 : inValueArea ? 0.66 : 0.34
    if (mode === 'blocks') {
      ctx.fillStyle = frame.colors.accent
      const cells = Math.max(1, Math.min(Math.round(volume), Math.floor(maxWidth / cell)))
      for (let column = 0; column < cells; column += 1) {
        ctx.fillRect(Math.round(left + column * cell), y, Math.max(1, Math.round(cell) - 1), rowHeight)
      }
    } else if (split) {
      const width = (volume / max) * maxWidth
      const buyWidth = Math.round((buyRows[row] / volume) * width)
      const x = Math.round(left)
      ctx.fillStyle = frame.colors.up
      ctx.fillRect(x, y, Math.max(1, buyWidth), rowHeight)
      ctx.fillStyle = frame.colors.down
      ctx.fillRect(x + buyWidth, y, Math.max(1, Math.round(width) - buyWidth), rowHeight)
    } else {
      ctx.fillStyle = frame.colors.accent
      ctx.fillRect(Math.round(left), y, Math.max(1, Math.round((volume / max) * maxWidth)), rowHeight)
    }
  }
  ctx.globalAlpha = 1
}

function anyHasVolume(candles: Candle[], from: number, to: number): boolean {
  for (let i = from; i <= to; i += 1) {
    if (candles[i].volume > 0) return true
  }
  return false
}

function drawGhostCandles(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  ctx.save()
  ctx.globalAlpha = 0.42
  drawCandles(ctx, candles, from, to, frame.ts, frame.priceScale, frame.colors)
  ctx.restore()
}

function drawSessionProfiles(
  ctx: CanvasRenderingContext2D,
  candles: Candle[],
  from: number,
  to: number,
  frame: SurfaceFrame,
  mode: 'volume' | 'tpo',
): void {
  // Without buy and sell volume (a stock's bars) the rows are total volume, one colour; only bars with no
  // volume at all (forex) have nothing to profile.
  if (mode === 'volume' && !anyHasVolume(candles, from, to)) {
    drawCandles(ctx, candles, from, to, frame.ts, frame.priceScale, frame.colors)
    return
  }
  drawGhostCandles(ctx, candles, from, to, frame)
  for (const session of groupSessions(candles, from, to, frame.ts.intervalMs)) {
    const { lo, hi } = priceExtent(candles, session.from, session.to)
    if (!(hi > lo)) continue
    const height = Math.abs(frame.priceToY(lo) - frame.priceToY(hi))
    const rowCount = Math.max(8, Math.min(48, Math.floor(height / 6)))
    const profile = buildProfile(candles, session.from, session.to, lo, hi, rowCount, mode)
    if (profile.max <= 0) continue
    const left = frame.ts.indexToX(session.from)
    const right = frame.ts.indexToX(session.to + 1)
    const maxWidth = Math.min((right - left) * 0.82, 200)
    drawProfileRows(ctx, profile, frame, left, maxWidth, mode === 'tpo' ? 'blocks' : 'bars')
    drawPocLine(ctx, profile, frame, left, right)
  }
}

function drawTpo(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  drawSessionProfiles(ctx, model.candles, from, to, frame, 'tpo')
}

function drawSessionVolume(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  drawSessionProfiles(ctx, model.candles, from, to, frame, 'volume')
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
