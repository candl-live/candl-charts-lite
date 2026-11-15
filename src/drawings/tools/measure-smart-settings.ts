import type { DrawingLineStyle } from '../types'
import type { SettingsField } from './types'
import { isColor as isStrictColor } from '../../core/color'

// Settings plumbing the measurement, smart and position tools share. Their
// new fields are absent on a new drawing and read as a default that may
// depend on the drawing (a tape's colour follows its direction), so the rows
// bind them through these get/set pairs:
//
//   - autoField: absent reads as `fallback(drawing)`; writing the value it
//     already reads as keeps it absent, so editing one part of a row (a
//     line's width) doesn't pin its other parts (its colour) to today's
//     default.
//   - onByDefault: a switch that's on while absent; switching it back on
//     removes it.
//
// And normalize's side: dropInvalid removes stored fields that don't check
// out, so a bad value falls back to its default instead of failing the load.

type Loose = Record<string, unknown>

export function autoField<D, V>(key: keyof D & string, fallback: (drawing: D) => V): SettingsField<D, V> {
  return {
    get: (drawing) => ((drawing as Loose)[key] as V | undefined) ?? fallback(drawing),
    set: (drawing, value) => {
      const record = drawing as Loose
      if (record[key] === undefined && value === fallback(drawing)) return
      record[key] = value
    },
  }
}

export function onByDefault<D>(key: keyof D & string): SettingsField<D, boolean> {
  return {
    get: (drawing) => (drawing as Loose)[key] !== false,
    set: (drawing, value) => {
      if (value) delete (drawing as Loose)[key]
      else (drawing as Loose)[key] = false
    },
  }
}

export type FieldCheck = (value: unknown) => boolean

export const isBoolean: FieldCheck = (value) => typeof value === 'boolean'
export const isText: FieldCheck = (value) => typeof value === 'string' && value.length <= 2000
export const isColor: FieldCheck = (value) => isStrictColor(value)
export const isLineStyle: FieldCheck = (value) => value === 'solid' || value === 'dashed' || value === 'dotted'

export function isNumberIn(min: number, max: number): FieldCheck {
  return (value) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function isOneOf(values: readonly unknown[]): FieldCheck {
  return (value) => values.includes(value)
}

export const isOpacity = isNumberIn(0, 1)
export const isLineWidth = isNumberIn(1, 4)

/** `drawing` without the fields whose stored values fail their checks (the
 *  same object when every one passes). */
export function dropInvalid<D>(drawing: D, checks: Record<string, FieldCheck>): D {
  let copy: Loose | null = null
  for (const [key, check] of Object.entries(checks)) {
    const value = (drawing as Loose)[key]
    if (value === undefined || check(value)) continue
    copy ??= { ...(drawing as Loose) }
    delete copy[key]
  }
  return (copy ?? drawing) as D
}

/** A list field's stored value, kept to the known entries (in order, once
 *  each); undefined when it isn't a list. */
export function knownEntries<V>(value: unknown, known: readonly V[]): V[] | undefined {
  if (!Array.isArray(value)) return undefined
  return known.filter((entry) => value.includes(entry))
}

/** The dash these tools draw a line style with: their dashed line is the
 *  Measure tape's 4–3 (the shared [8, 6] is a trend line's). */
export function toolDash(style: DrawingLineStyle): number[] {
  return style === 'solid' ? [] : style === 'dashed' ? [4, 3] : [1, 3]
}
