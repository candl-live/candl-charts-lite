import { formatPrice } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import { createDefaultFibonacciExtensionLevels, normalizeFibonacciLevels } from '../fibonacci'
import type { FibonacciExtensionDrawing } from '../types'
import { applyLevelsPatch, fibLineColor, fibZoneColor, formatFibExtensionLevel, hasValidLevels } from './fibonacci-shared'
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

function fibonacciExtensionGeometry(drawing: FibonacciExtensionDrawing, frame: SurfaceFrame) {
  const aX = frame.timeToX(drawing.a.time)
  const cX = frame.timeToX(drawing.c.time)
  const levels = normalizeFibonacciLevels(drawing.levels)
  return {
    a: { x: aX, y: frame.priceToY(drawing.a.price) },
    b: { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price) },
    c: { x: cX, y: frame.priceToY(drawing.c.price) },
    left: drawing.extendLeft ? 0 : Math.min(aX, cX),
    right: drawing.extendRight ? frame.plotWidth : Math.max(aX, cX),
    levels: levels.map((level) => {
      const ratio = level.value / 100
      const price = drawing.c.price + (drawing.b.price - drawing.a.price) * ratio
      return { ...level, ratio, price, y: frame.priceToY(price) }
    }),
  }
}

function drawFibonacciExtension(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: FibonacciExtensionDrawing,
  pricePrecision: number,
): void {
  const geometry = fibonacciExtensionGeometry(drawing, frame)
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
  drawSegment(ctx, geometry.b.x, geometry.b.y, geometry.c.x, geometry.c.y)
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

  if (width < 72) return
  ctx.save()
  ctx.globalAlpha = Math.max(0.78, drawing.lineOpacity)
  ctx.setLineDash([])
  ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  for (const level of geometry.levels) {
    if (!level.visible) continue
    const label = `${formatFibExtensionLevel(level.value)}  ${formatPrice(level.price, pricePrecision)}`
    ctx.fillStyle = frame.colors.text
    ctx.fillText(label, geometry.right - 4, level.y - 4)
  }
  ctx.restore()
}

/** The a→b leg of an extension that is still being drawn, without its levels. */
function drawExtensionTrendPreview(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: FibonacciExtensionDrawing,
): void {
  ctx.save()
  ctx.globalAlpha = drawing.lineOpacity
  ctx.strokeStyle = drawing.lineColor
  ctx.lineWidth = drawing.lineWidth
  setLineStyle(ctx, drawing.lineStyle)
  drawSegment(
    ctx,
    frame.timeToX(drawing.a.time), frame.priceToY(drawing.a.price),
    frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price),
  )
  ctx.restore()
}

/** The second stage of placement: the retracement b→c is long enough to keep. */
function fibonacciExtensionHasRetracement(drawing: FibonacciExtensionDrawing, frame: SurfaceFrame | null): boolean {
  if (!frame) return false
  return pointsDistance(frame, drawing.b, drawing.c) >= 4
}

export const fibonacciExtensionTool: DrawingToolModule<FibonacciExtensionDrawing> = {
  kind: 'fibonacci-extension',
  label: 'Fibonacci Extension',
  icon: '<path d="M6.39 16.71L9.61 10.29M11.39 10.29L12.61 12.71M15.5 14.5H20.5M14.5 8.5H20.5M14.5 4.5H20.5"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="10.5" cy="8.5" r="2"/><circle cx="13.5" cy="14.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'fibonacci-extension',
      a: point,
      b: { ...point },
      c: { ...point },
      ...DEFAULT_DRAWING_FILL,
      multicolor: true,
      levels: createDefaultFibonacciExtensionLevels(),
    }
  },

  // The measured move a→b first (a drag, or two presses), then a press for c.
  draft: {
    initialStage: 'trend',
    press(draft, stage, context) {
      if (stage === 'trend') {
        if (context.hasSize(draft)) {
          draft.c = { ...draft.b }
          return { stage: 'retracement', commit: false }
        }
        return { stage, commit: false }
      }
      return { stage, commit: stage === 'retracement' && fibonacciExtensionHasRetracement(draft, context.frame) }
    },
    release(draft, stage, moved, context) {
      if (stage === 'trend' && moved && context.hasSize(draft)) {
        draft.c = { ...draft.b }
        return 'retracement'
      }
      return stage
    },
  },

  updateDraft(drawing, point, stage) {
    if (stage === 'retracement') drawing.c = point
    else {
      drawing.b = point
      drawing.c = { ...point }
    }
  },

  // While the measured move is still being drawn, show only that leg — the
  // projected levels have nothing to project from until b is committed.
  renderDraft(ctx, frame, drawing, stage) {
    if (stage !== 'trend') return false
    drawExtensionTrendPreview(ctx, frame, drawing)
    return true
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    drawFibonacciExtension(ctx, frame, drawing, context.precision)
  },

  handles(drawing, frame) {
    return [
      { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' },
      { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' },
      { x: frame.timeToX(drawing.c.time), y: frame.priceToY(drawing.c.price), role: 'c' },
    ]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
    else if (role === 'c') drawing.c = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
    drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
    drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
  },

  hitTest(drawing, frame, x, y) {
    const geometry = fibonacciExtensionGeometry(drawing, frame)
    const levelHit = geometry.levels.some((level) => (
      pointSegmentDistance(x, y, geometry.left, level.y, geometry.right, level.y) <= LINE_HIT_RADIUS
    ))
    const constructionHit = Math.min(
      pointSegmentDistance(x, y, geometry.a.x, geometry.a.y, geometry.b.x, geometry.b.y),
      pointSegmentDistance(x, y, geometry.b.x, geometry.b.y, geometry.c.x, geometry.c.y),
    ) <= LINE_HIT_RADIUS
    const top = Math.min(...geometry.levels.map((level) => level.y))
    const bottom = Math.max(...geometry.levels.map((level) => level.y))
    return constructionHit || levelHit || (x >= geometry.left && x <= geometry.right && y >= top && y <= bottom)
  },

  applyStylePatch(drawing, patch) {
    applyFillPatch(drawing, patch)
    applyLevelsPatch(drawing, patch)
    applyExtendPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a)
      && isPoint(value.b)
      && isPoint(value.c)
      && isStrictColor(value.fillColor)
      && typeof value.fillOpacity === 'number'
      && hasValidLevels(value)
  },
}
