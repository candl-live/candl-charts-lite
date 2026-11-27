import type { CustomButton, MainButtonContext } from './controls'
import type { Period } from './types'

/**
 * The top bar's built-in items: the period buttons, the button that opens the
 * indicator menu, the light/dark switch, the picture download, and a spacer
 * that pushes what follows it to the right.
 */
export type TopBarItem = 'periods' | 'indicators' | 'theme' | 'screenshot' | 'spacer'

/** A period the top bar offers; `label` replaces what its button says (e.g. '1D'). */
export interface TopBarPeriod extends Period {
  label?: string
}

export interface TopBarOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** The items, in order: built-in names and buttons of your own. */
  items?: ReadonlyArray<TopBarItem | CustomButton<MainButtonContext>>
  /** The periods the 'periods' item offers. Default 1m, 5m, 15m, 1h, 4h, 1D, 1W. */
  periods?: readonly TopBarPeriod[]
}

/** The top bar as it is set now (items and periods as given; the bar leaves out, with a warning, what it can't use). */
export interface TopBarSettings {
  show: boolean
  items: Array<TopBarItem | CustomButton<MainButtonContext>>
  periods: TopBarPeriod[]
}

export const DEFAULT_TOP_BAR_ITEMS: readonly TopBarItem[] = ['periods', 'indicators', 'spacer', 'theme', 'screenshot']
/** 1m, 5m, 15m, 1h, 4h, 1D, 1W. */
const DEFAULT_PERIODS: ReadonlyArray<[number, Period['type']]> = [[1, 'minute'], [5, 'minute'], [15, 'minute'], [1, 'hour'], [4, 'hour'], [1, 'day'], [1, 'week']]

/** The top bar's height in CSS px: the chart draws below it. */
export const TOP_BAR_HEIGHT = 38

export const defaultTopBar = (): TopBarSettings => ({ show: false, items: [...DEFAULT_TOP_BAR_ITEMS], periods: DEFAULT_PERIODS.map(([span, type]) => ({ span, type })) })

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
}
