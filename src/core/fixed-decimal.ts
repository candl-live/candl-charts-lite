/**
 * Exact, non-negative fixed-point decimals for the public trading boundary.
 *
 * Business values stay as integer units plus a decimal scale until the final
 * projection into the chart's numeric render model. This prevents values that
 * differ by one tick from being merged by IEEE-754 rounding and gives a value
 * a canonical, formatting-independent identity to be told apart by.
 */

export const MAX_FIXED_DECIMAL_INPUT_LENGTH = 64
export const MAX_FIXED_DECIMAL_SCALE = 12

const MAX_SAFE_RENDER_UNITS = BigInt(Number.MAX_SAFE_INTEGER)
const RENDER_SIGNIFICANT_DIGITS = 16
const FIXED_POINT = /^[0-9]+(?:\.[0-9]+)?$/

export interface FixedDecimal {
  /** Non-negative integer units after insignificant trailing zeroes are removed. */
  readonly coefficient: bigint
  /** Number of fractional decimal places represented by `coefficient`. */
  readonly scale: number
  /** Minimal plain-decimal spelling (no grouping, leading, or trailing zeroes). */
  readonly canonical: string
}

export interface ParseFixedDecimalOptions {
  /** Maximum source-string length, checked before regex work. */
  readonly maxInputLength?: number
  /** Maximum significant fractional scale after trailing-zero normalization. */
  readonly maxScale?: number
}

function pow10(scale: number): bigint {
  return 10n ** BigInt(scale)
}

function canonicalFrom(coefficient: bigint, scale: number): string {
  const digits = coefficient.toString()
  if (scale === 0) return digits
  const padded = digits.padStart(scale + 1, '0')
  const split = padded.length - scale
  return `${padded.slice(0, split)}.${padded.slice(split)}`
}

function normalize(coefficient: bigint, scale: number): FixedDecimal {
  if (coefficient === 0n) return { coefficient: 0n, scale: 0, canonical: '0' }
  while (scale > 0 && coefficient % 10n === 0n) {
    coefficient /= 10n
    scale -= 1
  }
  return { coefficient, scale, canonical: canonicalFrom(coefficient, scale) }
}

function validBound(value: number, maximum: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= maximum
}

/**
 * Parse the strict public decimal grammar without first coercing through a
 * JavaScript number. Only ASCII digits with an optional fractional part are
 * accepted. Signs, exponents, grouping, whitespace, and non-strings are
 * rejected.
 *
 * Parsing may succeed for a value too large for the render model. Call
 * `fixedDecimalToNumber` before sending it into numeric chart state.
 */
export function parseFixedDecimal(
  value: unknown,
  options: ParseFixedDecimalOptions = {},
): FixedDecimal | null {
  const maxInputLength = options.maxInputLength ?? MAX_FIXED_DECIMAL_INPUT_LENGTH
  const maxScale = options.maxScale ?? MAX_FIXED_DECIMAL_SCALE
  if (
    typeof value !== 'string' ||
    !validBound(maxInputLength, MAX_FIXED_DECIMAL_INPUT_LENGTH) ||
    !validBound(maxScale, MAX_FIXED_DECIMAL_SCALE) ||
    value.length > maxInputLength
  ) {
    return null
  }

  if (value.length === 0 || !FIXED_POINT.test(value)) return null

  const dot = value.indexOf('.')
  const scale = dot === -1 ? 0 : value.length - dot - 1
  const digits = dot === -1 ? value : `${value.slice(0, dot)}${value.slice(dot + 1)}`
  const parsed = normalize(BigInt(digits), scale)
  return parsed.scale <= maxScale ? parsed : null
}

/**
 * Convert an approximate render coordinate into a bounded decimal candidate.
 * This is only an intermediate for exact increment snapping; it is never used
 * to reconstruct authoritative host data.
 */
export function fixedDecimalFromNumber(value: number, scale = MAX_FIXED_DECIMAL_SCALE): FixedDecimal | null {
  if (!Number.isFinite(value) || value < 0 || !validBound(scale, MAX_FIXED_DECIMAL_SCALE)) return null
  // Retain the finest render-distinguishable scale. A fixed scale of 12 would
  // overflow the safe coefficient for ordinary five-figure market prices.
  for (let candidateScale = scale; candidateScale >= 0; candidateScale--) {
    const candidate = parseFixedDecimal(value.toFixed(candidateScale), { maxScale: candidateScale })
    if (candidate === null || (value > 0 && candidate.coefficient === 0n)) continue
    const projected = fixedDecimalToNumber(candidate)
    if (projected !== null && Object.is(projected, value)) return candidate
  }
  return null
}

/**
 * Convert a non-authoritative canvas coordinate at the supported decimal
 * resolution and immediately snap it to an authoritative exact increment.
 *
 * Geometry calculations necessarily introduce IEEE-754 noise (for example,
 * a y-coordinate intended to represent 99.4 may evaluate to
 * 99.39999999999998). Rounding that render-only value to the explicit
 * fixed-point resolution before integer snapping removes the noise without
 * weakening the strict string contract used by public inputs and outputs.
 */
export function snapApproximateRenderCoordinate(
  value: number,
  increment: FixedDecimal,
  scale = MAX_FIXED_DECIMAL_SCALE,
): FixedDecimal | null {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    !validBound(scale, MAX_FIXED_DECIMAL_SCALE) ||
    increment.coefficient <= 0n ||
    increment.scale > scale
  ) {
    return null
  }

  // Use the finest supported scale that carries at most 16 significant
  // decimal digits. This retains every projectable fixed-point unit while
  // rounding away magnitude-dependent binary noise (whose absolute size grows
  // with the coordinate, e.g. 63012.505 -> 63012.504999999997).
  const exponent = value === 0 ? 0 : Math.floor(Math.log10(value))
  const significantScale = Math.max(0, RENDER_SIGNIFICANT_DIGITS - 1 - exponent)
  const coordinateScale = Math.max(increment.scale, Math.min(scale, significantScale))
  const candidate = parseFixedDecimal(value.toFixed(coordinateScale), { maxScale: coordinateScale })
  if (candidate === null || (value > 0 && candidate.coefficient === 0n)) return null
  const snapped = snapFixedDecimal(candidate, increment)
  return snapped !== null && isFixedDecimalIncrementRenderable(snapped, increment) ? snapped : null
}

/** Exact three-way comparison, independent of source formatting. */
export function compareFixedDecimals(a: FixedDecimal, b: FixedDecimal): -1 | 0 | 1 {
  const scale = Math.max(a.scale, b.scale)
  const left = a.coefficient * pow10(scale - a.scale)
  const right = b.coefficient * pow10(scale - b.scale)
  return left < right ? -1 : left > right ? 1 : 0
}

/** True when `value` is an exact integer multiple of the positive increment. */
export function isFixedDecimalAligned(value: FixedDecimal, increment: FixedDecimal): boolean {
  if (increment.coefficient === 0n) return false
  const scale = Math.max(value.scale, increment.scale)
  const units = value.coefficient * pow10(scale - value.scale)
  const step = increment.coefficient * pow10(scale - increment.scale)
  return units % step === 0n
}

/**
 * Verify the value on the increment's exact decimal grid can be represented
 * without adjacent grid units collapsing to the same render coordinate.
 * Checking a value alone is insufficient: `1000000000000` is representable,
 * but its `0.0001` tick grid is not.
 */
export function isFixedDecimalIncrementRenderable(
  value: FixedDecimal,
  increment: FixedDecimal,
  maxMagnitude = Number.MAX_SAFE_INTEGER,
): boolean {
  if (
    value.coefficient < 0n ||
    increment.coefficient <= 0n ||
    !validBound(value.scale, MAX_FIXED_DECIMAL_SCALE) ||
    !validBound(increment.scale, MAX_FIXED_DECIMAL_SCALE)
  ) {
    return false
  }
  const scale = Math.max(value.scale, increment.scale)
  const coefficient = value.coefficient * pow10(scale - value.scale)
  const gridValue: FixedDecimal = {
    coefficient,
    scale,
    canonical: canonicalFrom(coefficient, scale),
  }
  return fixedDecimalToNumber(gridValue, maxMagnitude) !== null
}

/**
 * Snap to the nearest positive increment using decimal half-up rounding.
 * Exact half steps round upward: 1.025 @ 0.05 -> 1.05.
 */
export function snapFixedDecimal(value: FixedDecimal, increment: FixedDecimal): FixedDecimal | null {
  if (increment.coefficient === 0n) return null
  const scale = Math.max(value.scale, increment.scale)
  const units = value.coefficient * pow10(scale - value.scale)
  const step = increment.coefficient * pow10(scale - increment.scale)
  let quotient = units / step
  const remainder = units % step
  if (remainder * 2n >= step) quotient += 1n
  return normalize(quotient * step, scale)
}

/**
 * Safely project an exact value into the numeric render model.
 *
 * The scaled integer must be a safe JavaScript integer and must round-trip
 * through the projected number at the original decimal scale. The optional
 * magnitude cap can impose a smaller domain-specific render bound.
 */
export function fixedDecimalToNumber(
  value: FixedDecimal,
  maxMagnitude = Number.MAX_SAFE_INTEGER,
): number | null {
  if (!Number.isFinite(maxMagnitude) || maxMagnitude < 0) return null
  if (
    value.coefficient < 0n ||
    value.coefficient > MAX_SAFE_RENDER_UNITS ||
    !validBound(value.scale, MAX_FIXED_DECIMAL_SCALE)
  ) {
    return null
  }

  const coefficient = Number(value.coefficient)
  const factor = 10 ** value.scale
  const projected = coefficient / factor
  if (!Number.isFinite(projected) || projected > maxMagnitude) return null

  // The render projection may be binary-inexact (e.g. 1.005), but adjacent
  // fixed-point units must remain distinguishable. Exact business identity is
  // retained by `coefficient`/`scale`; this number is geometry only.
  if (value.coefficient > 0n && Number(value.coefficient - 1n) / factor === projected) return null
  if (value.coefficient < MAX_SAFE_RENDER_UNITS && Number(value.coefficient + 1n) / factor === projected) return null
  return projected
}

/**
 * Format without rounding. A requested scale below the value's exact scale is
 * rejected; a larger scale pads zeroes for instrument-precision intent output.
 */
export function formatFixedDecimal(value: FixedDecimal, scale = value.scale): string | null {
  if (!validBound(scale, MAX_FIXED_DECIMAL_SCALE) || scale < value.scale) return null
  if (scale === value.scale) return canonicalFrom(value.coefficient, value.scale)
  const coefficient = value.coefficient * pow10(scale - value.scale)
  return canonicalFrom(coefficient, scale)
}
