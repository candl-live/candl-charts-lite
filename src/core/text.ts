/**
 * Cutting text to a length without cutting a character in half.
 *
 * A JS string counts UTF-16 units, and a character outside the first 65,536
 * (an emoji, many CJK ideographs) takes two of them, a surrogate pair. Slicing
 * by units can keep the first half of a pair alone (a lone surrogate): it shows
 * as nothing or as a box, and many databases refuse to store it. Every text
 * cut to a limit (names, titles, a drawing's text) is cut with these.
 */

/** A surrogate pair, or a surrogate on its own (a lone one: the replacer keeps only pairs). */
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g

/** `text` without lone surrogates (pairs are kept). */
export function wellFormed(text: string): string {
  return text.replace(SURROGATES, (match) => (match.length === 2 ? match : ''))
}

/**
 * `text` cut to at most `max` characters, counted as code points
 * (an emoji is one), never in the middle of one. Lone surrogates
 * already in it go too.
 */
export function cutText(text: string, max: number): string {
  const clean = wellFormed(text)
  // At most `max` units is at most `max` characters.
  if (clean.length <= max) return clean
  let out = ''
  let count = 0
  for (const char of clean) {
    if (count >= max) break
    out += char
    count += 1
  }
  return out
}

/**
 * `text` cut to at most `max` UTF-16 units, as a text box's maxlength counts,
 * never in the middle of a character: a pair that wouldn't fit whole goes.
 * Lone surrogates already in it go too.
 */
export function cutUnits(text: string, max: number): string {
  const clean = wellFormed(text)
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}
