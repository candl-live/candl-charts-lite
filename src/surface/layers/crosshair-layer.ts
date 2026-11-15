import { ensureContrast, fillTextWithHalo } from '../../chart/contrast'
import { formatCompact, formatFullTime, formatIndexed, formatPercentChange, formatPrice } from '../../chart/scales'
import { LEGEND_FONT, dashPattern, scaleFont, tagHeight } from '../../chart/themes'
import type { Candle } from '../../core/types'
import type { Layer, SurfaceFrame } from '../types'

const DAY_MS = 86_400_000
/** The legend's middle, below the price chart's top, and its left edge. */
const LEGEND_TOP = 18
const LEGEND_LEFT = 8

/** One value in the legend: its letters (none for a change) and its text. */
interface LegendPart {
  key: string
  label: string
  text: string
  color: string
}

export interface CrosshairLayerOptions {
  getCandles: () => readonly Candle[]
  /** An indicator pane under canvas y: its bounds and the value at y on its scale. */
  paneAt?: (y: number) => { top: number; bottom: number; value: string } | null
  /** The bar under the crosshair changed (null: none): indicators read it too. */
  onHoverIndexChange?: (index: number | null) => void
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

/** The bar slot under x: its open time and centre (past the ends too). */
function slotAt(frame: SurfaceFrame, x: number): { time: number; x: number } {
  const ts = frame.ts
  const index = Math.round(ts.xToIndex(x) - 0.5)
  const last = ts.count - 1
  let time = ts.indexToTime(index)
  if (ts.count > 0 && (index < 0 || index > last)) {
    const edge = new Date(ts.indexToTime(index < 0 ? 0 : last))
    const monthly = ts.intervalMs >= 27 * DAY_MS && edge.getUTCDate() === 1
      && edge.getUTCHours() === 0 && edge.getUTCMinutes() === 0
    if (monthly) time = Date.UTC(edge.getUTCFullYear(), edge.getUTCMonth() + (index < 0 ? index : index - last), 1)
  }
  return { time, x: ts.centerX(index) }
}

/** "+0.40 (+0.09%)", "−12.50 (−1.20%)". */
function changeText(change: number, base: number, precision: number): string {
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  const percent = base !== 0 ? Math.abs(change / base) * 100 : 0
  return `${sign}${formatPrice(Math.abs(change), precision)} (${sign}${percent.toFixed(2)}%)`
}

/**
 * The crosshair (its lines, and its price and time tags on the axes) and the
 * legend at the price chart's top left: the market's title, then the open,
 * high, low and close, the change and the volume of the bar under the
 * crosshair (the latest bar while the pointer is away).
 */
export class CrosshairLayer implements Layer {
  private pointer: { x: number; y: number } | null = null
  private hoverIndex: number | null = null
  private precision = 2
  private title = ''
  private repaint: (() => void) | null = null

  constructor(private readonly options: CrosshairLayerOptions) {}

  onNeedsPaint(callback: () => void): void {
    this.repaint = callback
  }

  setPrecision(precision: number): void {
    this.precision = precision
    this.repaint?.()
  }

  /** The legend's title, e.g. "BTCUSDT · 1D · Example Exchange" ('' for none). */
  setTitle(title: string): void {
    this.title = title
    this.repaint?.()
  }

  hover(x: number, y: number): string | null {
    this.pointer = { x, y }
    this.repaint?.()
    // Never claims the pointer: whatever is under it keeps its cursor and its gestures.
    return null
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y }
  }

  leave(): void {
    this.pointer = null
    this.repaint?.()
  }

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    const candles = this.options.getCandles()
    const pointer = this.pointer
    const over = pointer !== null && pointer.x >= 0 && pointer.y >= 0 && pointer.x <= frame.plotWidth && pointer.y <= frame.contentHeight
    const hovered = over && candles.length > 0
      ? Math.max(0, Math.min(candles.length - 1, Math.round(frame.ts.xToIndex(pointer.x) - 0.5)))
      : null
    if (hovered !== this.hoverIndex) {
      this.hoverIndex = hovered
      this.options.onHoverIndexChange?.(hovered)
    }
    if (over && frame.settings.showCrosshair) this.drawCrosshair(ctx, frame, pointer)
    if (frame.plotHeight >= 1) this.drawLegend(ctx, frame, candles, hovered ?? candles.length - 1)
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number }): void {
    // Below the price chart it runs through the indicator pane there and reads that pane's value.
    const inMain = frame.plotHeight >= 1 && point.y >= frame.plotTop && point.y <= frame.plotTop + frame.plotHeight
    const pane = inMain ? null : this.options.paneAt?.(point.y) ?? null
    if (!inMain && !pane) return
    // The vertical line and time tag sit on the bar under the pointer; the price line follows the pointer.
    const slot = slotAt(frame, point.x)
    const x = Math.round(slot.x) + 0.5
    const y = Math.round(point.y) + 0.5
    ctx.save()
    const size = frame.settings.scaleTextSize
    const tag = tagHeight(size)
    const small = Math.max(15, size + 4)
    ctx.strokeStyle = frame.colors.crosshair
    ctx.lineWidth = frame.settings.crosshairWidth
    ctx.setLineDash(dashPattern(frame.settings.crosshairStyle, frame.settings.crosshairWidth))
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, frame.contentHeight)
    ctx.moveTo(0, y)
    ctx.lineTo(frame.plotWidth, y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = scaleFont(size)
    // In a pane the tag shows the pane's value and stays inside the pane.
    const band = pane ?? { top: frame.plotTop, bottom: frame.plotTop + frame.plotHeight }
    const price = frame.yToPrice(point.y)
    // On a percent axis the tag reads as a change, with the price in small print under it.
    const percentBase = pane ? null : frame.percentBaseline ?? null
    const priceText = pane ? pane.value : percentBase === null ? formatPrice(price, this.precision)
      : frame.priceMode === 'indexed' ? formatIndexed(price, percentBase) : formatPercentChange(price, percentBase)
    const timeText = formatFullTime(slot.time, frame.ts.intervalMs, frame.time)
    ctx.fillStyle = frame.colors.crosshairTagBg
    const center = Math.max(band.top + tag / 2, Math.min(y, band.bottom - tag / 2))
    roundedRect(ctx, frame.plotWidth + 1, center - tag / 2, Math.max(1, frame.width - frame.plotWidth - 1), tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(priceText, frame.plotWidth + 6, center)
    if (percentBase !== null) {
      ctx.fillStyle = frame.colors.crosshairTagBg
      roundedRect(ctx, frame.plotWidth + 1, center + tag / 2 + 1, Math.max(1, frame.width - frame.plotWidth - 1), small, 3)
      ctx.fill()
      ctx.fillStyle = frame.colors.crosshairTagText
      ctx.font = scaleFont(size - 1)
      ctx.fillText(formatPrice(price, this.precision), frame.plotWidth + 6, center + tag / 2 + 1 + small / 2 + 0.5)
      ctx.font = scaleFont(size)
    }
    const width = Math.ceil(ctx.measureText(timeText).width) + 12
    const tagLeft = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
    ctx.fillStyle = frame.colors.crosshairTagBg
    roundedRect(ctx, tagLeft, frame.contentHeight + 1, width, tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'center'
    ctx.fillText(timeText, tagLeft + width / 2, frame.contentHeight + 1 + tag / 2)
    ctx.restore()
  }

  private drawLegend(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, candles: readonly Candle[], index: number): void {
    const settings = frame.settings
    const candle = candles[index]
    const parts: LegendPart[] = []
    if (candle) {
      const up = candle.close >= candle.open
      const value = ensureContrast(up ? frame.colors.up : frame.colors.down, frame.colors.bg)
      const tone = (change: number): string => ensureContrast(change >= 0 ? frame.colors.up : frame.colors.down, frame.colors.bg)
      if (settings.legendValues) {
        parts.push(
          { key: 'O', label: 'O', text: formatPrice(candle.open, this.precision), color: value },
          { key: 'H', label: 'H', text: formatPrice(candle.high, this.precision), color: value },
          { key: 'L', label: 'L', text: formatPrice(candle.low, this.precision), color: value },
          { key: 'C', label: 'C', text: formatPrice(candle.close, this.precision), color: value },
        )
      }
      if (settings.legendBarChange) {
        const base = index > 0 ? candles[index - 1].close : candle.open
        parts.push({ key: 'change', label: '', text: changeText(candle.close - base, base, this.precision), color: tone(candle.close - base) })
      }
      if (settings.legendVolume) parts.push({ key: 'Vol', label: 'Vol', text: formatCompact(candle.volume), color: value })
    }
    const title = settings.legendTitle ? this.title : ''
    if (parts.length === 0 && !title) return
    const piece = (part: LegendPart): string => (part.label ? `${part.label} ${part.text}` : part.text)
    const line = (): string => parts.map(piece).join('   ')
    ctx.save()
    ctx.font = LEGEND_FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const y = frame.plotTop + LEGEND_TOP
    let x = LEGEND_LEFT
    const titleWidth = title ? ctx.measureText(`${title}   `).width : 0
    // On a narrow chart the values make way: Vol first, then O, H and L; the close stays.
    const room = frame.plotWidth - x - titleWidth - 8
    for (const key of ['Vol', 'O', 'H', 'L', 'change']) {
      if (parts.length <= 1 || ctx.measureText(line()).width <= room) break
      const at = parts.findIndex((part) => part.key === key)
      if (at >= 0) parts.splice(at, 1)
    }
    if (settings.legendBackground) {
      ctx.globalAlpha = settings.legendBackgroundOpacity
      ctx.fillStyle = frame.colors.bg
      roundedRect(ctx, x - 4, y - 10, titleWidth + ctx.measureText(line()).width + 8, 20, 4)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    // A halo in the chart's colour keeps the text readable over candles and lines.
    if (title) {
      ctx.fillStyle = frame.colors.text
      fillTextWithHalo(ctx, title, x, y, frame.colors.bg)
      x += titleWidth
    }
    const labelColor = frame.colors.mutedText
    for (const part of parts) {
      if (part.label) {
        ctx.fillStyle = labelColor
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
}
