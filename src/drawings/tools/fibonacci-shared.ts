import {
  createDefaultFibonacciExtensionLevels,
  createDefaultFibonacciFanLevels,
  createDefaultFibonacciLevels,
  createDefaultFibonacciTimeExtensionLevels,
  createDefaultFibonacciTimeZoneLevels,
  isFibonacciLevel,
  MAX_FIBONACCI_LEVELS,
} from '../fibonacci'
import type {
  Drawing,
  DrawingStylePatch,
  FibonacciChannelDrawing,
  FibonacciCircleDrawing,
  FibonacciDrawing,
  FibonacciLevel,
  FibonacciSpeedFanDrawing,
  FibonacciTimeExtensionDrawing,
  FibonacciTimeZonesDrawing,
  FibonacciWedgeDrawing,
} from '../types'
import { isFibonacciDrawing } from '../types'

/** The Fibonacci tools: each owns an editable level table. */
export type FibonacciTool =
  | 'fibonacci-retracement' | 'fibonacci-extension' | 'fibonacci-time-zones'
  | 'fibonacci-speed-fan' | 'fibonacci-channel' | 'fibonacci-circle' | 'fibonacci-time-extension' | 'fibonacci-wedge'

/** Every Fibonacci drawing with an editable level table. */
export type FibonacciLevelsDrawing =
  | FibonacciDrawing
  | FibonacciTimeZonesDrawing
  | FibonacciSpeedFanDrawing
  | FibonacciChannelDrawing
  | FibonacciCircleDrawing
  | FibonacciTimeExtensionDrawing
  | FibonacciWedgeDrawing

/** The ported Fibonacci kinds (their level table and settings dialog are the shared ones). */
const PORTED_FIBONACCI_KINDS: readonly string[] = [
  'fibonacci-speed-fan', 'fibonacci-channel', 'fibonacci-circle', 'fibonacci-time-extension', 'fibonacci-wedge',
]

/** Every Fibonacci tool that owns an editable level table (zones included). */
export function hasFibonacciLevels(drawing: Drawing): drawing is FibonacciLevelsDrawing {
  return isFibonacciDrawing(drawing)
    || drawing.kind === 'fibonacci-time-zones'
    || PORTED_FIBONACCI_KINDS.includes(drawing.kind)
}

/** The level table a Fibonacci tool starts with (and falls back to). */
export function defaultLevelsFor(kind: Drawing['kind']): () => FibonacciLevel[] {
  if (kind === 'fibonacci-extension') return createDefaultFibonacciExtensionLevels
  if (kind === 'fibonacci-time-zones') return createDefaultFibonacciTimeZoneLevels
  if (kind === 'fibonacci-speed-fan' || kind === 'fibonacci-wedge') return createDefaultFibonacciFanLevels
  if (kind === 'fibonacci-time-extension') return createDefaultFibonacciTimeExtensionLevels
  return createDefaultFibonacciLevels
}

/** Whether a Fibonacci tool's level lines can extend to the chart's edges. */
export function hasExtendOption(kind: Drawing['kind']): boolean {
  return kind === 'fibonacci-retracement' || kind === 'fibonacci-extension' || kind === 'fibonacci-channel'
}

/** A level as a ratio: 61.8 → "0.618". */
export function formatFibRatio(value: number): string {
  return String(Math.round(value * 10) / 1000)
}

/** A level as a coefficient: 161.8 → "1.618". */
export function formatFibExtensionLevel(value: number): string {
  const coefficient = Math.round((value / 100) * 1000) / 1000
  return Number.isInteger(coefficient) ? coefficient.toFixed(0) : String(coefficient)
}

/** A level's line: its own colour, or in one colour (multicolor off) the drawing's line colour. */
export function fibLineColor(drawing: { multicolor?: boolean; lineColor: string }, level: { color: string }): string {
  return drawing.multicolor === false ? drawing.lineColor : level.color
}

/** A level's zone: its own colour, or in one colour the drawing's fill colour (else its line colour). */
export function fibZoneColor(drawing: { multicolor?: boolean; fillColor?: string; lineColor: string }, level: { color: string }): string {
  return drawing.multicolor === false ? drawing.fillColor ?? drawing.lineColor : level.color
}

/** The level-table fields of a style patch. */
export function applyLevelsPatch(drawing: FibonacciLevelsDrawing, patch: DrawingStylePatch): void {
  if (patch.lineColor !== undefined || patch.fillColor !== undefined) drawing.multicolor = false
  // Flags, not zeroed opacities: switching a layer back on must restore the
  // per-level bands and strokes exactly as they were.
  if (patch.fillsHidden !== undefined) drawing.fillsHidden = patch.fillsHidden
  if (patch.linesHidden !== undefined) drawing.linesHidden = patch.linesHidden
}

/** A stored `multicolor` / `levels` pair is well formed. */
export function hasValidLevels(value: Record<string, unknown>): boolean {
  return (value.multicolor === undefined || typeof value.multicolor === 'boolean')
    && (value.levels === undefined || (Array.isArray(value.levels) && value.levels.length <= MAX_FIBONACCI_LEVELS && value.levels.every(isFibonacciLevel)))
}
