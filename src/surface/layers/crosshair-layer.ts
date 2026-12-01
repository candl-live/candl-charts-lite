import { contrastRatio, ensureContrast, fillTextWithHalo } from '../../chart/contrast'
import { formatCompact, formatFullTime, formatIndexed, formatPercentChange, formatPrice } from '../../chart/scales'
import { roundedRect, slotAt } from '../canvas-shapes'
import { textWidth } from '../text-width'
import { FONT_FAMILY, LEGEND_FONT, dashPattern, scaleFont, tagHeight } from '../../chart/themes'
import { ROW, legendRowView, type IndicatorLegendRow, type LegendRowBox } from './legend-row'
import { words } from '../../core/locale'
import type { Candle } from '../../core/types'
import type { Layer, SurfaceFrame } from '../types'

/** The legend's middle, below the price chart's top. */
const LEGEND_TOP = 18
/** An indicator's row: lighter than the bar's values above it. */
const ROW_FONT = `12px ${FONT_FAMILY}`

export type { IndicatorLegendRow, LegendRowBox } from './legend-row'

/** One value in the legend: its letters (none for a change) and its text. */
interface LegendPart {
  key: string
  label: string
  text: string
  color: string
}

/** What the legend at the top left shows. Every part is on by default. */
export interface LegendParts {
  show: boolean
  symbol: boolean
  period: boolean
  exchange: boolean
  open: boolean
  high: boolean
  low: boolean
  close: boolean
  change: boolean
  volume: boolean
  /** Each indicator's row: under the values for those over the price, at the top of its own pane for the rest. */
  indicators: boolean
  /** The indicator's inputs after its name ("RSI 14 close", not "RSI"). */
  indicatorInputs: boolean
  /** The indicator's values at the bar under the crosshair. */
  indicatorValues: boolean
}

/** What the crosshair draws. Everything is on by default. */
export interface CrosshairParts {
  show: boolean
  /** The line across, at the pointer's price. */
  horizontalLine: boolean
  /** The line down, on the bar under the pointer. */
  verticalLine: boolean
  /** The price (or a pane's value) on the price axis. */
  priceLabel: boolean
  /** The bar's time on the time axis. */
  timeLabel: boolean
}

export const DEFAULT_LEGEND: Readonly<LegendParts> = {
  show: true, symbol: true, period: true, exchange: true, open: true, high: true, low: true, close: true, change: true, volume: true,
  indicators: true, indicatorInputs: true, indicatorValues: true,
}

export const DEFAULT_CROSSHAIR: Readonly<CrosshairParts> = {
  show: true, horizontalLine: true, verticalLine: true, priceLabel: true, timeLabel: true,
}

export interface CrosshairLayerOptions {
  getCandles: () => readonly Candle[]
  /** An indicator pane under canvas y: its bounds and the value at y on its scale. */
  paneAt?: (y: number) => { top: number; bottom: number; value: string } | null
  /** The indicators' legend rows, at the bar under the crosshair. */
  indicatorRows?: () => readonly IndicatorLegendRow[]
  /** Where each indicator's row was drawn (canvas px): its middle, and where its text ends. Called when they move. */
  onRowsChange?: (rows: readonly LegendRowBox[]) => void
  /** The magnet: on, it pulls the crosshair onto a bar's stick and the nearest open, high, low or close (strength 1 within 48 px, 2 within 96, 3 always); off, the crosshair follows the pointer. */
  magnet?: () => { on: boolean; strength: number }
  /** Where the bar's own stick is drawn, for a bar centred at `centerX` (css px, on a pixel's middle): the vertical line sits on it. */
  stickX?: (centerX: number) => number
  /** The bar under the crosshair changed (null: none): indicators read it too. */
  onHoverIndexChange?: (index: number | null) => void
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
  private titleParts = { symbol: '', period: '', exchange: '' }
  private legend: LegendParts = { ...DEFAULT_LEGEND }
  private cross: CrosshairParts = { ...DEFAULT_CROSSHAIR }
  private repaint: (() => void) | null = null
  private rowsKey = ''
  /** Each row's buttons' width (none: 0), and the row under the pointer or the keyboard. */
  private rowChrome: { widths: ReadonlyMap<string, number>; active: string | null } = { widths: new Map(), active: null }

  constructor(private readonly options: CrosshairLayerOptions) {}

  onNeedsPaint(callback: () => void): void {
    this.repaint = callback
  }

  setPrecision(precision: number): void {
    this.precision = precision
    this.repaint?.()
  }

  /** The legend's title, in its parts: "BTCUSDT · 1D · Example Exchange". */
  /** Where the legend starts: past the drawing sidebar where it floats over the chart. */
  inset = 8

  setTitle(parts: { symbol: string; period: string; exchange: string }): void {
    this.titleParts = { ...parts }
    this.repaint?.()
  }

  setLegend(parts: LegendParts): void {
    this.legend = { ...parts }
    this.repaint?.()
  }

  /** The buttons after each row (their width, from api/controls.ts) and the row they show on: its backing reaches
   *  under them. */
  setRowChrome(widths: ReadonlyMap<string, number>, active: string | null): void {
    const same = active === this.rowChrome.active && widths.size === this.rowChrome.widths.size
      && [...widths].every(([id, width]) => this.rowChrome.widths.get(id) === width)
    if (same) return
    this.rowChrome = { widths, active }
    this.repaint?.()
  }

  setCrosshair(parts: CrosshairParts): void {
    this.cross = { ...parts }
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

  /** Another chart's crosshair, shown here while the pointer is away: at `time`, and at `price` unless null (a workspace's crosshair sync). */
  ghost: { time: number; price: number | null } | null = null

  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
    const candles = this.options.getCandles()
    const ghost = this.pointer ? null : this.ghost
    const pointer = ghost ? { x: frame.ts.timeToX(ghost.time), y: ghost.price === null ? NaN : frame.priceToY(ghost.price) } : this.pointer
    const over = pointer !== null && pointer.x >= 0 && pointer.x <= frame.plotWidth && (Number.isNaN(pointer.y) || (pointer.y >= 0 && pointer.y <= frame.contentHeight))
    const hovered = over && candles.length > 0
      ? Math.max(0, Math.min(candles.length - 1, Math.round(frame.ts.xToIndex(pointer.x) - 0.5)))
      : null
    if (hovered !== this.hoverIndex) {
      this.hoverIndex = hovered
      this.options.onHoverIndexChange?.(hovered)
    }
    if (over && this.cross.show) this.drawCrosshair(ctx, frame, pointer)
    if (frame.plotHeight >= 1 && this.legend.show) this.drawLegend(ctx, frame, candles, hovered ?? candles.length - 1)
    const boxes = this.legend.show && this.legend.indicators ? this.drawIndicatorRows(ctx, frame) : []
    const key = boxes.map((box) => `${box.id}:${box.y}:${Math.round(box.right)}:${box.hidden}:${box.source}`).join('|')
    if (key !== this.rowsKey) {
      this.rowsKey = key
      this.options.onRowsChange?.(boxes)
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number }): void {
    // Below the price chart it runs through the indicator pane there and reads that pane's value.
    // A ghost without a price (another market's) is only its time: the line down and the time tag.
    const timeOnly = Number.isNaN(point.y)
    const inMain = timeOnly || (frame.plotHeight >= 1 && point.y >= frame.plotTop && point.y <= frame.plotTop + frame.plotHeight)
    const pane = inMain ? null : this.options.paneAt?.(point.y) ?? null
    if (!inMain && !pane) return
    // The time tag reads the bar under the pointer. With the magnet off the lines follow the pointer;
    // on, they go to the bar's stick (a candle's wick) and its nearest open, high, low or close.
    const slot = slotAt(frame, point.x)
    const magnet = this.options.magnet?.() ?? { on: false, strength: 1 }
    let x = Math.round(point.x - 0.5) + 0.5
    let y = Math.round(point.y) + 0.5
    let snappedPrice: number | null = null
    if (magnet.on && !timeOnly) {
      x = this.options.stickX ? this.options.stickX(slot.x) : Math.round(slot.x - 0.5) + 0.5
      if (inMain) {
        snappedPrice = this.nearestPrice(frame, point, magnet.strength)
        if (snappedPrice !== null) y = Math.round(frame.priceToY(snappedPrice)) + 0.5
      }
    }
    ctx.save()
    const size = frame.settings.scaleTextSize
    const tag = tagHeight(size)
    const small = Math.max(15, size + 4)
    ctx.strokeStyle = frame.colors.crosshair
    ctx.lineWidth = frame.settings.crosshairWidth
    ctx.setLineDash(dashPattern(frame.settings.crosshairStyle, frame.settings.crosshairWidth))
    ctx.beginPath()
    if (this.cross.verticalLine) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, frame.contentHeight)
    }
    if (this.cross.horizontalLine && !timeOnly) {
      ctx.moveTo(0, y)
      ctx.lineTo(frame.plotWidth, y)
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = scaleFont(size)
    if (this.cross.priceLabel && !timeOnly) this.drawPriceTag(ctx, frame, { x: point.x, y: y - 0.5 }, pane, y, tag, small, snappedPrice)
    if (this.cross.timeLabel) this.drawTimeTag(ctx, frame, slot, x, tag)
    ctx.restore()
  }

  /** The open, high, low or close nearest the pointer among the bars around it, within the magnet's reach; null if none. */
  private nearestPrice(frame: SurfaceFrame, point: { x: number; y: number }, strength: number): number | null {
    const candles = this.options.getCandles()
    if (candles.length === 0) return null
    const center = Math.round(frame.ts.xToIndex(point.x) - 0.5)
    const reach = [0, 48, 96, Number.POSITIVE_INFINITY][Math.max(1, Math.min(3, strength))]
    let best: { price: number; distance: number } | null = null
    for (let index = Math.max(0, center - 2); index <= Math.min(candles.length - 1, center + 2); index += 1) {
      const candle = candles[index]
      const x = frame.ts.centerX(index)
      for (const price of [candle.open, candle.high, candle.low, candle.close]) {
        const distance = Math.hypot(x - point.x, frame.priceToY(price) - point.y)
        if (distance <= reach && (!best || distance < best.distance)) best = { price, distance }
      }
    }
    return best?.price ?? null
  }

  private drawPriceTag(
    ctx: CanvasRenderingContext2D, frame: SurfaceFrame, point: { x: number; y: number },
    pane: { top: number; bottom: number; value: string } | null, y: number, tag: number, small: number, snappedPrice: number | null = null,
  ): void {
    const size = frame.settings.scaleTextSize
    // In a pane the tag shows the pane's value and stays inside the pane.
    const band = pane ?? { top: frame.plotTop, bottom: frame.plotTop + frame.plotHeight }
    const price = snappedPrice ?? frame.yToPrice(point.y)
    // On a percent axis the tag reads as a change, with the price in small print under it.
    const percentBase = pane ? null : frame.percentBaseline ?? null
    const priceText = pane ? pane.value : percentBase === null ? formatPrice(price, this.precision)
      : frame.priceMode === 'indexed' ? formatIndexed(price, percentBase) : formatPercentChange(price, percentBase)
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
  }

  private drawTimeTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, slot: { time: number }, x: number, tag: number): void {
    const timeText = formatFullTime(slot.time, frame.ts.intervalMs, frame.time)
    const width = Math.ceil(textWidth(ctx, timeText)) + 12
    const tagLeft = Math.max(0, Math.min(x - width / 2, frame.plotWidth - width))
    ctx.fillStyle = frame.colors.crosshairTagBg
    roundedRect(ctx, tagLeft, frame.contentHeight + 1, width, tag, 3)
    ctx.fill()
    ctx.fillStyle = frame.colors.crosshairTagText
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(timeText, tagLeft + width / 2, frame.contentHeight + 1 + tag / 2)
  }

  /**
   * Each indicator's row, candl.live's: a dash in its colour, its name in the muted ink and its values in the bright
   * one; over the price under the bar's values, in a pane at its top. The row under the pointer (or the keyboard)
   * sits on the chrome's colour, a pane's row always on the chart's; a hidden indicator's dash and text are faint.
   */
  private drawIndicatorRows(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): LegendRowBox[] {
    const rows = this.options.indicatorRows?.() ?? []
    const boxes: LegendRowBox[] = []
    if (rows.length === 0) return boxes
    ctx.save()
    ctx.font = ROW_FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const { colors, settings } = frame
    const dark = contrastRatio(colors.bg, '#000000') < contrastRatio(colors.bg, '#ffffff')
    const backdrop = settings.legendBackground ? settings.legendBackgroundOpacity : 0
    let overlayY = frame.plotTop + ROW.firstRow
    for (const row of rows) {
      if (row.offscreen) continue
      const view = legendRowView(row, this.legend.indicatorValues)
      if (!view.inPane && frame.plotHeight < 1) continue
      const y = view.inPane ? (row.paneTop as number) + ROW.paneRow : overlayY
      if (!view.inPane) overlayY += ROW.pitch
      const left = this.inset
      const labelX = left + ROW.dashWidth + ROW.gap
      const labelWidth = view.label ? textWidth(ctx, view.label, ROW_FONT) : 0
      const valuesX = view.label ? labelX + labelWidth + ROW.gap : labelX
      const valuesWidth = view.values ? textWidth(ctx, view.values, ROW_FONT) : 0
      // The row and its buttons stop at the plot's edge: a long row's text is cut there.
      const buttons = this.rowChrome.widths.get(row.id) ?? 0
      const right = Math.min(frame.plotWidth - buttons - ROW.gap, view.values ? valuesX + valuesWidth : view.label ? labelX + labelWidth : left + ROW.dashWidth)
      const active = this.rowChrome.active === row.id
      const backing = active ? { color: dark ? '#1F1F1F' : '#FFFFFF', alpha: ROW.hoverBacking }
        : view.inPane ? { color: colors.bg, alpha: ROW.paneBacking }
          : backdrop > 0 ? { color: colors.bg, alpha: backdrop } : null
      if (backing) {
        ctx.globalAlpha = backing.alpha
        ctx.fillStyle = backing.color
        const width = right - left + 2 * ROW.pad + buttons
        roundedRect(ctx, left - ROW.pad, Math.round(y - ROW.height / 2), width, ROW.height, ROW.radius)
        ctx.fill()
      }
      ctx.globalAlpha = view.alpha
      ctx.fillStyle = view.dash
      roundedRect(ctx, left, Math.round(y) - ROW.dashHeight / 2, ROW.dashWidth, ROW.dashHeight, 1)
      ctx.fill()
      // Off a backing, a halo in the chart's colour keeps the text readable over candles and lines.
      const text = (value: string, x: number): void => {
        if (backing) ctx.fillText(value, x, y)
        else fillTextWithHalo(ctx, value, x, y, colors.bg)
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, right, frame.contentHeight)
      ctx.clip()
      if (view.label) {
        ctx.fillStyle = colors.mutedText
        text(view.label, labelX)
      }
      if (view.values) {
        ctx.fillStyle = view.failed ? colors.down : colors.text
        text(view.values, valuesX)
      }
      ctx.restore()
      boxes.push({ id: row.id, y: Math.round(y), right, hidden: row.hidden, source: row.source === true })
    }
    ctx.restore()
    return boxes
  }

  private drawLegend(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, candles: readonly Candle[], index: number): void {
    const settings = frame.settings
    const candle = candles[index]
    const parts: LegendPart[] = []
    if (candle) {
      const up = candle.close >= candle.open
      const value = ensureContrast(up ? frame.colors.up : frame.colors.down, frame.colors.bg)
      const tone = (change: number): string => ensureContrast(change >= 0 ? frame.colors.up : frame.colors.down, frame.colors.bg)
      const legend = this.legend
      const said = words()
      if (legend.open) parts.push({ key: 'O', label: said.legendOpen, text: formatPrice(candle.open, this.precision), color: value })
      if (legend.high) parts.push({ key: 'H', label: said.legendHigh, text: formatPrice(candle.high, this.precision), color: value })
      if (legend.low) parts.push({ key: 'L', label: said.legendLow, text: formatPrice(candle.low, this.precision), color: value })
      if (legend.close) parts.push({ key: 'C', label: said.legendClose, text: formatPrice(candle.close, this.precision), color: value })
      if (legend.change) {
        const base = index > 0 ? candles[index - 1].close : candle.open
        parts.push({ key: 'change', label: '', text: changeText(candle.close - base, base, this.precision), color: tone(candle.close - base) })
      }
      if (legend.volume) parts.push({ key: 'Vol', label: said.legendVolume, text: formatCompact(candle.volume), color: value })
    }
    const { symbol, period, exchange } = this.titleParts
    const title = [this.legend.symbol ? symbol : '', this.legend.period ? period : '', this.legend.exchange ? exchange : ''].filter(Boolean).join(' · ')
    if (parts.length === 0 && !title) return
    const piece = (part: LegendPart): string => (part.label ? `${part.label} ${part.text}` : part.text)
    const line = (): string => parts.map(piece).join('   ')
    ctx.save()
    ctx.font = LEGEND_FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const y = frame.plotTop + LEGEND_TOP
    let x = this.inset
    const titleWidth = title ? textWidth(ctx, `${title}   `, LEGEND_FONT) : 0
    // On a narrow chart the values make way: Vol first, then O, H and L; the close stays.
    const room = frame.plotWidth - x - titleWidth - 8
    for (const key of ['Vol', 'O', 'H', 'L', 'change']) {
      if (parts.length <= 1 || textWidth(ctx, line(), LEGEND_FONT) <= room) break
      const at = parts.findIndex((part) => part.key === key)
      if (at >= 0) parts.splice(at, 1)
    }
    if (settings.legendBackground) {
      ctx.globalAlpha = settings.legendBackgroundOpacity
      ctx.fillStyle = frame.colors.bg
      roundedRect(ctx, x - 4, y - 10, titleWidth + textWidth(ctx, line(), LEGEND_FONT) + 8, 20, 4)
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
        x += textWidth(ctx, `${part.label} `, LEGEND_FONT)
        ctx.fillStyle = part.color
        fillTextWithHalo(ctx, part.text, x, y, frame.colors.bg)
        x += textWidth(ctx, `${part.text}   `, LEGEND_FONT)
      } else {
        ctx.fillStyle = part.color
        fillTextWithHalo(ctx, piece(part), x, y, frame.colors.bg)
        x += textWidth(ctx, `${piece(part)}   `, LEGEND_FONT)
      }
    }
    ctx.restore()
  }
}
