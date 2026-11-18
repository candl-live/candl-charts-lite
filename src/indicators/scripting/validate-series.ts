import { isColor } from '../../core/color'

/**
 * A plot's values as the renderer reads them: a Float64Array of `length` bars, NaN where a bar has no value.
 *
 * A worker sends exactly that, so its array is kept (nothing is copied, nothing is boxed) and only an infinity
 * in it is made a gap. Anything else, a plain array or one of another length, is copied into a new one.
 */
export function numericSeries(value: unknown, length: number, label: string): Float64Array {
  if (value instanceof Float64Array && value.length === length) {
    for (let index = 0; index < length; index += 1) {
      const point = value[index]
      if (point === Infinity || point === -Infinity) value[index] = Number.NaN
    }
    return value
  }
  if (!Array.isArray(value) && !(value instanceof Float64Array)) throw new Error(`${label} must be an array.`)
  const result = new Float64Array(length)
  const end = Math.min(length, value.length)
  for (let index = 0; index < end; index += 1) {
    const point = value[index]
    result[index] = typeof point === 'number' && Number.isFinite(point) ? point : Number.NaN
  }
  for (let index = end; index < length; index += 1) result[index] = Number.NaN
  return result
}

/** The same check into a plain array with null for a gap: for the few series read that way (a strategy's equity). */
export function boxedSeries(value: unknown, length: number, label: string): (number | null)[] {
  if (!Array.isArray(value) && !(value instanceof Float64Array)) throw new Error(`${label} must be an array.`)
  const result: (number | null)[] = new Array(length)
  const end = Math.min(length, value.length)
  for (let index = 0; index < length; index += 1) {
    const point = index < end ? value[index] : null
    result[index] = typeof point === 'number' && Number.isFinite(point) ? point : null
  }
  return result
}

/**
 * Shifts by `offset` bars. A positive offset grows the series past the last
 * candle (a cloud drawn ahead of the price); a negative one drops the head.
 */
export function shiftSeries(series: Float64Array, offset: number): Float64Array {
  const out = new Float64Array(series.length + Math.max(0, offset)).fill(Number.NaN)
  if (offset >= 0) out.set(series, offset)
  else if (-offset < series.length) out.set(series.subarray(-offset), 0)
  return out
}

export function shiftColors(series: readonly (string | null)[], offset: number): (string | null)[] {
  const out: (string | null)[] = new Array(series.length + Math.max(0, offset)).fill(null)
  for (let i = Math.max(0, -offset); i < series.length; i++) out[i + offset] = series[i]
  return out
}

/**
 * A colour for each bar, null where there is none or it isn't one a canvas can use. A script colours its bars
 * from a handful of colours, so each distinct string is checked once, not once a bar.
 */
/** Colours the worker sent packed: each once in `palette`, each bar's as its place there plus one (0: none). */
export interface PackedColorSeries {
  palette: readonly unknown[]
  index: Uint16Array
}

export function isPackedColors(value: unknown): value is PackedColorSeries {
  return typeof value === 'object' && value !== null && Array.isArray((value as PackedColorSeries).palette) && (value as PackedColorSeries).index instanceof Uint16Array
}

/** Packed colours as a colour a bar: each colour checked once, and every bar of it sharing the one string. */
export function packedColorSeries(value: PackedColorSeries, length: number): (string | null)[] {
  const palette = value.palette.map((color) => (typeof color === 'string' && isColor(color) ? color : null))
  const out: (string | null)[] = new Array(length)
  const end = Math.min(length, value.index.length)
  for (let i = 0; i < length; i++) {
    const place = i < end ? value.index[i] : 0
    out[i] = place > 0 ? palette[place - 1] ?? null : null
  }
  return out
}

export function colorSeries(value: readonly unknown[], length: number): (string | null)[] {
  const out: (string | null)[] = new Array(length)
  const end = Math.min(length, value.length)
  const known = new Map<string, boolean>()
  let last: unknown = null
  let lastValid = false
  for (let i = 0; i < length; i++) {
    const entry = i < end ? value[i] : null
    if (entry !== last) {
      last = entry
      if (typeof entry !== 'string') lastValid = false
      else {
        let checked = known.get(entry)
        if (checked === undefined) {
          checked = isColor(entry)
          // A script that makes a new colour every bar (a gradient) is still checked bar by bar, within bounds.
          if (known.size < 4096) known.set(entry, checked)
        }
        lastValid = checked
      }
    }
    out[i] = lastValid ? (entry as string) : null
  }
  return out
}
