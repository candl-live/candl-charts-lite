import type { CustomButton, MainButtonContext } from './controls'
import type { Period } from './types'

/**
 * The top bar's built-in items: the market (its logo and ticker), the time
 * frame menu, the chart type menu, the button that opens the indicator menu,
 * the light/dark switch, the picture (save or copy), full screen, a spacer
 * that pushes what follows it to the right, and the API_PROVIDER_KEY picker
 * (shown with the apiProviderKey option, right after the market unless placed).
 */
/** `'layout'` and `'desktops'` show only on a chart in a workspace (initWorkspace): the layout menu and the desktops menu. */
export type TopBarItem = 'symbol' | 'periods' | 'chartType' | 'indicators' | 'theme' | 'screenshot' | 'fullscreen' | 'spacer' | 'apiProviderKey' | 'layout' | 'desktops'

/** A period the top bar offers; `label` replaces what it is called, on the button ('1D') and in the menu ('1 day'). */
export interface TopBarPeriod extends Period {
  label?: string
}

export interface TopBarOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** The items, in order: built-in names and buttons of your own. */
  items?: ReadonlyArray<TopBarItem | CustomButton<MainButtonContext>>
  /** The periods the 'periods' menu lists. Default 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M. */
  periods?: readonly TopBarPeriod[]
  /** The 'periods' menu's row for a period of your own (a number and a unit, and Add). Default true. */
  customPeriod?: boolean
  /**
   * The units the custom row offers, of 'minute', 'hour', 'day', 'week' and 'month' (those your data loader can
   * answer). Default all five. Read from the options given to init: setTopBar doesn't change it.
   */
  customPeriodUnits?: ReadonlyArray<Period['type']>
  /** Makes the 'symbol' item a button: called when it's pressed, e.g. to open your own symbol search. Without it the item is a label. */
  onSymbolClick?: ((context: MainButtonContext) => void) | null
}

/** The top bar as it is set now (items and periods as given; the bar leaves out, with a warning, what it can't use). */
export interface TopBarSettings {
  show: boolean
  items: Array<TopBarItem | CustomButton<MainButtonContext>>
  periods: TopBarPeriod[]
  customPeriod: boolean
  onSymbolClick: ((context: MainButtonContext) => void) | null
}

export const DEFAULT_TOP_BAR_ITEMS: readonly TopBarItem[] = ['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen']
/** 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M. */
const DEFAULT_PERIODS: ReadonlyArray<[number, Period['type']]> = [[1, 'minute'], [3, 'minute'], [5, 'minute'], [15, 'minute'], [30, 'minute'], [1, 'hour'], [4, 'hour'], [1, 'day'], [1, 'week'], [1, 'month']]

/** The top bar's height in CSS px (40, and a 4 px gap above it): the chart draws below it. */
export const TOP_BAR_HEIGHT = 44

export const defaultTopBar = (): TopBarSettings => ({ show: false, items: [...DEFAULT_TOP_BAR_ITEMS], periods: DEFAULT_PERIODS.map(([span, type]) => ({ span, type })), customPeriod: true, onSymbolClick: null })

/**
 * `current` with `given` applied: true/false shows or hides the bar; an object
 * shows it (unless it says show: false) and replaces the parts it names. The
 * bar leaves out, with a warning, items and periods it can't use (see usableItems).
 */
export function resolveTopBar(current: TopBarSettings, given: boolean | TopBarOptions | undefined): TopBarSettings {
  if (given === undefined) return current
  if (typeof given !== 'object' || given === null) return { ...current, show: given === true }
  return {
    show: given.show !== false,
    items: Array.isArray(given.items) ? [...given.items] : current.items,
    periods: Array.isArray(given.periods) ? given.periods.map((period) => ({ ...period })) : current.periods,
    customPeriod: typeof given.customPeriod === 'boolean' ? given.customPeriod : current.customPeriod,
    onSymbolClick: given.onSymbolClick === undefined ? current.onSymbolClick : typeof given.onSymbolClick === 'function' ? given.onSymbolClick : null,
  }
}

/** Which indicators the indicator menu lists, and which first. Names as createIndicator takes them (aliases too). */
export interface IndicatorMenuOptions {
  /** Only these built-ins. Default: all of them. */
  include?: readonly string[]
  /** Not these built-ins. */
  exclude?: readonly string[]
  /** Listed first, under their own heading. */
  favorites?: readonly string[]
  /** List the indicators made with createCustomIndicator. Default true. */
  custom?: boolean
  /** The script editor on the Custom tab (and the legend's { } opening it). Default true. */
  editor?: boolean
  /** The saved scripts to start with, in place of what this browser kept (a page that keeps them itself). */
  scripts?: readonly import('./scripts').CustomScript[]
  /** Keep the saved scripts in localStorage (candl-charts.scripts.v1). Default true; false for the whole page. */
  storeScripts?: boolean
  /** Told the whole list whenever a script is saved or removed (by the editor or a call). */
  onScriptsChange?: (scripts: import('./scripts').CustomScript[]) => void
}

/** The bottom bar's range buttons: that much history, ending at the latest bar ('All': every bar loaded). */
export type BottomBarRange = '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'All'

export interface BottomBarOptions {
  /** Default true when an object is given. */
  show?: boolean
  /**
   * The period each range button switches to (one your data loader answers); null leaves the button out.
   * Ranges not named keep theirs: 1D 1m, 5D 5m, 1M 30m, 3M 1h, 6M 4h, YTD 1D, 1Y 1D, 5Y 1W, All 1W.
   */
  ranges?: Partial<Record<BottomBarRange, Period | null>>
  /** The calendar button: Go to a date. Default true. */
  goTo?: boolean
  /** The time now in UTC, at the right. Default true. */
  clock?: boolean
}

export interface BottomBarSettings {
  show: boolean
  /** The ranges' periods as given (the bar fills in the others, and leaves out, with a warning, one that isn't a period). */
  ranges: Partial<Record<BottomBarRange, Period | null>>
  goTo: boolean
  clock: boolean
}

/** The bottom bar's height in CSS px (32, and a 4 px gap below it): the chart draws above it. */
export const BOTTOM_BAR_HEIGHT = 36

// A bar's settings with `given` applied: true/false shows or hides it; an object shows it (unless it says show: false)
// and replaces the parts it names, `more` for those that merge.
function resolveBar<T extends { show: boolean }, O extends object>(current: T, given: boolean | O | undefined, more: (given: O) => Partial<T>): T {
  if (given === undefined) return current
  if (typeof given !== 'object' || given === null) return { ...current, show: given === true }
  return { ...current, ...given, show: (given as { show?: unknown }).show !== false, ...more(given) }
}

// `ranges` adds to the ranges already given.
export const resolveBottomBar = (current: BottomBarSettings, given: boolean | BottomBarOptions | undefined): BottomBarSettings =>
  resolveBar(current, given, (options) => ({ ranges: { ...current.ranges, ...options.ranges } }))

/** The right bar's items: 'layers', the list of what is on the chart. */
export type RightBarItem = 'layers'

export interface RightBarOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** The items, top down. Default ['layers']. */
  items?: readonly RightBarItem[]
  /** The item whose panel is open, or null. Default null. */
  open?: RightBarItem | null
}

export interface RightBarSettings {
  show: boolean
  items: RightBarItem[]
  open: RightBarItem | null
}

/** The right bar's width in CSS px, and its panel's (with the gaps round them): the chart draws left of them. */
export const RIGHT_BAR_WIDTH = 48
export const RIGHT_PANEL_WIDTH = 222

// Items it doesn't know are left out; the open panel is one of its items (the bar checks).
export const resolveRightBar = (current: RightBarSettings, given: boolean | RightBarOptions | undefined): RightBarSettings =>
  resolveBar(current, given, (options) => ({ items: Array.isArray(options.items) ? options.items.filter((item) => item === 'layers') : current.items }))
