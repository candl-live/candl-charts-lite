import { isFibonacciLevel, MAX_FIBONACCI_LEVELS } from '../fibonacci'
import { isColor } from '../../core/color'

// The settings fields the Fibonacci, pattern and projection tools added are
// optional and absent on a new drawing. A stored drawing may carry a bad one
// (an older build, a hand-edited save): normalize drops it, so the drawing
// loads with that setting at its default instead of not loading at all.

export type FieldCheck = (value: unknown) => boolean

export const isBoolean: FieldCheck = (value) => typeof value === 'boolean'
export const isColorString: FieldCheck = (value) => isColor(value)
export const isFiniteNumber: FieldCheck = (value) => typeof value === 'number' && Number.isFinite(value)
export const isLineStyleValue: FieldCheck = (value) => value === 'solid' || value === 'dashed' || value === 'dotted'
export const isLineWidth: FieldCheck = (value) => isFiniteNumber(value) && (value as number) >= 1 && (value as number) <= 4
export const isHAlign: FieldCheck = (value) => value === 'left' || value === 'center' || value === 'right'
export const isVAlign: FieldCheck = (value) => value === 'top' || value === 'middle' || value === 'bottom'
export const isLevelTable: FieldCheck = (value) => Array.isArray(value) && value.length <= MAX_FIBONACCI_LEVELS && value.every(isFibonacciLevel)

/** A number within [min, max]. */
export function inRange(min: number, max: number): FieldCheck {
  return (value) => isFiniteNumber(value) && (value as number) >= min && (value as number) <= max
}

/** One of `values`. */
export function oneOf(values: readonly unknown[]): FieldCheck {
  return (value) => values.includes(value)
}

/** A record whose present keys each pass their check (absent ones are fine). */
export function isRecordOf(checks: Record<string, FieldCheck>): FieldCheck {
  return (value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
    const record = value as Record<string, unknown>
    // Its own keys only: "constructor" or "__proto__" in a save names no check.
    return Object.keys(record).every((key) => Object.hasOwn(checks, key) && (record[key] === undefined || checks[key](record[key])))
  }
}

/** Deletes every field in `checks` the drawing has but that fails its check. */
export function dropInvalidFields<D extends object>(drawing: D, checks: Record<string, FieldCheck>): D {
  const record = drawing as Record<string, unknown>
  for (const [key, check] of Object.entries(checks)) {
    if (Object.hasOwn(record, key) && record[key] !== undefined && !check(record[key])) delete record[key]
  }
  return drawing
}

/** The checks for a trend-line row's fields (Fibonacci circle, wedge, time extension). */
export const TREND_LINE_CHECKS: Record<string, FieldCheck> = {
  trendLine: isBoolean,
  trendLineColor: isColorString,
  trendLineWidth: isLineWidth,
  trendLineStyle: isLineStyleValue,
}
