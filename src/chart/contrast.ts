/**
 * WCAG contrast helpers for colours the user can change (candle colours, the
 * app accent), so text drawn in or on them stays readable whatever is picked.
 */

type Rgb = [number, number, number]
type Rgba = [number, number, number, number]

const parsed = new Map<string, Rgba | null>()

/**
 * Any CSS colour as [r, g, b, alpha]: hex, rgb() and hsl() are read here, and
 * anything else (named colours and the like) through the browser's own
 * parser when there is one. Null if it can't be read. A colour these helpers
 * can't read would pass through ensureContrast unchanged, which is how the
 * drawing tools' hsl() palette once slipped by every check.
 */
export function parseRgba(color: string): Rgba | null {
  const key = color.trim()
  const cached = parsed.get(key)
  if (cached !== undefined) return cached
  let result = parseCss(key)
  if (!result) {
    const normalized = normalizeInBrowser(key)
    result = normalized ? parseCss(normalized) : null
  }
  if (parsed.size > 512) parsed.clear()
  parsed.set(key, result)
  return result
}

/** #rgb(a), #rrggbb(aa), rgb()/rgba(), hsl()/hsla() or anything the browser reads; alpha is ignored. */
export function parseColor(color: string): Rgb | null {
  const rgba = parseRgba(color)
  return rgba ? [rgba[0], rgba[1], rgba[2]] : null
}

function parseCss(value: string): Rgba | null {
  const hex = value.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)
  if (hex) {
    const digits = hex[1].length <= 4 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1]
    const [r, g, b] = [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16))
    return [r, g, b, digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1]
  }
  const rgb = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alphaOf(rgb[4])]
  const hsl = value.match(/^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i)
  if (hsl) return [...hslToRgb(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100), alphaOf(hsl[4])]
  return value.toLowerCase() === 'transparent' ? [0, 0, 0, 0] : null
}

const alphaOf = (value: string | undefined): number =>
  value === undefined ? 1 : value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value)

function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
  const h = (((hue % 360) + 360) % 360) / 360
  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation
  const p = 2 * lightness - q
  const channel = (t: number): number => {
    const x = ((t % 1) + 1) % 1
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((value) => Math.round(value * 255)) as Rgb
}

let probe: CanvasRenderingContext2D | null | undefined

/** The browser's reading of a colour (#rrggbb or rgba()), or null when it rejects it. */
function normalizeInBrowser(color: string): string | null {
  if (probe === undefined) probe = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!probe) return null
  // An invalid colour leaves fillStyle alone, so two different starting
  // values tell a real colour (same result both times) from a rejected one.
  probe.fillStyle = '#010203'
  probe.fillStyle = color
  const first = String(probe.fillStyle)
  probe.fillStyle = '#030201'
  probe.fillStyle = color
  return first === String(probe.fillStyle) ? first : null
}

function luminance([r, g, b]: Rgb): number {
  const channel = (value: number): number => {
    const v = value / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function ratio(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const toHex = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** Contrast ratio between two colours (1 to 21); 1 if either can't be read. */
export function contrastRatio(a: string, b: string): number {
  const first = parseColor(a)
  const second = parseColor(b)
  return first && second ? ratio(first, second) : 1
}

const adjusted = new Map<string, string>()

/**
 * `color` itself when it already has `min` contrast with `against`; otherwise
 * the closest shade that does, mixed towards black on a light `against` and
 * towards white on a dark one.
 */
export function ensureContrast(color: string, against: string, min = 4.5): string {
  const key = `${color}|${against}|${min}`
  const cached = adjusted.get(key)
  if (cached) return cached
  const rgb = parseColor(color)
  const backdrop = parseColor(against)
  let result = color
  if (rgb && backdrop && ratio(rgb, backdrop) < min) {
    const target: Rgb = luminance(backdrop) > 0.18 ? [0, 0, 0] : [255, 255, 255]
    for (let step = 1; step <= 20; step += 1) {
      const t = step / 20
      // Rounded first: the hex that comes back is the colour that must pass.
      const mixed = rgb.map((value, index) => Math.round(value + (target[index] - value) * t)) as Rgb
      result = toHex(mixed)
      if (ratio(mixed, backdrop) >= min) break
    }
  }
  if (adjusted.size > 256) adjusted.clear()
  adjusted.set(key, result)
  return result
}

/** `top` laid over `bottom` at `alpha` (0–1), as hex: what a see-through fill
 *  looks like. `top`'s own alpha counts too, so a transparent tag blends to
 *  whatever is behind it. */
export function blend(top: string, bottom: string, alpha: number): string {
  const over = parseRgba(top)
  const under = parseColor(bottom)
  if (!over || !under) return bottom
  const a = alpha * over[3]
  return toHex([0, 1, 2].map((index) => over[index] * a + under[index] * (1 - a)) as Rgb)
}

/**
 * Text drawn straight onto the chart, over whatever runs beneath (candles,
 * lines): a halo in the backdrop's colour around the glyphs keeps it readable
 * where an ink chosen for the backdrop alone would vanish into a candle.
 */
export function fillTextWithHalo(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, halo: string): void {
  ctx.save()
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 1
  ctx.strokeStyle = halo
  ctx.strokeText(text, x, y)
  ctx.restore()
  ctx.fillText(text, x, y)
}

/** White or a near-black, whichever reads better on `background`; on the few
 *  mid tones where neither reaches AA (4.5:1), pure black or white. */
export function readableTextOn(background: string, light = '#ffffff', dark = '#0f0f0f'): string {
  const best = contrastRatio(light, background) >= contrastRatio(dark, background) ? light : dark
  if (contrastRatio(best, background) >= 4.5) return best
  return contrastRatio('#000000', background) >= contrastRatio('#ffffff', background) ? '#000000' : '#ffffff'
}
