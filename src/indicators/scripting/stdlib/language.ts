/**
 * The language helpers the classic engine gave its scripts and this one lacked, with the same names and
 * the same results, so a script written for it runs the same here: `color.*` (named colors, `rgb`, `new`,
 * `from_gradient`), `str.*` (string functions), `array.*` (totals over a whole series) and `math`'s `avg`, `pi`
 * and `e`. All of it is pure: the engine freezes it once and every script shares it.
 *
 * A series here is a JavaScript array or one of the engine's columns (a Float64Array, where NaN is no value); the
 * classic engine's series were arrays with null for no value. Both read the same.
 */

/** Named colors, as the classic engine had them. */
export const NAMED_COLORS: Readonly<Record<string, string>> = {
  red: '#f23645', green: '#089981', blue: '#2962ff', white: '#ffffff', black: '#000000',
  orange: '#ff9800', yellow: '#ffeb3b', purple: '#9c27b0', aqua: '#00bcd4', teal: '#008080',
  gray: '#787b86', grey: '#787b86', lime: '#00e676', maroon: '#800000', navy: '#000080',
  olive: '#808000', silver: '#b2b5be', fuchsia: '#e040fb',
}

interface Rgba { r: number; g: number; b: number; a: number }

const clamp255 = (x: number): number => Math.min(255, Math.max(0, Math.round(Number(x) || 0)))
/** Transparency (0 opaque … 100 clear) as an alpha from 0 to 1. */
const transpToAlpha = (t: number): number => Math.min(1, Math.max(0, (100 - (Number(t) || 0)) / 100))

function parseColor(value: unknown): Rgba | null {
  if (typeof value !== 'string') return null
  let text = value.trim().toLowerCase()
  if (NAMED_COLORS[text]) text = NAMED_COLORS[text]
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text)
  if (hex) {
    let digits = hex[1]
    if (digits.length === 3 || digits.length === 4) digits = digits.split('').map((x) => x + x).join('')
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      a: digits.length >= 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1,
    }
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(text)
  if (rgb) {
    const parts = rgb[1].split(',').map((x) => parseFloat(x))
    return { r: parts[0] || 0, g: parts[1] || 0, b: parts[2] || 0, a: parts[3] == null ? 1 : parts[3] }
  }
  return null
}

const toRgba = ({ r, g, b, a }: Rgba): string => `rgba(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)}, ${Math.min(1, Math.max(0, a))})`

export const COLOR = {
  ...NAMED_COLORS,
  /** rgba() from its parts; `transp` 0–100. */
  rgb: (r: number, g: number, b: number, transp = 0): string => toRgba({ r, g, b, a: transpToAlpha(transp) }),
  /** Any CSS color (hex, rgb, a name) with a transparency, 0–100. */
  new: (col: string, transp = 0): string => {
    const parsed = parseColor(col)
    return parsed ? toRgba({ ...parsed, a: transpToAlpha(transp) }) : String(col)
  },
  /** The color between `c1` and `c2` as `value` goes from `min` to `max`. */
  from_gradient: (value: number, min: number, max: number, c1: string, c2: string): string => {
    const a = parseColor(c1)
    const b = parseColor(c2)
    if (!a || !b) return String(c1)
    const t = max === min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)))
    return toRgba({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t })
  },
}

/** No value: null, undefined or a number that isn't finite. */
const isNa = (x: unknown): boolean => x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x))

export const STR = {
  /** `{0}`, `{1}` … in `fmt` take the arguments that follow. */
  format: (fmt: unknown, ...args: unknown[]): string =>
    String(fmt).replace(/\{(\d+)\}/g, (match, i) => (args[Number(i)] === undefined ? match : String(args[Number(i)]))),
  tostring: (x: unknown): string => (isNa(x) ? 'NaN' : String(x)),
  tonumber: (x: unknown): number | null => {
    const n = Number(x)
    return Number.isFinite(n) ? n : null
  },
  length: (s: unknown): number => String(s).length,
  contains: (s: unknown, sub: unknown): boolean => String(s).includes(String(sub)),
  startsWith: (s: unknown, sub: unknown): boolean => String(s).startsWith(String(sub)),
  endsWith: (s: unknown, sub: unknown): boolean => String(s).endsWith(String(sub)),
  replace_all: (s: unknown, target: unknown, replacement: unknown): string => String(s).split(String(target)).join(String(replacement)),
  split: (s: unknown, sep: unknown): string[] => String(s).split(String(sep)),
  upper: (s: unknown): string => String(s).toUpperCase(),
  lower: (s: unknown): string => String(s).toLowerCase(),
}

type AnySeries = ArrayLike<unknown>
const isSeries = (a: unknown): a is AnySeries => Array.isArray(a) || ArrayBuffer.isView(a)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** A column's NaN is no value, as a null is in an array. */
const valueOf = (v: unknown): unknown => (typeof v === 'number' && Number.isNaN(v) ? null : v ?? null)

/** Totals over a whole series, skipping the bars with no value (the ta functions are the rolling ones). */
export const ARRAY = {
  size: (a: unknown): number => (isSeries(a) ? a.length : 0),
  get: (a: unknown, i: number): unknown => (isSeries(a) && i >= 0 && i < a.length ? valueOf(a[i]) : null),
  first: (a: unknown): unknown => (isSeries(a) && a.length ? valueOf(a[0]) : null),
  last: (a: unknown): unknown => (isSeries(a) && a.length ? valueOf(a[a.length - 1]) : null),
  sum: (a: unknown): number => {
    if (!isSeries(a)) return 0
    let total = 0
    for (let i = 0; i < a.length; i++) if (isNum(a[i])) total += a[i] as number
    return total
  },
  avg: (a: unknown): number => {
    if (!isSeries(a)) return Number.NaN
    let total = 0
    let count = 0
    for (let i = 0; i < a.length; i++) {
      if (!isNum(a[i])) continue
      total += a[i] as number
      count += 1
    }
    return count ? total / count : Number.NaN
  },
  max: (a: unknown): number | null => {
    if (!isSeries(a)) return null
    let most = -Infinity
    for (let i = 0; i < a.length; i++) if (isNum(a[i]) && (a[i] as number) > most) most = a[i] as number
    return most === -Infinity ? null : most
  },
  min: (a: unknown): number | null => {
    if (!isSeries(a)) return null
    let least = Infinity
    for (let i = 0; i < a.length; i++) if (isNum(a[i]) && (a[i] as number) < least) least = a[i] as number
    return least === Infinity ? null : least
  },
}

/** What the classic engine's `math` had beyond JavaScript's `Math`. */
export const MATH_EXTRAS = {
  /** The average of the numbers given. */
  avg: (...xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.NaN),
  pi: Math.PI,
  e: Math.E,
}

/**
 * A marker shape as the classic engine names them ('triangleup', 'xcross', 'flag'…) in this engine's form
 * ('triangleUp', 'cross', 'flag'); a shape this engine's own way, or one it doesn't know, is left as it is.
 */
const SHAPE_NAMES: Readonly<Record<string, string>> = {
  triangleup: 'triangleUp', triangledown: 'triangleDown', arrowup: 'arrowUp', arrowdown: 'arrowDown',
  labelup: 'labelUp', labeldown: 'labelDown', circle: 'circle', square: 'square', diamond: 'diamond',
  cross: 'cross', xcross: 'cross', flag: 'flag',
}
export function shapeName(shape: unknown): unknown {
  return typeof shape === 'string' ? SHAPE_NAMES[shape.toLowerCase()] ?? shape : shape
}
