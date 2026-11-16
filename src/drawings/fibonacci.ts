import type { FibonacciLevel } from './types'
import { isColor } from '../core/color'

export const FIBONACCI_LEVEL_COLORS = [
  'hsl(0 95% 52%)',
  'hsl(28 100% 50%)',
  'hsl(52 100% 45%)',
  'hsl(140 85% 42%)',
  'hsl(185 90% 45%)',
  'hsl(220 95% 52%)',
  'hsl(275 90% 52%)',
] as const

const DEFAULT_VALUES = [0, 23.6, 38.2, 50, 61.8, 78.6, 100] as const
const DEFAULT_EXTENSION_VALUES = [0, 61.8, 100, 161.8, 200, 261.8] as const
/** Time zones use the same ratios as the extension tool, applied to time. */
const DEFAULT_TIME_ZONE_VALUES = DEFAULT_EXTENSION_VALUES

export function createFibonacciLevel(
  value: number,
  color: string,
  fillOpacity = 0.12,
  visible = true,
): FibonacciLevel {
  return {
    id: createFibonacciLevelId(),
    value,
    color,
    fillOpacity: clamp01(fillOpacity),
    visible,
  }
}

export function createDefaultFibonacciLevels(): FibonacciLevel[] {
  return DEFAULT_VALUES.map((value, index) => (
    createFibonacciLevel(value, FIBONACCI_LEVEL_COLORS[index])
  ))
}

export function createDefaultFibonacciExtensionLevels(): FibonacciLevel[] {
  return DEFAULT_EXTENSION_VALUES.map((value, index) => (
    createFibonacciLevel(value, FIBONACCI_LEVEL_COLORS[index])
  ))
}

export function createDefaultFibonacciTimeZoneLevels(): FibonacciLevel[] {
  return DEFAULT_TIME_ZONE_VALUES.map((value, index) => (
    createFibonacciLevel(value, FIBONACCI_LEVEL_COLORS[index], 0.08)
  ))
}
/** Speed fan and wedge: no 0% ray or arc (it would sit on the origin). */
const DEFAULT_FAN_VALUES = [23.6, 38.2, 50, 61.8, 78.6, 100] as const
/** Time extension: ratios of the a→b span, projected from c. */
const DEFAULT_TIME_EXTENSION_VALUES = [0, 38.2, 61.8, 100, 161.8, 261.8, 423.6] as const

export function createDefaultFibonacciFanLevels(): FibonacciLevel[] {
  return DEFAULT_FAN_VALUES.map((value, index) => (
    createFibonacciLevel(value, FIBONACCI_LEVEL_COLORS[index])
  ))
}

export function createDefaultFibonacciTimeExtensionLevels(): FibonacciLevel[] {
  return DEFAULT_TIME_EXTENSION_VALUES.map((value, index) => (
    createFibonacciLevel(value, FIBONACCI_LEVEL_COLORS[index], 0.08)
  ))
}

export function cloneFibonacciLevels(
  levels: readonly FibonacciLevel[],
  regenerateIds = false,
): FibonacciLevel[] {
  return levels.map((level) => ({
    id: regenerateIds ? createFibonacciLevelId() : level.id,
    value: level.value,
    color: level.color,
    fillOpacity: level.fillOpacity,
    visible: level.visible,
  }))
}

export function normalizeFibonacciLevels(
  levels: readonly FibonacciLevel[] | undefined,
  fallback: () => FibonacciLevel[] = createDefaultFibonacciLevels,
): FibonacciLevel[] {
  if (!Array.isArray(levels)) return fallback()
  return levels
    .filter(isFibonacciLevel)
    .map((level) => ({
      id: level.id,
      value: level.value,
      color: level.color,
      fillOpacity: clamp01(level.fillOpacity),
      visible: level.visible,
    }))
    .sort((a, b) => a.value - b.value)
}

/** The most levels one table holds (what its settings let it have). */
export const MAX_FIBONACCI_LEVELS = 48

export function isFibonacciLevel(value: unknown): value is FibonacciLevel {
  if (!value || typeof value !== 'object') return false
  const level = value as Record<string, unknown>
  return typeof level.id === 'string'
    && typeof level.value === 'number'
    && Number.isFinite(level.value)
    && isColor(level.color)
    && level.color.length > 0
    && typeof level.fillOpacity === 'number'
    && Number.isFinite(level.fillOpacity)
    && typeof level.visible === 'boolean'
}

function createFibonacciLevelId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `fib-level-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}
