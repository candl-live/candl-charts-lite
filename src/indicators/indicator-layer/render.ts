import { drawGridRows } from '../../chart/grid'
import { PriceScale, paneAxisFormatter } from '../../chart/scales'
import { scaleFont } from '../../chart/themes'
import type { SurfaceFrame } from '../../surface/types'
import type { ComputedIndicator } from '../runtime'
import { isColorsOnly, type IndicatorOutput } from '../types'
import { drawShapes } from '../shapes-render'
import type { ScaleAdjust } from './types'

/**
 * The tints an indicator puts behind its bars (bgcolor): each tinted bar a band of its width, the full height of where
 * the indicator draws. The bands' edges are rounded alike, so neighbours meet without a seam or an overlap.
 */
export function drawBackgroundTints(ctx: CanvasRenderingContext2D, indicator: ComputedIndicator, from: number, to: number, frame: SurfaceFrame, top: number, height: number): void {
  if (height <= 0) return
  const half = frame.ts.barSpacing() / 2
  for (const output of indicator.outputs) {
    if (output.style !== 'bgcolor' || !output.colors) continue
    const end = Math.min(to, output.colors.length - 1)
    for (let i = Math.max(0, from); i <= end; i++) {
      const color = output.colors[i]
      if (!color) continue
      const left = Math.round(frame.ts.centerX(i) - half)
      const right = Math.round(frame.ts.centerX(i) + half)
      if (right <= left) continue
      ctx.fillStyle = color
      ctx.fillRect(left, top, right - left, height)
    }
  }
}

export function drawPane(
  ctx: CanvasRenderingContext2D,
  indicator: ComputedIndicator,
  from: number,
  to: number,
  frame: SurfaceFrame,
  top: number,
  height: number,
  /** Above the price chart: the line under it parts it from the price chart. */
  abovePrice = false,
  adjust?: ScaleAdjust,
  /** How its axis labels read; by default, one set of decimals for the axis. */
  format?: (value: number) => string,
  /** The last candle: where a plot's price line takes its value. */
  lastBar = to,
): PriceScale | null {
  if (height <= 0) return null
  const scale = paneScale(indicator, from, to, top, height, adjust)
  ctx.save()
  // Chart settings > Canvas: the pane separators' colour, and the horizontal grid.
  ctx.fillStyle = frame.colors.separator
  if (top >= 1) ctx.fillRect(0, Math.round(top), frame.width, 1)
  if (abovePrice) ctx.fillRect(0, Math.round(top + height) - 1, frame.width, 1)
  if (frame.settings.gridHorizontal) {
    drawGridRows(ctx, frame.colors.grid, scale.ticks().map((tick) => scale.priceToY(tick)), 0, frame.plotWidth, frame.settings.gridHorizontalStyle)
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top + 1, frame.plotWidth, Math.max(0, height - 1))
  ctx.clip()
  drawBackgroundTints(ctx, indicator, from, to, frame, top + 1, Math.max(0, height - 1))
  drawLevels(ctx, indicator, frame, scale, 0, frame.plotWidth)
  for (const output of indicator.outputs) drawIndicatorOutput(ctx, output, from, to, frame, scale)
  for (const output of indicator.outputs) if (output.priceLine) drawPlotPriceLine(ctx, output, frame, scale, lastBar)
  if (indicator.shapes) drawShapes(ctx, indicator.shapes, frame, scale, from, to, null, frame.plotWidth, { top: top + 1, height: Math.max(0, height - 1) })
  ctx.restore()

  ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
  ctx.textAlign = 'left'
  ctx.fillStyle = frame.colors.mutedText
  // Level lines (RSI's 30 and 70) are labelled on the axis, and scale ticks
  // too close to one give way. Panes are short, so ticks come every ~30px
  // (the price chart's 45px left a 120px pane with a single label).
  const ticks = scale.ticks(0, PANE_TICK_SPACING)
  const label = format ?? paneAxisFormatter(ticks)
  const labelled: number[] = []
  for (const level of indicator.levels ?? []) {
    const y = scale.priceToY(level.value)
    if (y < top + 9 || y > top + height - 9) continue
    labelled.push(y)
    ctx.fillText(label(level.value), frame.plotWidth + 7, y)
  }
  for (const tick of ticks) {
    const y = scale.priceToY(tick)
    if (y < top + 9 || y > top + height - 9) continue
    if (labelled.some((other) => Math.abs(other - y) < 13)) continue
    labelled.push(y)
    ctx.fillText(label(tick), frame.plotWidth + 7, y)
  }
  ctx.restore()
  return scale
}

/** Roughly how far apart (px) an indicator pane's axis labels are. */
export const PANE_TICK_SPACING = 30


export function adjusted(top: number, height: number, lo: number, hi: number, adjust?: ScaleAdjust): PriceScale {
  if (!adjust) return new PriceScale(top, height, lo, hi)
  const mid = (lo + hi) / 2 + adjust.offset * (hi - lo)
  const half = ((hi - lo) / 2) * adjust.zoom
  return new PriceScale(top, height, mid - half, mid + half)
}

export function paneScale(indicator: ComputedIndicator, from: number, to: number, top: number, height: number, adjust?: ScaleAdjust): PriceScale {
  const fixed = indicator.definition.range
  if (fixed) return adjusted(top, height, fixed[0], fixed[1], adjust)
  let min = Infinity
  let max = -Infinity
  let histogram = false
  for (const output of indicator.outputs) {
    if (isColorsOnly(output.style)) continue
    if ((output.style ?? 'line') === 'histogram') histogram = true
    const end = Math.min(to, output.values.length - 1)
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (value === null || !Number.isFinite(value)) continue
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  for (const level of indicator.levels ?? []) {
    min = Math.min(min, level.value)
    max = Math.max(max, level.value)
  }
  if (histogram) {
    if (min > 0) min = 0
    if (max < 0) max = 0
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0
    max = 1
  }
  if (min === max) {
    const padding = Math.abs(min) * 0.01 || 1
    min -= padding
    max += padding
  }
  const padding = (max - min) * 0.08
  return adjusted(top, height, min - padding, max + padding, adjust)
}

export const DASHES: Record<'solid' | 'dashed' | 'dotted', number[]> = { solid: [], dashed: [4, 4], dotted: [1, 3] }

/** Level fills, then level lines: drawn under the plots. */
export function drawLevels(ctx: CanvasRenderingContext2D, indicator: ComputedIndicator, frame: SurfaceFrame, scale: PriceScale, x0: number, x1: number): void {
  const fills = indicator.levelFills ?? []
  const levels = indicator.levels ?? []
  if (fills.length === 0 && levels.length === 0) return
  ctx.save()
  for (const fill of fills) {
    const y0 = scale.priceToY(fill.from)
    const y1 = scale.priceToY(fill.to)
    ctx.globalAlpha = fill.opacity
    ctx.fillStyle = fill.color
    ctx.fillRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0))
  }
  ctx.globalAlpha = 1
  ctx.lineWidth = 1
  for (const level of levels) {
    const y = Math.round(scale.priceToY(level.value)) + 0.5
    ctx.strokeStyle = level.color ?? frame.colors.mutedText
    ctx.globalAlpha = level.color ? 1 : 0.55
    ctx.setLineDash(DASHES[level.dash])
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
  }
  ctx.restore()
}

export function drawIndicatorOutput(
  ctx: CanvasRenderingContext2D,
  output: IndicatorOutput,
  from: number,
  to: number,
  frame: SurfaceFrame,
  scale: PriceScale,
): void {
  const style = output.style ?? 'line'
  // Colors for the candles or the background, drawn by them (see drawBackgroundTints).
  if (isColorsOnly(style)) return
  const end = Math.min(to, output.values.length - 1)
  if (style === 'circles' || style === 'cross') {
    const r = Math.max(1.5, Math.min(3, frame.ts.barSpacing() * 0.25))
    ctx.save()
    ctx.lineWidth = output.lineWidth ?? 1.5
    // The colour is set when it changes, not on every mark.
    let current: string | null = null
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      const x = frame.ts.centerX(index)
      const y = scale.priceToY(value)
      const color = output.colors?.[index] ?? output.color
      if (color !== current) {
        current = color
        ctx.fillStyle = color
        ctx.strokeStyle = color
      }
      if (style === 'circles') {
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.moveTo(x - r, y)
        ctx.lineTo(x + r, y)
        ctx.moveTo(x, y - r)
        ctx.lineTo(x, y + r)
        ctx.stroke()
      }
    }
    ctx.restore()
    return
  }
  if (style === 'columns') {
    const width = Math.max(1, Math.floor(frame.ts.barSpacing() * 0.8))
    const bottom = scale.bottom
    let current: string | null = null
    for (let index = Math.max(0, from); index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      const color = output.colors?.[index] ?? output.color
      if (color !== current) ctx.fillStyle = current = color
      fillBar(ctx, frame.ts.centerX(index) - width / 2, width, Math.min(bottom, scale.priceToY(value)), bottom, true)
    }
    return
  }
  if (style === 'fill') {
    const other = output.fillTo
    if (!other) return
    ctx.save()
    ctx.globalAlpha = output.fillOpacity ?? 0.15
    ctx.fillStyle = output.color
    let index = Math.max(0, from)
    while (index <= end) {
      if (!valid(output.values[index]) || !valid(other[index])) {
        index += 1
        continue
      }
      let last = index
      while (last + 1 <= end && valid(output.values[last + 1]) && valid(other[last + 1])) last += 1
      ctx.beginPath()
      ctx.moveTo(frame.ts.centerX(index), scale.priceToY(output.values[index] as number))
      for (let cursor = index + 1; cursor <= last; cursor += 1) ctx.lineTo(frame.ts.centerX(cursor), scale.priceToY(output.values[cursor] as number))
      for (let cursor = last; cursor >= index; cursor -= 1) ctx.lineTo(frame.ts.centerX(cursor), scale.priceToY(other[cursor] as number))
      ctx.closePath()
      ctx.fill()
      index = last + 1
    }
    ctx.restore()
    return
  }
  if (style === 'histogram') {
    const width = Math.max(1, Math.floor(frame.ts.barSpacing() * 0.6))
    const zero = Math.min(Math.max(scale.priceToY(0), scale.top), scale.bottom)
    const upColor = output.upColor ?? output.color
    const downColor = output.downColor ?? output.color
    const first = Math.max(0, from)
    const colors = output.colors
    if (!colors && upColor !== downColor) {
      // Bars don't overlap, so all the ones above zero go in one colour, then all the ones below in the other:
      // two colour changes a frame, not one a bar.
      for (const up of [true, false]) {
        ctx.fillStyle = up ? upColor : downColor
        for (let index = first; index <= end; index += 1) {
          const value = output.values[index]
          if (!valid(value) || (value >= 0) !== up) continue
          fillBar(ctx, frame.ts.centerX(index) - width / 2, width, scale.priceToY(value), zero, up)
        }
      }
      return
    }
    let current: string | null = null
    for (let index = first; index <= end; index += 1) {
      const value = output.values[index]
      if (!valid(value)) continue
      const color = colors?.[index] ?? (value >= 0 ? upColor : downColor)
      if (color !== current) ctx.fillStyle = current = color
      fillBar(ctx, frame.ts.centerX(index) - width / 2, width, scale.priceToY(value), zero, value >= 0)
    }
    return
  }
  const start = Math.max(0, from - 1)
  const last = Math.min(output.values.length - 1, to + 1)
  // "Line" joins the values either side of a gap; "Line with breaks" breaks there.
  const bridge = output.bridgeGaps === true
  if (style === 'area') drawAreaShade(ctx, output, start, last, frame, scale, bridge)
  ctx.lineWidth = output.lineWidth ?? 1.5
  ctx.lineJoin = 'round'
  ctx.lineCap = output.lineStyle && output.lineStyle !== 'solid' ? 'butt' : 'round'
  ctx.setLineDash(output.lineStyle ? DASHES[output.lineStyle] : [])
  const step = style === 'stepline'
  // A segment takes the color of the bar it ends on; runs of one color share a path.
  let pathColor: string | null = null
  // The point before, as two numbers (no object a point a frame).
  let joined = false
  let prevX = 0
  let prevY = 0
  ctx.beginPath()
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) {
      if (!bridge) joined = false
      continue
    }
    const x = frame.ts.centerX(index)
    const y = scale.priceToY(value)
    const color = output.colors?.[index] ?? output.color
    if (color !== pathColor) {
      if (pathColor !== null) {
        ctx.strokeStyle = pathColor
        ctx.stroke()
      }
      ctx.beginPath()
      pathColor = color
      if (joined) ctx.moveTo(prevX, prevY)
    }
    if (joined) {
      // stepline: hold the previous value until this bar, then jump.
      if (step) ctx.lineTo(x, prevY)
      ctx.lineTo(x, y)
    } else ctx.moveTo(x, y)
    joined = true
    prevX = x
    prevY = y
  }
  if (pathColor !== null) {
    ctx.strokeStyle = pathColor
    ctx.stroke()
  }
  ctx.setLineDash([])
  if (output.diamonds) drawStepDiamonds(ctx, output, start, last, frame, scale)
}

/** How strongly an Area plot shades the space under its line. */
export const AREA_SHADE = 0.2

/** An Area plot's shading, from its line down to the bottom of its pane, run by
 *  run (or across gaps when it bridges them). */
export function drawAreaShade(ctx: CanvasRenderingContext2D, output: IndicatorOutput, start: number, last: number, frame: SurfaceFrame, scale: PriceScale, bridge: boolean): void {
  ctx.save()
  ctx.globalAlpha = AREA_SHADE
  ctx.fillStyle = output.color
  const bottom = scale.bottom
  // A run is drawn as it goes: down from its first point's foot, along its points, and closed at its last point's foot.
  let points = 0
  let lastX = 0
  const flush = (): void => {
    if (points > 1) {
      ctx.lineTo(lastX, bottom)
      ctx.closePath()
      ctx.fill()
    }
    points = 0
  }
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) {
      if (!bridge) flush()
      continue
    }
    const x = frame.ts.centerX(index)
    const y = scale.priceToY(value)
    if (points === 0) {
      ctx.beginPath()
      ctx.moveTo(x, bottom)
    }
    ctx.lineTo(x, y)
    points += 1
    lastX = x
  }
  flush()
  ctx.restore()
}

/** "Step line with diamonds": a diamond on each bar where the value steps. */
export function drawStepDiamonds(ctx: CanvasRenderingContext2D, output: IndicatorOutput, start: number, last: number, frame: SurfaceFrame, scale: PriceScale): void {
  const r = Math.max(2.5, Math.min(4, frame.ts.barSpacing() * 0.3))
  let before: number | null = null
  ctx.save()
  for (let index = start; index <= last; index += 1) {
    const value = output.values[index]
    if (!valid(value)) continue
    if (before !== null && value !== before) {
      const x = frame.ts.centerX(index)
      const y = scale.priceToY(value)
      ctx.fillStyle = output.colors?.[index] ?? output.color
      ctx.beginPath()
      ctx.moveTo(x, y - r)
      ctx.lineTo(x + r, y)
      ctx.lineTo(x, y + r)
      ctx.lineTo(x - r, y)
      ctx.closePath()
      ctx.fill()
    }
    before = value
  }
  ctx.restore()
}

/** A plot's value on its last bar (or before, where it has none there). */
export function lastPlotValue(output: IndicatorOutput, lastBar: number): number | null {
  for (let index = Math.min(lastBar, output.values.length - 1); index >= 0; index -= 1) {
    const value = output.values[index]
    if (valid(value)) return value
  }
  return null
}

/** "Price line": a dotted line across the chart at the plot's last value. */
export function drawPlotPriceLine(ctx: CanvasRenderingContext2D, output: IndicatorOutput, frame: SurfaceFrame, scale: PriceScale, lastBar: number): void {
  const value = lastPlotValue(output, lastBar)
  if (value === null) return
  const y = Math.round(scale.priceToY(value)) + 0.5
  ctx.save()
  ctx.strokeStyle = output.color
  ctx.lineWidth = 1
  ctx.setLineDash([2, 3])
  ctx.beginPath()
  ctx.moveTo(0, y)
  ctx.lineTo(frame.plotWidth, y)
  ctx.stroke()
  ctx.restore()
}

/** A bar from `baseY` to `tipY` with both ends snapped to whole pixels, so
 *  every bar stands on the same baseline (snapping its top and its height
 *  apart left some a pixel above or below the rest). One too short to see
 *  still shows a pixel, on its own side of the baseline (`up`: above it). */
export function fillBar(ctx: CanvasRenderingContext2D, left: number, width: number, tipY: number, baseY: number, up: boolean): void {
  const tip = Math.round(tipY)
  const base = Math.round(baseY)
  const height = Math.max(1, Math.abs(base - tip))
  ctx.fillRect(Math.round(left), tip < base || (tip === base && up) ? base - height : base, width, height)
}

export function valid(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value)
}
