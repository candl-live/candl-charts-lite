import type { IndicatorDef } from './types'

/** Initials of a name's words: "Relative Strength Index" → "rsi", "Bollinger Bands %b" → "bb%b". */
function initials(label: string): string {
  return label
    .toLocaleLowerCase()
    .split(/[\s\-/()]+/)
    .filter(Boolean)
    .map((word) => (/^[a-z]/.test(word) ? word[0] : word))
    .join('')
}

function normalize(text: string): string {
  return text.toLocaleLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * How well a built-in matches a search query; 0 means no match. Codes rank
 * first: an exact short code or id ("rsi", "bb", "macd") beats a code that
 * starts with the query, which beats the name's initials ("ema" for
 * Exponential Moving Average), then a word of the name starting with it, then
 * any other place in the name. Several words must each match somewhere.
 */
export function indicatorSearchScore(definition: Pick<IndicatorDef, 'id' | 'label' | 'shortLabel'>, rawQuery: string): number {
  const query = normalize(rawQuery)
  if (!query) return 0
  const code = normalize(definition.shortLabel)
  const id = definition.id.toLocaleLowerCase()
  const label = normalize(definition.label)
  const compactCode = code.replace(/[\s'’.]/g, '')
  const compactQuery = query.replace(/[\s'’.]/g, '')

  if (code === query || compactCode === compactQuery || id === compactQuery) return 100
  if (label === query) return 95
  if (code.startsWith(query) || compactCode.startsWith(compactQuery) || id.startsWith(compactQuery)) return 80
  if (initials(definition.label) === compactQuery) return 75
  if (initials(definition.label).startsWith(compactQuery) && compactQuery.length >= 2) return 65
  const words = label.split(/[\s\-/()]+/).filter(Boolean)
  const tokens = query.split(' ')
  if (tokens.length === 1) {
    if (words.some((word) => word.startsWith(query))) return 60
    if (label.includes(query) || code.includes(query)) return 30
    return 0
  }
  // Several words: each must start a word of the name (or appear in the code).
  const each = tokens.every((token) => words.some((word) => word.startsWith(token)) || code.includes(token))
  if (!each) return 0
  return label.startsWith(query) ? 70 : 55
}

/** The built-ins matching `query`, best first (ties keep their menu order). */
export function searchIndicators<T extends Pick<IndicatorDef, 'id' | 'label' | 'shortLabel'>>(definitions: readonly T[], query: string): T[] {
  return definitions
    .map((definition, order) => ({ definition, order, score: indicatorSearchScore(definition, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((entry) => entry.definition)
}
