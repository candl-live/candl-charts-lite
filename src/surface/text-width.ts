/**
 * Text widths, measured once. The legend and the price axis measure the same
 * few strings in every frame (a pan or a pointer move changes none of them),
 * and measuring is among the slower things a canvas does.
 */
const widths = new Map<string, number>()
/** Prices change with every tick: past this many strings the cache starts over. */
const MOST_WIDTHS = 2_000

/** The width of `text` in the font `ctx` has set. */
export function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  const key = `${ctx.font}\n${text}`
  const held = widths.get(key)
  if (held !== undefined) return held
  const width = ctx.measureText(text).width
  // A canvas that can't measure (none behind it) gives nothing to keep.
  if (!Number.isFinite(width)) return 0
  if (widths.size >= MOST_WIDTHS) widths.clear()
  widths.set(key, width)
  return width
}

/** Forget every width (fonts that finished loading measure differently). */
export function forgetTextWidths(): void {
  widths.clear()
}
