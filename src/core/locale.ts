/**
 * The language a page's charts write in: how numbers are written (the
 * decimal mark and the thousands separator), the names of the months and
 * days, and the chart's own words (the legend's letters, the bar card, the
 * buttons' names). One setting for the whole page, as a page has one language.
 */

/** Every word a chart writes by itself. Indicator and drawing-tool names are not among them. */
export interface ChartWords {
  /** The legend's letters before each price. */
  legendOpen: string
  legendHigh: string
  legendLow: string
  legendClose: string
  legendVolume: string
  /** The card shown when the mouse is held on a bar. */
  open: string
  high: string
  low: string
  close: string
  volume: string
  change: string
  changeFromOpen: string
  range: string
  compact: string
  vsPrevious: string
  bar: string
  barUp: string
  barDown: string
  /** The buttons' names (read out by screen readers and shown as tooltips). */
  zoomIn: string
  zoomOut: string
  scrollLeft: string
  scrollRight: string
  resetView: string
  chartView: string
  movePaneUp: string
  movePaneDown: string
  removeIndicator: string
  showIndicator: string
  hideIndicator: string
  indicator: string
  collapsePane: string
  expandPane: string
  maximizePane: string
  restorePane: string
  loading: string
  /** The top bar and the indicator menu (their English is in their own chunk: getLocale lists these once set). */
  topBar?: string
  periods?: string
  indicators?: string
  darkTheme?: string
  screenshot?: string
  searchIndicators?: string
  favorites?: string
  onTheChart?: string
  noIndicatorsFound?: string
  noIndicatorsOnChart?: string
  editInputs?: string
  closeMenu?: string
}

/** The top bar's and the indicator menu's words: their English comes with them (top-bar/words.ts). */
const UI_WORDS = 'topBar periods indicators darkTheme screenshot searchIndicators favorites onTheChart noIndicatorsFound noIndicatorsOnChart editInputs closeMenu'.split(' ')

export const DEFAULT_WORDS: Readonly<ChartWords> = Object.freeze({
  legendOpen: 'O',
  legendHigh: 'H',
  legendLow: 'L',
  legendClose: 'C',
  legendVolume: 'Vol',
  open: 'Open',
  high: 'High',
  low: 'Low',
  close: 'Close',
  volume: 'Volume',
  change: 'Change',
  changeFromOpen: 'Change (from open)',
  range: 'Range',
  compact: 'Compact',
  vsPrevious: 'vs previous',
  bar: 'Bar',
  barUp: 'Up (close ≥ open)',
  barDown: 'Down (close < open)',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  scrollLeft: 'Scroll left',
  scrollRight: 'Scroll right',
  resetView: 'Reset chart view',
  chartView: 'Chart view',
  movePaneUp: 'Move pane up',
  movePaneDown: 'Move pane down',
  removeIndicator: 'Remove indicator',
  showIndicator: 'Show indicator',
  hideIndicator: 'Hide indicator',
  indicator: 'Indicator',
  collapsePane: 'Collapse pane',
  expandPane: 'Expand pane',
  maximizePane: 'Maximize pane',
  restorePane: 'Restore pane',
  loading: 'Loading',
})

/** What setLocale takes. */
export interface LocaleOptions {
  /** A BCP 47 language tag, e.g. 'de-DE' or 'ja': numbers, month and day names. Default 'en-US'. */
  locale?: string
  /** The chart's own words, any of them; the rest stay in English. */
  words?: Partial<ChartWords>
}

const ENGLISH_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const ENGLISH_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

interface LocaleState {
  tag: string
  words: Readonly<ChartWords>
  months: readonly string[]
  weekdays: readonly string[]
  /** Changes with every setLocale: anything that caches text keys on it. */
  version: number
}

let state: LocaleState = { tag: 'en-US', words: DEFAULT_WORDS, months: ENGLISH_MONTHS, weekdays: ENGLISH_WEEKDAYS, version: 0 }
const listeners = new Set<() => void>()
const numberFormats = new Map<string, Intl.NumberFormat>()

function names(tag: string, kind: 'month' | 'weekday'): string[] | null {
  try {
    const format = new Intl.DateTimeFormat(tag, kind === 'month' ? { month: 'short', timeZone: 'UTC' } : { weekday: 'short', timeZone: 'UTC' })
    // 2023-01-01 was a Sunday: twelve months from there, and seven days.
    return kind === 'month'
      ? Array.from({ length: 12 }, (_, month) => format.format(Date.UTC(2023, month, 15)))
      : Array.from({ length: 7 }, (_, day) => format.format(Date.UTC(2023, 0, 1 + day)))
  } catch {
    return null
  }
}

/** A language tag the browser knows, or null. */
function knownTag(tag: string): string | null {
  try {
    return Intl.NumberFormat.supportedLocalesOf([tag]).length > 0 ? Intl.getCanonicalLocales(tag)[0] ?? null : null
  } catch {
    return null
  }
}

/**
 * Set the language every chart on the page writes in. Charts already on the
 * page are redrawn in it. Words not given stay in English; setLocale({})
 * goes back to English throughout.
 */
export function setLocale(options: LocaleOptions): void {
  if (typeof options !== 'object' || options === null) throw new TypeError("setLocale needs an object, e.g. { locale: 'de-DE' }")
  let tag = 'en-US'
  if (options.locale !== undefined) {
    const known = typeof options.locale === 'string' ? knownTag(options.locale) : null
    if (known) tag = known
    else console.warn(`[candl-charts] setLocale: "${String(options.locale)}" is not a language this browser knows; numbers and dates stay in en-US`)
  }
  const words: ChartWords = { ...DEFAULT_WORDS }
  if (options.words !== undefined && (typeof options.words !== 'object' || options.words === null)) {
    console.warn('[candl-charts] setLocale: words takes an object, e.g. { volume: "Volumen" }')
  } else {
    for (const [key, value] of Object.entries(options.words ?? {})) {
      if (!(key in DEFAULT_WORDS) && !UI_WORDS.includes(key)) console.warn(`[candl-charts] setLocale: no word is called "${key}"`)
      else if (typeof value !== 'string') console.warn(`[candl-charts] setLocale: words.${key} must be text`)
      else words[key as keyof ChartWords] = value
    }
  }
  const english = tag === 'en-US'
  state = {
    tag,
    words: Object.freeze(words),
    months: english ? ENGLISH_MONTHS : names(tag, 'month') ?? ENGLISH_MONTHS,
    weekdays: english ? ENGLISH_WEEKDAYS : names(tag, 'weekday') ?? ENGLISH_WEEKDAYS,
    version: state.version + 1,
  }
  numberFormats.clear()
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch (error) {
      console.error('[candl-charts] redrawing a chart in the new language failed', error)
    }
  }
}

/** The language set now: its tag and words. */
export function getLocale(): { locale: string; words: ChartWords } {
  return { locale: state.tag, words: { ...state.words } }
}

export const words = (): Readonly<ChartWords> => state.words
export const monthNames = (): readonly string[] => state.months
export const weekdayNames = (): readonly string[] => state.weekdays
export const localeVersion = (): number => state.version

/** A number format for the language set now, with this many decimals; kept, since making one is slow. */
export function numberFormat(minDecimals: number, maxDecimals = minDecimals): Intl.NumberFormat {
  const key = `${minDecimals}:${maxDecimals}`
  let format = numberFormats.get(key)
  if (!format) {
    format = new Intl.NumberFormat(state.tag, { minimumFractionDigits: minDecimals, maximumFractionDigits: maxDecimals })
    numberFormats.set(key, format)
  }
  return format
}

/** Be told when the language changes; returns a function that stops it. */
export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
