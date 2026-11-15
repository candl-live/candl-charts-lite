import { blend, ensureContrast, fillTextWithHalo } from '../../chart/contrast'
import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import { createDefaultFibonacciTimeZoneLevels, normalizeFibonacciLevels } from '../fibonacci'
import type { FibonacciTimeZonesDrawing } from '../types'
import { applyLevelsPatch, fibLineColor, fibZoneColor, formatFibExtensionLevel, hasValidLevels } from './fibonacci-shared'
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointSegmentDistance, shiftPoint } from './shared'
import type { DrawingToolModule } from './types'
import { isColor as isStrictColor } from '../../core/color'

/** X positions (may extend past the plot; callers clip) of every zone line. */
function fibonacciTimeZoneXs(drawing: FibonacciTimeZonesDrawing, frame: SurfaceFrame): number[] {
  const xa = frame.timeToX(drawing.a.time)
  const xb = frame.timeToX(drawing.b.time)
  const unit = xb - xa
  if (!Number.isFinite(unit) || Math.abs(unit) < 1e-6) return [xa]
  return normalizeFibonacciLevels(drawing.levels, createDefaultFibonacciTimeZoneLevels)
    .filter((level) => level.visible)
    .map((level) => xa + unit * (level.value / 100))
    .filter((x) => x >= -4 && x <= frame.plotWidth + 4)
}

function drawFibonacciTimeZones(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: FibonacciTimeZonesDrawing,
): void {
  const xa = frame.timeToX(drawing.a.time)
  const xb = frame.timeToX(drawing.b.time)
  const unit = xb - xa
  const levels = normalizeFibonacciLevels(drawing.levels, createDefaultFibonacciTimeZoneLevels)
  const xOf = (ratio: number): number => (
    Math.abs(unit) < 1e-6 ? (ratio === 0 ? xa : Number.NaN) : xa + unit * (ratio / 100)
  )
  const zones = levels
    .filter((level) => level.visible)
    .map((level) => ({ level, x: xOf(level.value) }))
    .filter((zone) => Number.isFinite(zone.x))

  /** What the chart shows at `x`: a zone's band laid over it, or the chart itself. */
  const bandBehind = (x: number): string => {
    if (drawing.fillsHidden === true) return frame.colors.bg
    for (let index = 0; index < zones.length - 1; index += 1) {
      const current = zones[index]
      const next = zones[index + 1]
      if (current.level.fillOpacity > 0 && x >= Math.min(current.x, next.x) && x <= Math.max(current.x, next.x)) {
        return blend(fibZoneColor(drawing, current.level), frame.colors.bg, current.level.fillOpacity)
      }
    }
    return frame.colors.bg
  }

  ctx.save()
  // Bands between consecutive zones, so the widening rhythm reads at a glance.
  if (drawing.fillsHidden !== true) {
    for (let index = 0; index < zones.length - 1; index += 1) {
      const current = zones[index]
      const next = zones[index + 1]
      if (current.level.fillOpacity <= 0) continue
      const left = Math.min(current.x, next.x)
      const width = Math.abs(next.x - current.x)
      if (left > frame.plotWidth || left + width < 0) continue
      ctx.globalAlpha = current.level.fillOpacity
      ctx.fillStyle = fibZoneColor(drawing, current.level)
      ctx.fillRect(left, 0, Math.max(1, width), frame.plotHeight)
    }
  }
  ctx.globalAlpha = drawing.lineOpacity
  // Zone verticals with their sequence number at the bottom.
  ctx.font = '10px -apple-system, system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  for (const zone of zones) {
    if (drawing.linesHidden === true) break
    if (zone.x < -4 || zone.x > frame.plotWidth + 4) continue
    ctx.globalAlpha = drawing.lineOpacity
    ctx.strokeStyle = fibLineColor(drawing, zone.level)
    drawSegment(ctx, zone.x, 0, zone.x, frame.plotHeight)
    // The label reads at full strength, in the level's colour shaded until it
    // stands out from the band it sits on (a yellow level on the light theme
    // otherwise fades into its own tint).
    ctx.globalAlpha = 1
    ctx.fillStyle = ensureContrast(fibLineColor(drawing, zone.level), bandBehind(zone.x + 3))
    fillTextWithHalo(ctx, formatFibExtensionLevel(zone.level.value), zone.x + 3, frame.plotHeight - 3, bandBehind(zone.x + 3))
  }
  // Base-interval construction segment, drawn quieter than the zone lines.
  ctx.globalAlpha = drawing.lineOpacity * 0.55
  ctx.setLineDash([4, 4])
  drawSegment(
    ctx,
    xa, frame.priceToY(drawing.a.price),
    xb, frame.priceToY(drawing.b.price),
  )
  ctx.restore()
}

export const fibonacciTimeZonesTool: DrawingToolModule<FibonacciTimeZonesDrawing> = {
  kind: 'fibonacci-time-zones',
  label: 'Fibonacci Time Zones',
  icon: '<path d="M5.5 3.5V20.5M7.5 3.5V20.5M9.5 3.5V20.5M13.5 3.5V20.5M19.5 3.5V20.5"/>',
  placement: 'draft',

  create(base, point) {
    return {
      ...base,
      kind: 'fibonacci-time-zones',
      a: point,
      b: { ...point },
      ...DEFAULT_DRAWING_FILL,
      fillOpacity: 0.08,
      multicolor: true,
      levels: createDefaultFibonacciTimeZoneLevels(),
    }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    // The base interval lives on the time axis; a purely vertical drag has no size.
    return Math.abs(frame.timeToX(drawing.b.time) - frame.timeToX(drawing.a.time)) >= 4
  },

  render(ctx, frame, drawing) {
    drawFibonacciTimeZones(ctx, frame, drawing)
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

  hitTest(drawing, frame, x, y) {
    const lineHit = fibonacciTimeZoneXs(drawing, frame).some((zoneX) => Math.abs(zoneX - x) <= LINE_HIT_RADIUS)
    const constructionHit = pointSegmentDistance(
      x, y,
      frame.timeToX(drawing.a.time), frame.priceToY(drawing.a.price),
      frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price),
    ) <= LINE_HIT_RADIUS
    return lineHit || constructionHit
  },

  // Zones aren't a filled drawing: only their level-table flags patch.
  applyStylePatch(drawing, patch) {
    applyLevelsPatch(drawing, patch)
  },

  isPersisted(value) {
    return isPoint(value.a)
      && isPoint(value.b)
      && (value.fillColor === undefined || isStrictColor(value.fillColor))
      && (value.fillOpacity === undefined || typeof value.fillOpacity === 'number')
      && hasValidLevels(value)
  },
}
