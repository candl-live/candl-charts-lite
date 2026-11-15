import { fillTextWithHalo } from '../../chart/contrast'
import type { SurfaceFrame } from '../../surface/types'
import { DEFAULT_DRAWING_FILL } from '../defaults'
import { createFibonacciLevel, FIBONACCI_LEVEL_COLORS, isFibonacciLevel, normalizeFibonacciLevels } from '../fibonacci'
import type {
  DrawingLineStyle,
  DrawingPoint,
  DrawingStylePatch,
  FibonacciChannelDrawing,
  FibonacciCircleDrawing,
  FibonacciLevel,
  FibonacciSpeedFanDrawing,
  FibonacciTimeExtensionDrawing,
  FibonacciWedgeDrawing,
} from '../types'
import { applyLevelsPatch, defaultLevelsFor, hasValidLevels, type FibonacciLevelsDrawing } from './fibonacci-shared'
import { applyFillPatch, drawSegment, isPoint, setLineStyle, shiftPoint } from './shared'
import type { LevelSetting, SettingsField, SettingsOption, SettingsRow } from './types'
import { isColor as isStrictColor } from '../../core/color'

// What the Fibonacci speed fan, channel, circle, time extension and wedge
// share: the level table's defaults, colours and fills, their labels, and
// the a/b(/c) handles most of them are placed by.

/** The drawings this module serves. */
export type FibonacciFamilyDrawing =
  | FibonacciSpeedFanDrawing
  | FibonacciChannelDrawing
  | FibonacciCircleDrawing
  | FibonacciTimeExtensionDrawing
  | FibonacciWedgeDrawing

export const FIB_LABEL_FONT = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

/** The level-table fields a new Fibonacci drawing of `kind` starts with. */
export function newFibonacciFields(kind: FibonacciFamilyDrawing['kind'], fillOpacity: number = DEFAULT_DRAWING_FILL.fillOpacity) {
  return { ...DEFAULT_DRAWING_FILL, fillOpacity, multicolor: true, levels: defaultLevelsFor(kind)() }
}

/** The drawing's visible levels, normalized and ascending. */
export function visibleLevels(drawing: FibonacciLevelsDrawing): FibonacciLevel[] {
  return normalizeFibonacciLevels(drawing.levels, defaultLevelsFor(drawing.kind)).filter((level) => level.visible)
}

/** A level's stroke: its own colour, or the line colour once the drawing went single-colour. */
export function levelColor(drawing: FibonacciLevelsDrawing, level: FibonacciLevel): string {
  return drawing.multicolor === false ? drawing.lineColor : level.color
}

/** The faint dashed line through the points a Fibonacci tool was measured from. */
export function drawConstruction(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: FibonacciLevelsDrawing,
  points: readonly DrawingPoint[],
): void {
  ctx.save()
  ctx.globalAlpha = Math.min(0.4, drawing.lineOpacity * 0.4)
  ctx.strokeStyle = frame.colors.mutedText
  ctx.lineWidth = Math.max(1, drawing.lineWidth * 0.75)
  ctx.setLineDash([2, 5])
  for (let index = 0; index < points.length - 1; index += 1) {
    drawSegment(
      ctx,
      frame.timeToX(points[index].time), frame.priceToY(points[index].price),
      frame.timeToX(points[index + 1].time), frame.priceToY(points[index + 1].price),
    )
  }
  ctx.restore()
}

/** One level label, in the level's colour, haloed against the chart. */
export function drawLevelLabel(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  text: string,
  x: number,
  y: number,
  color: string,
): void {
  ctx.fillStyle = color
  fillTextWithHalo(ctx, text, x, y, frame.colors.bg)
}

/** The level labels' font at `size` px (11: FIB_LABEL_FONT). */
export function fibLabelFont(size: number): string {
  return FIB_LABEL_FONT.replace('11px', `${size}px`)
}

/** Sets up the context for a run of level labels. */
export function beginLabels(
  ctx: CanvasRenderingContext2D, drawing: FibonacciLevelsDrawing, align: CanvasTextAlign, baseline: CanvasTextBaseline, font = FIB_LABEL_FONT,
): void {
  ctx.globalAlpha = Math.max(0.78, drawing.lineOpacity)
  ctx.setLineDash([])
  ctx.font = font
  ctx.textAlign = align
  ctx.textBaseline = baseline
}

/** The two-point handles (a, b) most Fibonacci tools edit through. */
export function pointHandles(frame: SurfaceFrame, drawing: { a: DrawingPoint; b: DrawingPoint }) {
  return [
    { x: frame.timeToX(drawing.a.time), y: frame.priceToY(drawing.a.price), role: 'a' as const },
    { x: frame.timeToX(drawing.b.time), y: frame.priceToY(drawing.b.price), role: 'b' as const },
  ]
}

/** Translates a and b (and c, if the drawing has one) from `original`. */
export function movePoints<D extends { a: DrawingPoint; b: DrawingPoint; c?: DrawingPoint }>(
  drawing: D, original: D, deltaTime: number, deltaPrice: number,
): void {
  drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
  drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
  if (original.c) drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
}

/** A stored Fibonacci drawing's a/b points and level-table fields are well formed. */
export function isPersistedFibonacci(value: Record<string, unknown>): boolean {
  return isPoint(value.a)
    && isPoint(value.b)
    && isStrictColor(value.fillColor)
    && typeof value.fillOpacity === 'number'
    && hasValidLevels(value)
}

/** The fill and level-table fields of a style patch. */
export function applyFibonacciPatch(drawing: FibonacciFamilyDrawing, patch: DrawingStylePatch): void {
  applyFillPatch(drawing, patch)
  applyLevelsPatch(drawing, patch)
}

// ----- settings (the usual Style rows) ------------------------------

/** The usual level tables, as coefficients, in its order. A tool's table
 *  shows the drawing's own levels, then any of these it lacks, switched off. */
export const REFERENCE_LEVELS = {
  speedFan: [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1],
  channel: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236, 1.272, 1.414, 2.272, 2.414, 2, 3, 3.272, 3.414, 4, 4.272, 4.414, 4.618, 4.764],
  circle: [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236, 4.618],
  timeExtension: [0, 0.382, 0.5, 0.618, 1, 1.382, 1.618, 2, 2.382, 2.618, 3],
  wedge: [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236, 4.618],
} as const

/** The usual trend line and grid grey. */
export const FIB_GUIDE_COLOR = '#787b86'

const roundTo = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

type LevelKey = 'levels' | 'timeLevels'

/** The table a levels row edits: the stored levels (in their order), then
 *  the usual values the drawing lacks, off. */
export function levelTable(
  drawing: FibonacciFamilyDrawing, key: LevelKey, fallback: () => FibonacciLevel[], reference: readonly number[],
): FibonacciLevel[] {
  const stored = (drawing as { [K in LevelKey]?: unknown })[key]
  const levels = Array.isArray(stored) ? stored.filter(isFibonacciLevel) : fallback()
  // Once the row has written the table back (the usual length or more), it is the whole table.
  if (levels.length >= reference.length) return levels
  const missing = reference.filter((coefficient) => !levels.some((level) => Math.abs(level.value / 100 - coefficient) < 1e-6))
  const opacity = clamp01(drawing.fillOpacity)
  return [
    ...levels,
    ...missing.map((coefficient, index) => createFibonacciLevel(
      roundTo(coefficient * 100, 6), FIBONACCI_LEVEL_COLORS[(levels.length + index) % FIBONACCI_LEVEL_COLORS.length], opacity, false,
    )),
  ]
}

/**
 * A levels row's field over a Fibonacci level table: coefficients (61.8% →
 * 0.618) on, colour and visibility, each level keeping its id and fill
 * opacity by position.
 */
export function levelsField<D extends FibonacciFamilyDrawing>(
  key: LevelKey, fallback: () => FibonacciLevel[], reference: readonly number[],
): SettingsField<D, LevelSetting[]> {
  return {
    get: (drawing) => levelTable(drawing, key, fallback, reference).map((level) => ({
      on: level.visible, value: roundTo(level.value / 100, 6), color: level.color,
    })),
    set: (drawing, settings) => {
      const table = levelTable(drawing, key, fallback, reference)
      const opacity = clamp01(drawing.fillOpacity)
      ;(drawing as { [K in LevelKey]?: FibonacciLevel[] })[key] = settings.map((setting, index) => {
        const value = roundTo(setting.value * 100, 6)
        const kept = table[index]
        return kept
          ? { id: kept.id, value, color: setting.color, fillOpacity: kept.fillOpacity, visible: setting.on }
          : createFibonacciLevel(value, setting.color, opacity, setting.on)
      })
    },
  }
}

/** The levels' own line: width and style, and a colour that (like the old
 *  toolbar's) turns the drawing to one colour when it changes. */
export function levelsLineRow<D extends FibonacciFamilyDrawing>(toolbar: ReadonlyArray<'color' | 'width' | 'style'>): SettingsRow<D> {
  return {
    type: 'line',
    id: 'line',
    label: 'Levels line',
    fields: {
      color: {
        get: (drawing) => drawing.lineColor,
        set: (drawing, value) => {
          if (value === drawing.lineColor) return
          drawing.lineColor = value
          drawing.multicolor = false
        },
      },
      width: { get: (drawing) => drawing.lineWidth, set: (drawing, value) => { drawing.lineWidth = value } },
      style: { get: (drawing) => drawing.lineStyle, set: (drawing, value) => { drawing.lineStyle = value } },
      opacity: { get: (drawing) => drawing.lineOpacity, set: (drawing, value) => { drawing.lineOpacity = value } },
    },
    toolbar,
  }
}

/** "Use one colour": every level in the line colour. */
export function oneColorRow<D extends FibonacciFamilyDrawing>(): SettingsRow<D> {
  return {
    type: 'color',
    id: 'one-color',
    label: 'Use one colour',
    color: { get: (drawing) => drawing.lineColor, set: (drawing, value) => { drawing.lineColor = value } },
    toggle: { get: (drawing) => drawing.multicolor === false, set: (drawing, on) => { drawing.multicolor = !on } },
  }
}

/** The bands' opacity: the first level's (they're set together here). */
function bandOpacity(drawing: FibonacciFamilyDrawing): number {
  const first = Array.isArray(drawing.levels) ? drawing.levels.find(isFibonacciLevel) : undefined
  return clamp01(first?.fillOpacity ?? drawing.fillOpacity)
}

/** "Background": the bands on/off, and their transparency (every level's). */
export function backgroundRows<D extends FibonacciFamilyDrawing>(): SettingsRow<D>[] {
  return [
    {
      type: 'checkbox',
      id: 'background',
      label: 'Background',
      value: { get: (drawing) => drawing.fillsHidden !== true, set: (drawing, on) => { drawing.fillsHidden = !on } },
    },
    {
      type: 'number',
      id: 'transparency',
      label: 'Transparency',
      unit: '%',
      min: 0,
      max: 100,
      step: 1,
      value: {
        get: (drawing) => Math.round((1 - bandOpacity(drawing)) * 100),
        set: (drawing, transparency) => {
          const opacity = clamp01(roundTo(1 - transparency / 100, 4))
          drawing.fillOpacity = opacity
          const record = drawing as { levels?: FibonacciLevel[]; timeLevels?: FibonacciLevel[] }
          for (const key of ['levels', 'timeLevels'] as const) {
            const levels = record[key]
            if (Array.isArray(levels)) record[key] = levels.map((level) => ({ ...level, fillOpacity: opacity }))
          }
        },
      },
    },
  ]
}

type TrendLineDrawing = FibonacciCircleDrawing | FibonacciTimeExtensionDrawing | FibonacciWedgeDrawing

/** "Trend line": on (absent: on), its colour, width and style. */
export function trendLineRow<D extends TrendLineDrawing>(): SettingsRow<D> {
  return {
    type: 'line',
    id: 'trend-line',
    label: 'Trend line',
    toggle: { get: (drawing) => drawing.trendLine !== false, set: (drawing, on) => { drawing.trendLine = on } },
    fields: {
      color: { get: (drawing) => drawing.trendLineColor ?? FIB_GUIDE_COLOR, set: (drawing, value) => { drawing.trendLineColor = value } },
      width: { get: (drawing) => drawing.trendLineWidth ?? 1, set: (drawing, value) => { drawing.trendLineWidth = value } },
      style: { get: (drawing) => drawing.trendLineStyle ?? 'dashed', set: (drawing, value) => { drawing.trendLineStyle = value } },
    },
    toolbar: false,
  }
}

/**
 * The line through the points a tool was measured from, as its Trend line
 * row shows it (absent: on, grey, 1px, dashed), or none when it's off.
 */
export function drawTrendLine(
  ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: TrendLineDrawing, points: readonly DrawingPoint[],
): void {
  if (drawing.trendLine === false) return
  ctx.save()
  ctx.globalAlpha = drawing.lineOpacity
  ctx.strokeStyle = drawing.trendLineColor ?? FIB_GUIDE_COLOR
  ctx.lineWidth = drawing.trendLineWidth ?? 1
  setLineStyle(ctx, drawing.trendLineStyle ?? ('dashed' as DrawingLineStyle))
  for (let index = 0; index < points.length - 1; index += 1) {
    drawSegment(
      ctx,
      frame.timeToX(points[index].time), frame.priceToY(points[index].price),
      frame.timeToX(points[index + 1].time), frame.priceToY(points[index + 1].price),
    )
  }
  ctx.restore()
}

/** A "Levels" checkbox: the coefficient labels (absent: on). */
export function showCoeffsRow<D extends FibonacciCircleDrawing | FibonacciTimeExtensionDrawing | FibonacciWedgeDrawing | FibonacciChannelDrawing>(): SettingsRow<D> {
  return {
    type: 'checkbox',
    id: 'show-coeffs',
    label: 'Levels',
    value: { get: (drawing) => drawing.showCoeffs !== false, set: (drawing, on) => { drawing.showCoeffs = on } },
  }
}

/** A level's coefficient as a label: 61.8 → "0.618", or "61.8%". */
export function coefficientText(value: number, asPercent: boolean): string {
  return asPercent ? `${roundTo(value, 3)}%` : formatCoefficient(value)
}

function formatCoefficient(value: number): string {
  return String(Math.round(value * 10) / 1000)
}

/** Font sizes the label selects offer. */
export const LABEL_SIZE_OPTIONS: readonly SettingsOption<number>[] = [10, 11, 12, 14, 16, 20, 24, 28, 32, 40].map((size) => ({ value: size, label: String(size) }))
