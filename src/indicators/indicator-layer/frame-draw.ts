import type { PriceExtents, SurfaceFrame } from '../../surface/types'
import { isColorsOnly } from '../types'
import { drawShapes } from '../shapes-render'
import { plotTitle } from '../style'
import { drawNameTag, rightmostBarOnScreen } from '../../surface/layers/axis-tags'
import { MAX_FORWARD_BARS, NEW_PANE_STRIP } from './constants'
import { inCandleColours, onBackground } from './instance-style'
import { drawBackgroundTints, drawIndicatorOutput, drawLevels, drawPane, drawPlotPriceLine, lastPlotValue, paneScale, valid } from './render'
import { drawValueTag, spreadTags, tagColour, valueTagHeight, type ValueTag } from './value-tags'
import type { IndicatorLayer } from './index'

export function priceExtents(layer: IndicatorLayer, from: number, to: number): PriceExtents | null {
  if (!layer.enabled) return null
  let min = Infinity
  let max = -Infinity
  for (const indicator of layer.computed) {
    // Only overlays on the price scale: a pane indicator moved here keeps its own.
    if (indicator.definition.placement !== 'overlay' || layer.placementOf(indicator) !== 'overlay' || !layer.isShown(indicator.instance)) continue
    for (const output of indicator.outputs) {
      if (isColorsOnly(output.style)) continue
      // The surface clamps `to` to the last candle; when that's in view, a
      // forward-shifted plot counts up to the right edge of the last frame
      // drawn (not all 500 projected bars, which would squash the price axis).
      const end = layer.drawEnd(indicator, to >= layer.candles.length - 1
        ? Math.min(output.values.length - 1, Math.max(to, layer.lastViewEnd))
        : Math.min(to, output.values.length - 1))
      for (let index = Math.max(0, from); index <= end; index += 1) {
        const value = output.values[index]
        if (value === null || !Number.isFinite(value)) continue
        min = Math.min(min, value)
        max = Math.max(max, value)
        const fillValue = output.fillTo?.[index]
        if (fillValue !== null && fillValue !== undefined && Number.isFinite(fillValue)) {
          min = Math.min(min, fillValue)
          max = Math.max(max, fillValue)
        }
      }
    }
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

export function renderBackground(layer: IndicatorLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  if (!layer.enabled || layer.computed.length === 0 || layer.candles.length === 0 || frame.plotHeight < 1) return
  const tinted = layer.computed.filter((indicator) => layer.isShown(indicator.instance) && layer.placementOf(indicator) === 'overlay'
    && indicator.outputs.some((output) => output.style === 'bgcolor'))
  if (tinted.length === 0) return
  const from = Math.max(0, Math.floor(frame.ts.view.start))
  const to = Math.ceil(frame.ts.view.end)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, frame.plotTop, frame.plotWidth, frame.plotHeight)
  ctx.clip()
  for (const indicator of tinted) drawBackgroundTints(ctx, indicator, from, to, frame, frame.plotTop, frame.plotHeight)
  ctx.restore()
}

export function render(layer: IndicatorLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  layer.lastFrame = frame
  layer.drawnPanes = []
  layer.plotted = []
  layer.layOutPaneLegends(frame)
  if (!layer.enabled || layer.computed.length === 0 || layer.candles.length === 0) return
  const from = Math.max(0, Math.floor(frame.ts.view.start))
  // Unclamped on the right: plots shifted forward (Ichimoku) extend past the
  // last candle; each output stops at its own length.
  const to = Math.ceil(frame.ts.view.end)
  layer.lastViewEnd = to
  if (to < from || from > layer.candles.length + MAX_FORWARD_BARS) return

  const visible = layer.computed.filter((indicator) => layer.isShown(indicator.instance))
  const overlays = visible.filter((indicator) => layer.placementOf(indicator) === 'overlay')
  if (overlays.length > 0 && frame.plotHeight >= 1) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, frame.plotTop, frame.plotWidth, frame.plotHeight)
    ctx.clip()
    for (const shown of overlays) {
      const indicator = onBackground(inCandleColours(shown, frame.colors), frame.colors.bg)
      // A pane indicator moved over the price chart draws on its own scale,
      // fitted to the chart's height, with no axis of its own.
      const scale = indicator.definition.placement === 'overlay' ? frame.priceScale : paneScale(indicator, from, to, frame.plotTop, frame.plotHeight)
      drawLevels(ctx, indicator, frame, scale, 0, frame.plotWidth)
      const end = layer.drawEnd(indicator, to)
      for (const output of indicator.outputs) drawIndicatorOutput(ctx, output, from, end, frame, scale)
      for (const output of indicator.outputs) if (output.priceLine) drawPlotPriceLine(ctx, output, frame, scale, layer.candles.length - 1)
      if (indicator.shapes) drawShapes(ctx, indicator.shapes, frame, scale, from, end, indicator.definition.placement === 'overlay' ? layer.candles : null, frame.plotWidth, { top: frame.plotTop, height: frame.plotHeight, main: true })
      layer.plotted.push({ indicator, top: frame.plotTop, bottom: frame.plotTop + frame.plotHeight, scale })
    }
    ctx.restore()
  }

  const maximized = layer.maximizedTarget(layer.visiblePanes())
  for (const { indicator: shown, top, height, side } of layer.slots(frame.contentHeight)) {
    // A collapsed pane is a strip for its legend: nothing drawn in it.
    if (layer.collapsedPanes.has(shown.instance.uid) && maximized !== shown.instance.uid) continue
    const indicator = onBackground(inCandleColours(shown, frame.colors), frame.colors.bg)
    const scale = drawPane(ctx, indicator, from, layer.drawEnd(indicator, to), frame, top, height, side === 'above', layer.paneAdjust.get(indicator.instance.uid), indicator.definition.placement === 'overlay' ? (value) => layer.reading(indicator, value) : undefined, layer.candles.length - 1)
    if (scale) {
      layer.drawnPanes.push({ id: indicator.instance.uid, top, bottom: top + height, scale })
      layer.plotted.push({ indicator, top, bottom: top + height, scale })
    }
  }
  layer.drawValueTags(ctx, frame)
  layer.drawSelection(ctx, frame, from, to)
  layer.drawDragTarget(ctx, frame)
}

export function drawValueTags(layer: IndicatorLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  layer.mainTagBands = []
  // Chart settings > Scales and lines > Indicators: their values on the scale, or not.
  if (!frame.settings.indicatorValueLabels) return
  const lastBar = layer.candles.length - 1
  // Scrolled back past the last bar: each plot's value on the right-most bar
  // on screen instead, its tag outlined (it isn't the latest).
  const shownBar = rightmostBarOnScreen(frame, layer.candles.length) ?? lastBar
  const back = shownBar < lastBar
  const readBar = back ? shownBar : lastBar
  const height = valueTagHeight(frame.settings.scaleTextSize)
  const groups = new Map<string, { top: number; bottom: number; tags: ValueTag[] }>()
  for (const entry of layer.plotted) {
    const { indicator, scale } = entry
    if (indicator.instance.scaleLabels === false || indicator.notice) continue
    const onPrice = layer.placementOf(indicator) === 'overlay'
    // A pane indicator moved over the price chart has no axis of its own.
    if (onPrice && indicator.definition.placement !== 'overlay') continue
    const key = onPrice ? 'main' : indicator.instance.uid
    const group = groups.get(key) ?? { top: entry.top, bottom: entry.bottom, tags: [] }
    groups.set(key, group)
    for (const output of indicator.outputs) {
      if (output.style === 'fill' || isColorsOnly(output.style)) continue
      const value = lastPlotValue(output, readBar)
      if (value === null) continue
      const y = scale.priceToY(value)
      if (y < entry.top || y > entry.bottom) continue
      group.tags.push({ y, color: tagColour(output, value, readBar), text: layer.reading(indicator, value), name: plotTitle(output.name, indicator.definition), ...(back ? { outlined: true } : {}) })
    }
  }
  for (const [key, group] of groups) {
    // "No overlapping labels" moves them apart; off, each sits at its value.
    const placed = frame.settings.noOverlappingLabels
      ? spreadTags(group.tags, group.top, group.bottom, key === 'main' ? layer.priceTagBand?.() ?? null : null, height)
      : group.tags
    for (const tag of placed) {
      drawValueTag(ctx, frame, tag, height)
      // Indicators name labels: the name in a tag of its own, just inside the chart.
      if (frame.settings.indicatorNameLabels && tag.name) drawNameTag(ctx, frame, tag.name, tag.y, tag.color, height)
    }
    if (key === 'main') layer.mainTagBands = placed.map((tag) => ({ top: tag.y - height / 2, bottom: tag.y + height / 2 }))
  }
}

export function drawSelection(layer: IndicatorLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame, from: number, to: number): void {
  const entry = layer.plotted.find((candidate) => candidate.indicator.instance.uid === layer.selectedUid)
  if (!entry) return
  const output = entry.indicator.outputs.find((candidate) => candidate.style !== 'fill' && !isColorsOnly(candidate.style))
  if (!output) return
  const step = Math.max(1, Math.round(36 / Math.max(1, frame.ts.barSpacing())))
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, entry.top, frame.plotWidth, entry.bottom - entry.top)
  ctx.clip()
  ctx.fillStyle = frame.colors.bg
  ctx.strokeStyle = output.color
  ctx.lineWidth = 1
  const end = Math.min(to, output.values.length - 1)
  for (let index = Math.max(0, from - (from % step)); index <= end; index += step) {
    const value = output.values[index]
    if (!valid(value)) continue
    const x = Math.round(frame.ts.centerX(index))
    const y = Math.round(entry.scale.priceToY(value))
    ctx.fillRect(x - 2.5, y - 2.5, 5, 5)
    ctx.strokeRect(x - 2.5, y - 2.5, 5, 5)
  }
  ctx.restore()
}

export function drawDragTarget(layer: IndicatorLayer, ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void {
  const drag = layer.drag
  if (!drag?.active) return
  const indicator = layer.computed.find((entry) => entry.instance.uid === drag.uid)
  if (!indicator) return
  const target = layer.dropTarget(drag.y)
  if (target === layer.placementOf(indicator)) return
  const mainBottom = frame.plotTop + frame.plotHeight
  const hasPanes = frame.contentHeight - frame.plotHeight >= 1
  const top = target === 'overlay' ? frame.plotTop : hasPanes ? mainBottom : mainBottom - NEW_PANE_STRIP
  const bottom = target === 'overlay' ? mainBottom : hasPanes ? frame.contentHeight : mainBottom
  ctx.save()
  ctx.fillStyle = 'rgba(41, 98, 255, 0.10)'
  ctx.fillRect(0, top, frame.plotWidth, bottom - top)
  ctx.strokeStyle = 'rgba(41, 98, 255, 0.85)'
  ctx.setLineDash([5, 4])
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, top + 0.5, frame.plotWidth - 1, bottom - top - 1)
  ctx.setLineDash([])
  const label = target === 'overlay' ? `Move ${indicator.label} to the main chart` : `Move ${indicator.label} to a new pane`
  ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(label).width + 20
  const centerY = top + (bottom - top) / 2
  ctx.fillStyle = 'rgba(41, 98, 255, 0.92)'
  ctx.beginPath()
  ctx.roundRect(frame.plotWidth / 2 - width / 2, centerY - 13, width, 26, 4)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, frame.plotWidth / 2, centerY)
  ctx.restore()
}
