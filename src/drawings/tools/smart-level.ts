import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SmartLevelDrawing } from '../types'
import { autoField, dropInvalid, isBoolean, isColor, isOpacity, onByDefault, type FieldCheck } from './measure-smart-settings'
import { drawSegment, isPoint, LINE_HIT_RADIUS, shiftPoint } from './shared'
import { countTouches, smartLevelZone } from './smart-math'
import { candlesKey, DrawingCache, drawTag } from './smart-shared'
import type { DrawingToolModule } from './types'

/** A new level's zone: 0.4% of its price tall (±0.2%). */
export const SMART_LEVEL_HEIGHT_PERCENT = 0.4
/** The zone's bounds in the settings, % of its price. */
export const MIN_HEIGHT_PERCENT = 0.01
export const MAX_HEIGHT_PERCENT = 20

/** Touches at which the zone is as opaque as it gets, and at which it earns a star. */
const FULL_TOUCHES = 12
const STAR_TOUCHES = 5

const touchCache = new DrawingCache<number>()

/** The level's touches, cached until its zone or the candles change. */
export function cachedTouches(drawing: SmartLevelDrawing, candles: readonly Candle[]): number {
  const { low, high } = smartLevelZone(drawing.anchor.price, drawing.heightPercent)
  return touchCache.get(drawing, `${low},${high}|${candlesKey(candles)}`, () => countTouches(candles, low, high))
}

/** "★ 6 touches". */
export function touchesLabel(touches: number): string {
  return `${touches >= STAR_TOUCHES ? '★ ' : ''}${touches} ${touches === 1 ? 'touch' : 'touches'}`
}

/** The zone's top and bottom on screen. */
function zoneYs(drawing: SmartLevelDrawing, priceToY: (price: number) => number): { top: number; bottom: number } {
  const { low, high } = smartLevelZone(drawing.anchor.price, Math.max(drawing.heightPercent, 0.0001))
  const a = priceToY(high)
  const b = priceToY(low)
  return { top: Math.min(a, b), bottom: Math.max(a, b) }
}

/**
 * Smart Level: one press drops a support/resistance zone across the chart,
 * centred on the pressed price, that scores itself by how many separate times
 * price came into it. The more touches, the more solid it's shaded.
 */
export const smartLevelTool: DrawingToolModule<SmartLevelDrawing> = {
  kind: 'smart-level',
  label: 'Smart Level',
  icon: '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="3.5,13.5 20.5,13.5 20.5,17.5 3.5,17.5"/></g><g opacity="0.6"><path d="M4.5 6.5L8.5 13.5 12 7.5 16 13.5 19.5 6.5"/></g><path d="M3.5 13.5H20.5M3.5 17.5H20.5"/><circle cx="8.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="16" cy="13.5" r="1.2" fill="currentColor" stroke="none"/>',
  placement: 'press',

  create(base, point) {
    return { ...base, kind: 'smart-level', anchor: point, heightPercent: SMART_LEVEL_HEIGHT_PERCENT }
  },

  updateDraft(drawing, point) {
    drawing.anchor = point
  },

  hasSize() {
    return true
  },

  render(ctx, frame, drawing, context) {
    const { top, bottom } = zoneYs(drawing, frame.priceToY)
    const height = Math.max(1, bottom - top)
    const touches = cachedTouches(drawing, context.candles)
    if (drawing.zoneBackground !== false) {
      ctx.fillStyle = drawing.zoneColor ?? drawing.lineColor
      ctx.globalAlpha = drawing.lineOpacity * zoneShade(touches, drawing.zoneOpacity)
      ctx.fillRect(0, top, frame.plotWidth, height)
    }
    ctx.globalAlpha = drawing.lineOpacity * 0.85
    drawSegment(ctx, 0, top, frame.plotWidth, top)
    drawSegment(ctx, 0, top + height, frame.plotWidth, top + height)
    const middle = top + height / 2
    // The touch count is the tool's main output: clear of the drawing toolbar.
    if (drawing.touchLabels !== false) drawTag(ctx, frame, (context.leftInset ?? 0) + 6, middle, touchesLabel(touches), drawing.lineColor, 'left')
    if (drawing.priceLabel !== false) drawTag(ctx, frame, frame.plotWidth - 4, middle, formatPrice(drawing.anchor.price, context.precision), drawing.lineColor, 'right')
  },

  handles(drawing, frame) {
    return [{ x: frame.timeToX(drawing.anchor.time), y: frame.priceToY(drawing.anchor.price), role: 'a' }]
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.anchor = point
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.anchor = shiftPoint(original.anchor, deltaTime, deltaPrice)
  },

  // Anywhere in the zone, or just off its edges.
  hitTest(drawing, frame, _x, y) {
    const { top, bottom } = zoneYs(drawing, frame.priceToY)
    return y >= top - LINE_HIT_RADIUS && y <= bottom + LINE_HIT_RADIUS
  },

  isPersisted(value) {
    return isPoint(value.anchor)
      && typeof value.heightPercent === 'number' && Number.isFinite(value.heightPercent) && value.heightPercent > 0
  },

  normalize(drawing) {
    return dropInvalid(drawing, FIELD_CHECKS)
  },

  // No equivalent in the usual layout: the classic version's inspector (zone height) and the zone's parts.
  settings: {
    style: [
      { type: 'line', id: 'line', label: 'Line' },
      {
        type: 'fill',
        id: 'background',
        label: 'Zone background',
        toggle: onByDefault('zoneBackground'),
        fields: {
          color: autoField('zoneColor', (drawing) => drawing.lineColor),
          opacity: autoField('zoneOpacity', () => FULL_SHADE),
        },
      },
      {
        type: 'number',
        id: 'zone-height',
        label: 'Zone height',
        value: 'heightPercent',
        min: MIN_HEIGHT_PERCENT,
        max: MAX_HEIGHT_PERCENT,
        step: 0.05,
        unit: '% of price',
        default: SMART_LEVEL_HEIGHT_PERCENT,
      },
      { type: 'checkbox', id: 'touch-labels', label: 'Touch labels', value: onByDefault('touchLabels') },
      { type: 'checkbox', id: 'price-label', label: 'Price label', value: onByDefault('priceLabel') },
    ],
  },
}

/** The shade at FULL_TOUCHES touches (the zone's opacity until one is set). */
const FULL_SHADE = 0.35

/**
 * The zone's opacity at `touches`: a tenth with none, rising to its full
 * shade at FULL_TOUCHES. `full` is the Zone background's opacity, 35% until set.
 */
export function zoneShade(touches: number, full?: number): number {
  const shade = 0.1 + (Math.min(touches, FULL_TOUCHES) / FULL_TOUCHES) * 0.25
  return full === undefined ? shade : (shade * full) / FULL_SHADE
}

const FIELD_CHECKS: Record<string, FieldCheck> = {
  zoneBackground: isBoolean,
  zoneColor: isColor,
  zoneOpacity: isOpacity,
  touchLabels: isBoolean,
  priceLabel: isBoolean,
}
