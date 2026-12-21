// One paint pass: background, grid, watermark, axes, layers and the frame handed to them.
import { drawGridColumns, drawGridRows } from '../../chart/grid'
import { drawWatermark, watermarkLines } from '../../chart/watermark'
import { resolvedColors, type ChartColors } from '../../chart/themes'
import { PriceScale, computeTimeTicks, indexedTicks, percentTicks, type TimeStyle } from '../../chart/scales'
import type { Layer, SurfaceFrame } from '../types'
import { axisTagsMoved } from './axes'
import { paintOverlay } from './overlay'
import type { ChartSurface } from './index'

export function paint(surface: ChartSurface): void {
  if (surface.destroyed || surface.width === 0 || surface.height === 0) return
  if (surface.ts.count > 0) surface.updateAxisWidth()
  const now = performance.now()
  surface.paintTimes.push(now)
  const cutoff = now - 1000
  while (surface.paintTimes.length > 0 && surface.paintTimes[0] < cutoff) surface.paintTimes.shift()
  const ctx = surface.ctx
  const colors = resolvedColors(surface.theme, surface.chartSettings)
  const plotWidth = Math.max(0, surface.width - surface.axisWidth)
  const contentHeight = surface.computeContentHeight()
  const main = surface.computeMainRegion(contentHeight)
  const plotTop = main.top
  const plotHeight = main.height
  surface.ts.plotWidth = plotWidth
  const scale = surface.buildPriceScale(plotTop, plotHeight)
  surface.lastPriceScale = scale
  // The lowest and highest prices on screen (inverted, the lowest is at the top).
  surface.priceLo = Math.min(scale.yToPrice(plotTop + plotHeight), scale.yToPrice(plotTop))
  surface.priceHi = Math.max(scale.yToPrice(plotTop + plotHeight), scale.yToPrice(plotTop))

  ctx.save()
  ctx.scale(surface.dpr, surface.dpr)
  ctx.clearRect(0, 0, surface.width, surface.height)
  const settings = surface.chartSettings
  if (settings.bgStyle === 'gradient') {
    const gradient = ctx.createLinearGradient(0, 0, 0, surface.height)
    gradient.addColorStop(0, colors.bg)
    gradient.addColorStop(1, settings.bgColor2 ?? colors.bg)
    ctx.fillStyle = gradient
  } else ctx.fillStyle = colors.bg
  ctx.fillRect(0, 0, surface.width, surface.height)

  // No bars yet (still loading, or the load failed): leave the axes blank. An
  // empty time scale would label 1 Jan 1970 and an invented 0–1 price range.
  const hasBars = surface.ts.count > 0
  const time = surface.timeStyle()
  const timeTicks = hasBars ? computeTimeTicks(surface.ts, time.clock) : []
  // No price chart while an indicator pane fills the chart: no price grid or labels.
  // Percent mode measures from the first bar on screen (not under the toolbar), at round percent steps.
  const relative = surface.priceMode === 'percent' || surface.priceMode === 'indexed'
  const firstSeen = relative && hasBars ? surface.ts.firstBarRightOf(surface.coveredLeft) : 0
  const percentBaseline = relative && hasBars
    ? surface.layers.map((entry) => entry.layer.percentBaseline?.(firstSeen) ?? null).find((value) => value !== null && value > 0) ?? null
    : null
  const priceTicks = !hasBars || plotHeight < 1
    ? []
    : percentBaseline !== null
      ? surface.priceMode === 'indexed' ? indexedTicks(scale, percentBaseline) : percentTicks(scale, percentBaseline)
      : scale.ticks(Math.pow(10, -surface.precision))

  // The grid (under the layers): dots, or lines, each way on its own.
  if (settings.gridVertical) {
    drawGridColumns(ctx, colors.gridVertical ?? colors.grid, timeTicks.map((t) => t.x), 0, contentHeight, settings.gridVerticalStyle)
  }
  if (settings.gridHorizontal) {
    drawGridRows(ctx, colors.grid, priceTicks.map((v) => scale.priceToY(v)), 0, plotWidth, settings.gridHorizontalStyle)
  }

  // Session breaks: where the market's day begins, on its exchange's clock
  // (crypto's at 00:00 UTC), whatever zone the chart reads times in.
  if (settings.showSessionLines && hasBars && surface.ts.intervalMs > 0 && surface.ts.intervalMs < 86_400_000) {
    surface.drawSessionBreaks(ctx, settings.sessionLineColor ?? colors.axisLine, plotWidth, contentHeight)
  }

  // The symbol watermark, behind everything drawn on the price chart.
  const watermark = watermarkLines(surface.chartSettings, surface.watermarkInfo)
  if (watermark.length > 0 && plotHeight >= 1) {
    drawWatermark(ctx, watermark, surface.chartSettings, surface.chartSettings.watermarkColor ?? colors.text, { width: plotWidth, top: plotTop, height: plotHeight, left: surface.watermarkInset + 8 })
  }

  // axis labels (drawn before layers so overlay pills can cover them)
  surface.drawAxisLabels(colors, plotWidth, plotTop, plotHeight, contentHeight, priceTicks, timeTicks, scale, percentBaseline, time)

  // axis rules
  ctx.fillStyle = colors.axisLine
  ctx.fillRect(plotWidth, 0, 1, surface.height)
  ctx.fillRect(0, contentHeight, surface.width, 1)

  // layers, low -> high z
  const frame = surface.makeFrame(plotWidth, plotTop, plotHeight, contentHeight, scale, colors, percentBaseline, time)
  surface.lastFrame = frame
  const lists = surface.layerLists()
  renderLayers(ctx, lists.base, frame, surface.width, surface.height, surface.dpr)

  // The scale's buttons, over the layers: they stay at the axis's foot and
  // cover a price tag passing under them rather than jumping out of its way.
  surface.drawPriceLogControl(ctx, colors)

  ctx.restore()
  // The crosshair and the legend, on their own canvas over this one, on the same frame.
  paintOverlay(surface, lists.over)
  // The labels on the price axis were drawn for the tags of the paint before: once more if they moved.
  if (hasBars && axisTagsMoved(surface)) surface.invalidate()
}

/**
 * Draws the layers, lowest first, each clipped to the canvas and in a canvas
 * state of its own. One that throws doesn't take the ones over it with it.
 */
export function renderLayers(ctx: CanvasRenderingContext2D, layers: readonly Layer[], frame: SurfaceFrame, width: number, height: number, dpr: number): void {
  for (const layer of layers) {
    ctx.save()
    try {
      ctx.beginPath()
      ctx.rect(0, 0, width, height)
      ctx.clip()
      layer.render(ctx, frame)
      failedLayers.delete(layer)
      ctx.restore()
    } catch (error) {
      // It may have stopped with states of its own still saved: all of them
      // go, and the paint's own is put back.
      unwind(ctx, dpr)
      if (!failedLayers.has(layer)) {
        failedLayers.add(layer)
        console.error('[candl-charts] a layer failed to draw; the rest of the chart is drawn without it', error)
      }
    }
  }
}

/** Layers whose last draw threw: told once, and again only after one that worked. */
const failedLayers = new WeakSet<Layer>()

/** More saved states than any layer nests. */
const DEEPEST_SAVE = 64

/**
 * After a layer threw part-way: drops every state saved on the canvas (one
 * more than there are does nothing), then saves the one a paint works in,
 * scaled to the screen's pixels.
 */
function unwind(ctx: CanvasRenderingContext2D, dpr: number): void {
  for (let i = 0; i < DEEPEST_SAVE; i += 1) ctx.restore()
  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

export function makeFrame(
  surface: ChartSurface,
  plotWidth: number,
  plotTop: number,
  plotHeight: number,
  contentHeight: number,
  scale: PriceScale,
  colors: ChartColors,
  percentBaseline: number | null,
  time: TimeStyle,
): SurfaceFrame {
  const ts = surface.ts
  return {
    settings: surface.chartSettings,
    time,
    sessionClock: surface.exchangeClock(),
    width: surface.width,
    height: surface.height,
    plotWidth,
    plotTop,
    plotHeight,
    contentHeight,
    priceToY: (p) => scale.priceToY(p),
    yToPrice: (y) => scale.yToPrice(y),
    timeToX: (t) => ts.timeToX(t),
    xToTime: (x) => ts.xToTime(x),
    ts,
    priceScale: scale,
    colors,
    percentBaseline,
    priceMode: surface.priceMode,
    coveredLeft: surface.coveredLeft,
  }
}
