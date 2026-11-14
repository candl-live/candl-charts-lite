/**
 * Runtime validation for the public API boundary (see CandlChart).
 *
 * Prices and quantities cross the API as STRINGS (fixed-point domain values).
 * A trading platform must never let a malformed, missing, NaN, or Infinite
 * value reach the numeric render model: a mis-parsed price would draw an order
 * line at the wrong spot, and NaN/Infinity would poison the scale math for the
 * whole chart. Every field is validated here against a STRICT fixed-point
 * grammar. Locale formatting, whitespace normalization, and numeric coercion
 * are forbidden because they can turn corrupt input into a valid-looking but
 * incorrectly priced value.
 *
 * Policy: invalid data is REJECTED (the offending item is dropped / the update
 * is ignored) and reported. By default rejection reports go to console.warn so
 * one bad field in a live feed does not take down the host UI; hosts that want
 * fail-loud behaviour can switch to throw mode via setValidationMode('throw').
 */

import {
  fixedDecimalToNumber,
  parseFixedDecimal,
  type FixedDecimal,
} from './fixed-decimal'

let reporter: (msg: string) => void = (msg) => {
  console.warn(`[candl] ${msg}`)
}

let mode: 'report' | 'throw' = 'report'

/** Thrown for every rejection when validation mode is 'throw'. */
export class CandlValidationError extends Error {
  constructor(msg: string) {
    super(`[candl] ${msg}`)
    this.name = 'CandlValidationError'
  }
}

/** Override where validation rejections are reported (default: console.warn). */
export function setValidationReporter(fn: (msg: string) => void): void {
  if (typeof fn !== 'function') {
    reject('setValidationReporter ignored — expected a function')
    return
  }
  reporter = fn
}

/**
 * 'report' (default): rejections are reported and the bad data is dropped.
 * 'throw': every rejection ALSO throws a CandlValidationError so integration
 * bugs fail loudly instead of being swallowed.
 */
export function setValidationMode(m: 'report' | 'throw'): void {
  if (m !== 'report' && m !== 'throw') {
    reject("setValidationMode ignored — expected 'report' or 'throw'")
    return
  }
  mode = m
}

/** Report a rejected / ignored value (throws in 'throw' mode). */
export function reject(msg: string): void {
  try {
    reporter(msg)
  } catch (error) {
    // A host diagnostics hook must never become a chart availability hazard.
    // Keep rejection semantics deterministic even when the reporter is faulty.
    try {
      console.warn(`[candl] validation reporter threw: ${error instanceof Error ? error.message : String(error)}`)
    } catch {
      // Some embedded runtimes replace console too; validation still proceeds.
    }
  }
  if (mode === 'throw') throw new CandlValidationError(msg)
}

/**
 * STRICT fixed-point decimal grammar for prices / quantities / ticks:
 *   - ASCII digits with an optional fraction: "63012.5", "0.001"
 * Everything else (grouping, locale decimals, hex, exponents, signs,
 * surrounding whitespace, and JavaScript numbers) is rejected.
 */
/** Parse a strict fixed-point string to a finite number, else NaN. */
function parseFixed(v: unknown): number {
  const exact = parseFixedDecimal(v)
  if (exact === null) return NaN
  return fixedDecimalToNumber(exact) ?? NaN
}

/** Exact, safely renderable price strictly > 0, else null. */
export function parsePriceExact(v: unknown): FixedDecimal | null {
  const exact = parseFixedDecimal(v)
  return exact !== null && exact.coefficient > 0n && fixedDecimalToNumber(exact) !== null ? exact : null
}

/** Exact, safely renderable quantity strictly > 0, else null. */
export function parseQtyExact(v: unknown): FixedDecimal | null {
  const exact = parseFixedDecimal(v)
  return exact !== null && exact.coefficient > 0n && fixedDecimalToNumber(exact) !== null ? exact : null
}

/** Exact, safely renderable tick strictly > 0, else null. */
export function parseTickExact(v: unknown): FixedDecimal | null {
  const exact = parseFixedDecimal(v)
  return exact !== null && exact.coefficient > 0n && fixedDecimalToNumber(exact) !== null ? exact : null
}

/** Exact, safely renderable non-negative fixed-point value, else null. */
export function parseNonNegExact(v: unknown): FixedDecimal | null {
  const exact = parseFixedDecimal(v)
  return exact !== null && fixedDecimalToNumber(exact) !== null ? exact : null
}

/** Finite price strictly > 0 from a strict fixed-point string, else null. */
export function parsePrice(v: unknown): number | null {
  const n = parseFixed(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Finite quantity strictly > 0 from a strict fixed-point string, else null. */
export function parseQty(v: unknown): number | null {
  const n = parseFixed(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Finite tick size strictly > 0 from a strict fixed-point string, else null. */
export function parseTick(v: unknown): number | null {
  const n = parseFixed(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Decimal places carried by a fixed-point string (trailing zeros ignored), else null. */
export function fixedDecimals(v: unknown): number | null {
  return parseFixedDecimal(v)?.scale ?? null
}

/** Finite value >= 0 (e.g. volume) from a strict fixed-point string, else null. */
export function parseNonNeg(v: unknown): number | null {
  const n = parseFixed(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** Any finite number (e.g. a canvas coordinate), else null. */
export function parseFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Finite epoch-ms timestamp, else null. */
export function parseTime(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null
}

/**
 * Non-negative integer price/qty precision (0–12), else null. Doubles carry
 * ~15–17 significant digits, so precisions beyond 12 are meaningless and only
 * produce absurd toFixed output.
 */
export function parsePrecision(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 12 ? v : null
}

/** The value if it's one of `allowed`, else null. */
export function parseEnum<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null
}

/** Non-empty id string, else null. */
export function parseId(v: unknown): string | null {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(v) ? v : null
}

/** Bounded instrument symbol (display text, not an object identifier). */
export function parseSymbol(v: unknown): string | null {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(v) ? v : null
}

/** Optional execution label: printable text only, with a strict size cap. */
export function parseLabel(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 256 && !/[\u0000-\u001F\u007F]/.test(v) ? v : null
}
