// The chart types drawn from price profiles: Volume Footprint, Time Price Opportunity and Session Volume.
import type { Candle } from '../../core/types'
import { placeOf } from '../../core/candle-place'
import type { SurfaceFrame } from '../../surface/types'
import { drawCandles } from '../candles'
import { buildProfile, groupSessions, priceExtent, type Profile } from '../profile'
import type { SeriesModel } from '../series-model'
import { SMALL_FONT } from '../themes'
import { blend, ensureContrast, readableTextOn } from '../contrast'

export function drawFootprint(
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
  // The first of the smaller bars inside the first candle on screen: found by halving, not by walking from the start.
  let microIndex = placeOf(micro, candles[from].time)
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
  // The first of the smaller bars inside the first candle on screen: found by halving, not by walking from the start.
  let microIndex = placeOf(micro, candles[from].time)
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

interface HeldSession {
  to: number
  /** The session's last candle when it was read: a live bar is a new one each time it changes. */
  last: Candle
  lo: number
  hi: number
  rowCount: number
  mode: 'volume' | 'tpo'
  profile: Profile
}

/**
 * Each series' session profiles, by the session's first bar. A profile reads
 * every bar of its session, and the chart is painted again for every pointer
 * move: it is built once, and again only when the session grows, its live bar
 * changes, or the zoom gives it another number of rows. A series built again
 * (older bars loaded, a bar put right) is a new model, and starts empty.
 */
const heldSessions = new WeakMap<SeriesModel, Map<number, HeldSession>>()
/** More sessions than a long history has on screen over a session of use. */
const MOST_HELD_SESSIONS = 512

/** The profile of the candles `from`..`to`, or null when they span no price range. */
function sessionProfile(
  model: SeriesModel,
  from: number,
  to: number,
  mode: 'volume' | 'tpo',
  rowsFor: (lo: number, hi: number) => number,
): Profile | null {
  const candles = model.candles
  let sessions = heldSessions.get(model)
  if (!sessions) {
    sessions = new Map()
    heldSessions.set(model, sessions)
  }
  const held = sessions.get(from)
  const current = held && held.to === to && held.last === candles[to] && held.mode === mode ? held : null
  const { lo, hi } = current ?? priceExtent(candles, from, to)
  if (!(hi > lo)) return null
  const rowCount = rowsFor(lo, hi)
  if (current && current.rowCount === rowCount) return current.profile
  const profile = buildProfile(candles, from, to, lo, hi, rowCount, mode)
  if (sessions.size >= MOST_HELD_SESSIONS) sessions.clear()
  sessions.set(from, { to, last: candles[to], lo, hi, rowCount, mode, profile })
  return profile
}

function drawSessionProfiles(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
  mode: 'volume' | 'tpo',
): void {
  const candles = model.candles
  // Without buy and sell volume (a stock's bars) the rows are total volume, one colour; only bars with no
  // volume at all (forex) have nothing to profile.
  if (mode === 'volume' && !anyHasVolume(candles, from, to)) {
    drawCandles(ctx, candles, from, to, frame.ts, frame.priceScale, frame.colors)
    return
  }
  drawGhostCandles(ctx, candles, from, to, frame)
  for (const session of groupSessions(candles, from, to, frame.ts.intervalMs)) {
    const held = sessionProfile(model, session.from, session.to, mode, (lo, hi) => {
      const height = Math.abs(frame.priceToY(lo) - frame.priceToY(hi))
      return Math.max(8, Math.min(48, Math.floor(height / 6)))
    })
    if (!held) continue
    const profile = held
    if (profile.max <= 0) continue
    const left = frame.ts.indexToX(session.from)
    const right = frame.ts.indexToX(session.to + 1)
    const maxWidth = Math.min((right - left) * 0.82, 200)
    drawProfileRows(ctx, profile, frame, left, maxWidth, mode === 'tpo' ? 'blocks' : 'bars')
    drawPocLine(ctx, profile, frame, left, right)
  }
}

export function drawTpo(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  drawSessionProfiles(ctx, model, from, to, frame, 'tpo')
}

export function drawSessionVolume(
  ctx: CanvasRenderingContext2D,
  model: SeriesModel,
  from: number,
  to: number,
  frame: SurfaceFrame,
): void {
  drawSessionProfiles(ctx, model, from, to, frame, 'volume')
}
