/**
 * The one check for a colour that comes from outside the code: saved
 * settings, a saved drawing or indicator, a script.
 * It takes a colour and nothing else, so no stored "colour" can carry
 * markup into the page (#f00"><img onerror=…> used to run a script).
 *
 * Taken, exactly as written (no trimming; any case):
 *  - hex with 3, 4, 6 or 8 digits: #f00, #f00c, #ff0000, #ff000080
 *  - rgb(), rgba(), hsl(), hsla() holding only numbers, spaces, `.`, `,`,
 *    `%`, `/`, `+` and `-`: rgb(255, 0, 0), rgba(255,0,0,0.5),
 *    hsl(0 100% 50%), rgb(255 0 0 / 50%), hsl(210deg 50% 40%)
 *  - a CSS colour name (the 148 named colours) or `transparent`
 *
 * Not taken: anything else, `currentColor`, `inherit` and `var(…)` among it.
 */

const MAX_LENGTH = 64

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const FUNCTION = /^(?:rgba?|hsla?)\((?=[^)]*\d)\s*[\d\s.,%/+-]*(?:deg|grad|rad|turn)?[\d\s.,%/+-]*\)$/i

/** The CSS named colours (CSS Color Module Level 4), lower case, and `transparent`. */
export const CSS_COLOR_NAMES: ReadonlySet<string> = new Set([
  'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black', 'blanchedalmond', 'blue',
  'blueviolet', 'brown', 'burlywood', 'cadetblue', 'chartreuse', 'chocolate', 'coral', 'cornflowerblue', 'cornsilk',
  'crimson', 'cyan', 'darkblue', 'darkcyan', 'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki',
  'darkmagenta', 'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon', 'darkseagreen', 'darkslateblue',
  'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet', 'deeppink', 'deepskyblue', 'dimgray', 'dimgrey',
  'dodgerblue', 'firebrick', 'floralwhite', 'forestgreen', 'fuchsia', 'gainsboro', 'ghostwhite', 'gold', 'goldenrod',
  'gray', 'green', 'greenyellow', 'grey', 'honeydew', 'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender',
  'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan', 'lightgoldenrodyellow',
  'lightgray', 'lightgreen', 'lightgrey', 'lightpink', 'lightsalmon', 'lightseagreen', 'lightskyblue', 'lightslategray',
  'lightslategrey', 'lightsteelblue', 'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon',
  'mediumaquamarine', 'mediumblue', 'mediumorchid', 'mediumpurple', 'mediumseagreen', 'mediumslateblue',
  'mediumspringgreen', 'mediumturquoise', 'mediumvioletred', 'midnightblue', 'mintcream', 'mistyrose', 'moccasin',
  'navajowhite', 'navy', 'oldlace', 'olive', 'olivedrab', 'orange', 'orangered', 'orchid', 'palegoldenrod',
  'palegreen', 'paleturquoise', 'palevioletred', 'papayawhip', 'peachpuff', 'peru', 'pink', 'plum', 'powderblue',
  'purple', 'rebeccapurple', 'red', 'rosybrown', 'royalblue', 'saddlebrown', 'salmon', 'sandybrown', 'seagreen',
  'seashell', 'sienna', 'silver', 'skyblue', 'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen', 'steelblue',
  'tan', 'teal', 'thistle', 'tomato', 'turquoise', 'violet', 'wheat', 'white', 'whitesmoke', 'yellow', 'yellowgreen',
  'transparent',
])

/** Whether `value` is a colour, and only a colour (see the top of this file). */
export function isColor(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) return false
  if (value.charCodeAt(0) === 35 /* # */) return HEX.test(value)
  if (value.includes('(')) return FUNCTION.test(value)
  return CSS_COLOR_NAMES.has(value.toLowerCase())
}

/** `value` when it is a colour, else `fallback`. */
export function colorOr<T>(value: unknown, fallback: T): string | T {
  return isColor(value) ? value : fallback
}
