// The axes' chrome: the price axis's width, its labels, the time labels and session breaks.
import { dashPattern, scaleFont, type ChartColors } from '../../chart/themes'
import { PriceScale, formatPrice, computeTimeTicks, formatTimeTickLabel, formatPercentChange, formatIndexed, type TimeStyle } from '../../chart/scales'
import { PRICE_AXIS_W } from '../layout'
import type { ChartSurface } from './index'

export function updateAxisWidth(surface: ChartSurface): void {
  const ctx = surface.ctx
  // The labels lie between the visible prices; the live tag only shows inside them.
  const samples = [surface.priceHi, surface.priceLo].filter((value) => Number.isFinite(value))
  if (samples.length === 0) return
  ctx.save()
  ctx.font = scaleFont(surface.chartSettings.scaleTextSize)
  let widest = 0
  for (const value of samples) widest = Math.max(widest, ctx.measureText(formatPrice(value, surface.precision)).width)
  ctx.restore()
  // Labels start 8px past the plot: wider only once the longest wouldn't fit.
  const needed = Math.max(PRICE_AXIS_W, Math.ceil(widest) + 9)
  if (needed > surface.axisWidth || needed < surface.axisWidth - 8) {
    surface.axisWidth = needed
    surface.ts.plotWidth = Math.max(0, surface.width - surface.axisWidth)
  }
}

export function drawSessionBreaks(surface: ChartSurface, ctx: CanvasRenderingContext2D, colour: string, plotWidth: number, contentHeight: number): void {
  const clock = surface.exchangeClock()
  const first = Math.max(0, Math.floor(surface.ts.view.start))
  const last = Math.min(surface.ts.count - 1, Math.ceil(surface.ts.view.end))
  if (last < first) return
  const dayOf = (index: number): number => {
    const time = surface.ts.indexToTime(index)
    return Math.floor((time + clock.offsetMs(time)) / 86_400_000)
  }
  ctx.save()
  ctx.strokeStyle = colour
  ctx.lineWidth = 1
  ctx.setLineDash(dashPattern(surface.chartSettings.sessionLineStyle))
  ctx.beginPath()
  let previous = dayOf(Math.max(0, first - 1))
  for (let index = first; index <= last; index += 1) {
    const day = dayOf(index)
    if (day === previous) continue
    previous = day
    const x = Math.round(surface.ts.centerX(index)) + 0.5
    if (x < 0 || x > plotWidth) continue
    ctx.moveTo(x, 0)
    ctx.lineTo(x, contentHeight)
  }
  ctx.stroke()
  ctx.restore()
}

export function drawAxisLabels(
  surface: ChartSurface,
  colors: ChartColors,
  plotWidth: number,
  plotTop: number,
  plotHeight: number,
  contentHeight: number,
  priceTicks: number[],
  timeTicks: ReturnType<typeof computeTimeTicks>,
  scale: PriceScale,
  percentBaseline: number | null,
  time: TimeStyle,
): void {
  const ctx = surface.ctx
  const size = surface.chartSettings.scaleTextSize
  ctx.fillStyle = colors.mutedText
  ctx.font = scaleFont(size)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  // Labels the live price tag (and its countdown) would half cover give way
  // to it, rather than peeking out from under it.
  const tagBands = [
    ...surface.layers.map((entry) => entry.layer.axisTagBand?.() ?? null).filter((band): band is { top: number; bottom: number } => band !== null),
    ...surface.layers.flatMap((entry) => entry.layer.axisTagBands?.() ?? []),
  ]
  const labelled = (ticks: readonly number[]): number[] => ticks.filter((v) => {
    const y = scale.priceToY(v)
    if (y < plotTop + 8 || y > plotTop + plotHeight - 34) return false
    return !tagBands.some((band) => y + size * 0.65 > band.top && y - size * 0.65 < band.bottom)
  })
  let shown = labelled(priceTicks)
  // A short price chart (stacked charts with indicator panes) can lose every
  // label to the bottom margin and the price tag: finer steps, so at least
  // two prices are written (a 160 px pane read no prices at all).
  if (shown.length < 2 && percentBaseline === null && surface.priceMode !== 'log' && plotHeight >= 60) {
    for (const spacing of [30, 20]) {
      const finer = labelled(scale.ticks(Math.pow(10, -surface.precision), spacing))
      if (finer.length > shown.length) shown = finer
      if (shown.length >= 2) break
    }
  }
  for (const v of shown) {
    const label = percentBaseline === null ? formatPrice(v, surface.precision)
      : surface.priceMode === 'indexed' ? formatIndexed(v, percentBaseline) : formatPercentChange(v, percentBaseline)
    ctx.fillText(label, plotWidth + 8, scale.priceToY(v))
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  // The time scale's labels a size under the price scale's.
  ctx.font = scaleFont(size - 1)
  let prevTime: number | null = null
  for (const t of timeTicks) {
    if (t.x >= 20 && t.x <= plotWidth - 20) {
      ctx.fillText(formatTimeTickLabel(t.time, prevTime, surface.ts.intervalMs, time), t.x, contentHeight + 5)
    }
    prevTime = t.time
  }
  // Go to's mark: a notch at the foot of the plot over the bar it went to,
  // red where the market's history ran out before the date.
  const mark = surface.timeMark
  if (mark && surface.ts.count > 0) {
    const x = Math.round(surface.ts.centerX(Math.floor(surface.ts.timeToIndex(mark.time))))
    if (x >= 0 && x <= plotWidth) {
      ctx.fillStyle = mark.short ? colors.down : colors.accent
      ctx.beginPath()
      ctx.moveTo(x, contentHeight)
      ctx.lineTo(x + 6, contentHeight - 8)
      ctx.lineTo(x - 6, contentHeight - 8)
      ctx.closePath()
      ctx.fill()
      ctx.fillRect(x - 6, contentHeight, 12, 2)
    }
  }
}
