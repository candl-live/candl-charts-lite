/**
 * Text widths, measured once. The legend and the price axis measure the same
 * few strings in every frame (a pan or a pointer move changes none of them),
 * and measuring is among the slower things a canvas does. So is reading
 * ctx.font back, so a caller that knows the font it set passes it in.
 */
const byFont = new Map<string, Map<string, number>>()
let held = 0
/** Prices change with every tick: past this many strings the cache starts over. */
const MOST_WIDTHS = 2_000

/** The width of `text` in `font`, which must be the font `ctx` has set (read from it when not given). */
export function textWidth(ctx: CanvasRenderingContext2D, text: string, font: string = ctx.font): number {
  let widths = byFont.get(font)
  const known = widths?.get(text)
  if (known !== undefined) return known
  const width = ctx.measureText(text).width
  // A canvas that can't measure (none behind it) gives nothing to keep.
  if (!Number.isFinite(width)) return 0
  if (held >= MOST_WIDTHS) {
    byFont.clear()
    held = 0
    widths = undefined
  }
  if (!widths) {
    widths = new Map()
    byFont.set(font, widths)
  }
  widths.set(text, width)
  held += 1
  return width
}

/** Forget every width (fonts that finished loading measure differently). */
export function forgetTextWidths(): void {
  byFont.clear()
  held = 0
}
