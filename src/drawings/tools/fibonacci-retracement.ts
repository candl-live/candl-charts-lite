import { fillTextWithHalo } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import { createDefaultFibonacciLevels, normalizeFibonacciLevels } from '../fibonacci'
import type { FibonacciRetracementDrawing } from '../types'
import { applyLevelsPatch, fibLineColor, fibZoneColor, hasValidLevels } from './fibonacci-shared'
import {
  applyExtendPatch,
  applyFillPatch,
  drawSegment,
  isPoint,
  LINE_HIT_RADIUS,
  pointsDistance,
  pointSegmentDistance,
  setLineStyle,
  shiftPoint,
} from './shared'
import type { DrawingToolModule } from './types'
import { isColor as isStrictColor } from '../../core/color'

export function fibonacciGeometry(drawing: FibonacciRetracementDrawing, frame: SurfaceFrame) {
  const aX = frame.timeToX(drawing.a.time)
  const bX = frame.timeToX(drawing.b.time)
  const levels = normalizeFibonacciLevels(drawing.levels)
  return {
    a: { x: aX, y: frame.priceToY(drawing.a.price) },
    b: { x: bX, y: frame.priceToY(drawing.b.price) },
    left: drawing.extendLeft ? 0 : Math.min(aX, bX),
    right: drawing.extendRight ? frame.plotWidth : Math.max(aX, bX),
    levels: levels.map((level) => {
      const ratio = level.value / 100
      // Measured back from b on new drawings (0% at the second point).
      const [from, to] = drawing.zeroAtEnd === true ? [drawing.b, drawing.a] : [drawing.a, drawing.b]
      const price = from.price + (to.price - from.price) * ratio
      return { ...level, ratio, price, y: frame.priceToY(price) }
    }),
  }
}

/** Labels show once the levels are this wide; 12px type, about 7px a character. */
const LABEL_MIN_WIDTH = 72
const LABEL_HEIGHT = 14
const LABEL_CHAR_WIDTH = 7

function labelText(level: { value: number; price: number }, precision: number): string {
  return `${formatFibLevel(level.value)}  ${formatPrice(level.price, precision)}`
}

function formatFibLevel(value: number): string {
  const rounded = Math.round(value * 1000) / 1000
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : String(rounded)}%`
}

function drawFibonacciRetracement(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: FibonacciRetracementDrawing,
  pricePrecision: number,
): void {
  const geometry = fibonacciGeometry(drawing, frame)
  const width = Math.max(1, geometry.right - geometry.left)
  const visibleLevels = geometry.levels.filter((level) => level.visible)

  for (let index = 0; index < visibleLevels.length - 1 && drawing.fillsHidden !== true; index += 1) {
    const current = visibleLevels[index]
    const next = visibleLevels[index + 1]
    if (current.fillOpacity <= 0) continue
    ctx.globalAlpha = current.fillOpacity
    ctx.fillStyle = fibZoneColor(drawing, current)
    ctx.fillRect(geometry.left, Math.min(current.y, next.y), width, Math.max(1, Math.abs(next.y - current.y)))
  }

  ctx.save()
  ctx.globalAlpha = Math.min(0.4, drawing.lineOpacity * 0.4)
  ctx.strokeStyle = frame.colors.mutedText
  ctx.lineWidth = Math.max(1, drawing.lineWidth * 0.75)
  ctx.setLineDash([2, 5])
  drawSegment(ctx, geometry.a.x, geometry.a.y, geometry.b.x, geometry.b.y)
  ctx.restore()

  ctx.globalAlpha = drawing.lineOpacity
  ctx.lineWidth = drawing.lineWidth
  setLineStyle(ctx, drawing.lineStyle)
  for (const level of geometry.levels) {
    if (drawing.linesHidden === true) break
    if (!level.visible) continue
    ctx.strokeStyle = fibLineColor(drawing, level)
    drawSegment(ctx, geometry.left, level.y, geometry.right, level.y)
  }
  if (drawing.linesHidden === true) return

  if (width < LABEL_MIN_WIDTH) return
  ctx.save()
  ctx.globalAlpha = Math.max(0.78, drawing.lineOpacity)
  ctx.setLineDash([])
  ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  for (const level of geometry.levels) {
    if (!level.visible) continue
    const label = labelText(level, pricePrecision)
    const labelX = geometry.right - 4
    const labelY = level.y - 4
    ctx.fillStyle = frame.colors.text
    fillTextWithHalo(ctx, label, labelX, labelY, frame.colors.bg)
  }
  ctx.restore()
}

export const fibonacciRetracementTool: DrawingToolModule<FibonacciRetracementDrawing> = {
  kind: 'fibonacci-retracement',
  label: 'Fibonacci Retracement',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="3.5,10.5 20.5,10.5 20.5,13.5 3.5,13.5"/></g><g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M7.79 16.97L16.21 7.03"/></g><path d="M3.5 5.5H15.5M19.5 5.5H20.5M3.5 10.5H20.5M3.5 13.5H20.5M3.5 18.5H4.5M8.5 18.5H20.5"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="17.5" cy="5.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'fibonacci-retracement',
      a: point,
      b: { ...point },
      zeroAtEnd: true,
      ...DEFAULT_DRAWING_FILL,
      multicolor: true,
      levels: createDefaultFibonacciLevels(),
    }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    drawFibonacciRetracement(ctx, frame, drawing, context.precision)
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  },

  // What's painted is what's picked: the visible levels' lines (unless lines
  // are off) and labels, the dashed trend line, and only the zones that are
  // filled. A hidden level, or a zone with its fill off, is empty chart.
  hitTest(drawing, frame, x, y) {
    const geometry = fibonacciGeometry(drawing, frame)
    const visible = geometry.levels.filter((level) => level.visible)
    if (pointSegmentDistance(x, y, geometry.a.x, geometry.a.y, geometry.b.x, geometry.b.y) <= LINE_HIT_RADIUS) return true
    if (drawing.linesHidden !== true) {
      if (visible.some((level) => pointSegmentDistance(x, y, geometry.left, level.y, geometry.right, level.y) <= LINE_HIT_RADIUS)) return true
      if (geometry.right - geometry.left >= LABEL_MIN_WIDTH && visible.some((level) => {
        // A label ends 4px short of the right end, its bottom 4px over the line.
        const width = labelText(level, 2).length * LABEL_CHAR_WIDTH
        return x >= geometry.right - 4 - width && x <= geometry.right && y >= level.y - 4 - LABEL_HEIGHT && y <= level.y
      })) return true
    }
    if (drawing.fillsHidden === true || x < geometry.left || x > geometry.right) return false
    for (let index = 0; index < visible.length - 1; index += 1) {
      const current = visible[index]
      const next = visible[index + 1]
      if (current.fillOpacity > 0 && y >= Math.min(current.y, next.y) && y <= Math.max(current.y, next.y)) return true
    }
    return false
  },

  applyStylePatch(drawing, patch) {
    applyFillPatch(drawing, patch)
    applyLevelsPatch(drawing, patch)
    applyExtendPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a)
      && isPoint(value.b)
      && isStrictColor(value.fillColor)
      && typeof value.fillOpacity === 'number'
      && hasValidLevels(value)
  },
}
