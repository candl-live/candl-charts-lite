/**
 * What the charts of a layout share ("Sync in layout"), as on candl.live:
 * - symbol / interval: changing it on one chart changes it on all; turning it on
 *   puts the active chart's on every chart
 * - crosshair: hovering one chart shows the crosshair at that time on the others,
 *   with its price line only where the symbol is the same
 * - time: scrolling one chart scrolls the others to the same time, each keeping its zoom
 * - dateRange: the others show exactly the same time window (wins over time)
 * All off until turned on. Each desktop keeps its own.
 */
export interface LayoutSync {
  symbol: boolean
  interval: boolean
  crosshair: boolean
  time: boolean
  dateRange: boolean
}

export const SYNC_KEYS: ReadonlyArray<keyof LayoutSync> = ['symbol', 'interval', 'crosshair', 'time', 'dateRange']

export const DEFAULT_SYNC: Readonly<LayoutSync> = Object.freeze({ symbol: false, interval: false, crosshair: false, time: false, dateRange: false })

/** Sync settings from anything (storage, a host): what isn't a boolean keeps `base`'s. */
export function syncFrom(raw: unknown, base: LayoutSync = DEFAULT_SYNC): LayoutSync {
  const next = { ...base }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next
  for (const key of SYNC_KEYS) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value === 'boolean') next[key] = value
  }
  return next
}

/** The switches turned on going from `before` to `after`: the active chart's market, interval or view goes to the others for these. */
export function turnedOn(before: LayoutSync, after: LayoutSync): Array<keyof LayoutSync> {
  return SYNC_KEYS.filter((key) => after[key] && !before[key])
}

/** A chart's market and interval, as the sync compares them. */
export interface Shown {
  ticker: string | null
  /** The market: its provider and ticker (two providers can list one ticker). */
  market?: string | null
  period: string | null
}

/**
 * What one chart's change carries to another, the sync as it is: its symbol, its
 * period, both or nothing (`changed` says which of the two the chart changed).
 */
export function carried(sync: LayoutSync, changed: { symbol: boolean; period: boolean }): { symbol: boolean; period: boolean } {
  return { symbol: changed.symbol && sync.symbol, period: changed.period && sync.interval }
}

/** What a chart moved to view carries to the others: the same window (date range), the same right edge (time), or nothing. */
export function viewRule(sync: LayoutSync): 'range' | 'time' | null {
  return sync.dateRange ? 'range' : sync.time ? 'time' : null
}

/** Another chart's crosshair as this chart shows it: the time always, the price only on the same market. */
export function ghostOf(point: { time: number; price: number | null } | null, from: Shown, to: Shown): { time: number; price: number | null } | null {
  if (!point || !Number.isFinite(point.time)) return null
  return { time: point.time, price: from.ticker !== null && from.ticker === to.ticker && (from.market ?? null) === (to.market ?? null) ? point.price : null }
}
